import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { WholesaleCustomer } from '../models/WholesaleCustomer';
import { CustomerTransaction } from '../models/CustomerTransaction';
import { CustomerPayment, type WholesalePaymentMode } from '../models/CustomerPayment';
import {
  aggregateCustomerLedgerSummaries,
  normalizeToIsoDate,
  recalculateWholesaleCustomerLedger,
  removeWholesalePaymentLedgerEntry,
  runWithOptionalTransaction,
  upsertWholesalePaymentLedgerEntry,
} from '../utils/wholesaleLedgerUtils';
import { extractYearFromDate } from '../utils/yearUtils';

const VALID_PAYMENT_MODES: WholesalePaymentMode[] = [
  'Cash',
  'Bank Transfer',
  'UPI',
  'Cheque',
  'Other',
];

const normalizePaymentMode = (mode?: string): WholesalePaymentMode => {
  const raw = String(mode || 'Cash').trim().toLowerCase();
  if (raw.includes('bank') || raw.includes('neft') || raw.includes('rtgs') || raw.includes('imps')) {
    return 'Bank Transfer';
  }
  if (raw.includes('upi') || raw.includes('gpay') || raw.includes('phonepe')) return 'UPI';
  if (raw.includes('cheque') || raw.includes('check')) return 'Cheque';
  if (raw.includes('other')) return 'Other';
  const exact = VALID_PAYMENT_MODES.find((m) => m.toLowerCase() === raw);
  return exact || 'Cash';
};

const generateNextPaymentNumber = async (): Promise<string> => {
  const existing = await CustomerPayment.find({}, 'paymentNumber').lean();
  let maxNum = 0;
  for (const p of existing) {
    const m = String(p.paymentNumber || '').match(/\d+/);
    if (m) {
      const n = parseInt(m[0], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PAY-${(maxNum + 1).toString().padStart(3, '0')}`;
};

const computeDateRange = (
  range?: string,
  fromDate?: string,
  toDate?: string
): { startIso: string | null; endIso: string | null } => {
  const r = String(range || 'all').toLowerCase().trim();
  const today = new Date();
  const todayIso = today.toISOString().split('T')[0];

  if (r === 'today') {
    return { startIso: todayIso, endIso: todayIso };
  }
  if (r === 'week') {
    const day = today.getDay(); // 0=Sun..6=Sat
    const diffToMon = day === 0 ? 6 : day - 1;
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - diffToMon);
    return { startIso: weekStart.toISOString().split('T')[0], endIso: todayIso };
  }
  if (r === 'month') {
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    return { startIso: monthStart.toISOString().split('T')[0], endIso: todayIso };
  }
  if (r === 'custom') {
    return {
      startIso: fromDate ? normalizeToIsoDate(fromDate) : null,
      endIso: toDate ? normalizeToIsoDate(toDate) : null,
    };
  }
  return { startIso: null, endIso: null };
};

export const getCustomerLedger = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { customerId, range, fromDate, toDate } = req.query;

    if (!customerId || typeof customerId !== 'string' || !mongoose.Types.ObjectId.isValid(customerId)) {
      res.status(400).json({ success: false, error: 'Valid customerId is required' });
      return;
    }

    const customer = await WholesaleCustomer.findById(customerId).lean();
    if (!customer) {
      res.status(404).json({ success: false, error: 'Wholesale customer not found' });
      return;
    }

    // Ensure running balances are up-to-date in DB before returning ledger
    const fullSummary = await recalculateWholesaleCustomerLedger(customerId);

    const allTx = await CustomerTransaction.find({
      customerId: new mongoose.Types.ObjectId(customerId),
    }).lean();

    allTx.sort((a, b) => {
      const prioA = a.transactionType === 'OPENING' ? 0 : 1;
      const prioB = b.transactionType === 'OPENING' ? 0 : 1;
      if (prioA !== prioB) return prioA - prioB;

      const dateA = normalizeToIsoDate(a.transactionDate);
      const dateB = normalizeToIsoDate(b.transactionDate);
      if (dateA !== dateB) return dateA.localeCompare(dateB);

      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeA !== timeB) return timeA - timeB;

      return String(a._id).localeCompare(String(b._id));
    });

    const { startIso, endIso } = computeDateRange(
      range as string | undefined,
      fromDate as string | undefined,
      toDate as string | undefined
    );

    let filteredTransactions = allTx;
    if (startIso || endIso) {
      filteredTransactions = allTx.filter((tx) => {
        const txDate = normalizeToIsoDate(tx.transactionDate);
        if (startIso && txDate < startIso) return false;
        if (endIso && txDate > endIso) return false;
        return true;
      });
    }

    // Also compute brought-forward balance before startIso if date-filtered
    let periodOpeningBalance = 0;
    if (startIso) {
      for (const tx of allTx) {
        if (normalizeToIsoDate(tx.transactionDate) < startIso) {
          periodOpeningBalance = Number(tx.balanceAfterTransaction) || 0;
        }
      }
    }

    res.status(200).json({
      success: true,
      data: {
        customer,
        summary: {
          openingBalance: fullSummary.openingBalance,
          openingBalanceType: fullSummary.openingBalanceType,
          signedOpening: fullSummary.signedOpening,
          totalWholesaleBills: fullSummary.totalDebitBills,
          totalPaymentsReceived: fullSummary.totalCreditPayments,
          totalDebit: fullSummary.totalDebit,
          totalCredit: fullSummary.totalCredit,
          currentOutstandingBalance: fullSummary.outstandingBalance,
          periodOpeningBalance,
        },
        dateRange: {
          range: range || 'all',
          startIso,
          endIso,
        },
        transactions: filteredTransactions,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getNextPaymentNumber = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const nextPaymentNumber = await generateNextPaymentNumber();
    res.status(200).json({ success: true, data: { nextPaymentNumber } });
  } catch (error) {
    next(error);
  }
};

export const getCustomerPayments = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { customerId, search, fromDate, toDate } = req.query;
    const filter: any = {};

    if (customerId && typeof customerId === 'string' && customerId !== 'ALL') {
      if (!mongoose.Types.ObjectId.isValid(customerId)) {
        res.status(400).json({ success: false, error: 'Invalid customerId' });
        return;
      }
      filter.customerId = new mongoose.Types.ObjectId(customerId);
    }

    if (fromDate || toDate) {
      filter.paymentDate = {};
      if (fromDate) filter.paymentDate.$gte = normalizeToIsoDate(String(fromDate));
      if (toDate) filter.paymentDate.$lte = normalizeToIsoDate(String(toDate));
    }

    if (search && typeof search === 'string' && search.trim() !== '') {
      const regex = new RegExp(search.trim().replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&'), 'i');
      filter.$or = [
        { paymentNumber: regex },
        { customerName: regex },
        { transactionReferenceNumber: regex },
        { notes: regex },
        { paymentMode: regex },
      ];
    }

    const payments = await CustomerPayment.find(filter)
      .populate('customerId', 'customerName companyName mobileNumber idCode')
      .sort({ paymentDate: -1, createdAt: -1 })
      .lean();

    res.status(200).json({ success: true, count: payments.length, data: payments });
  } catch (error) {
    next(error);
  }
};

export const createCustomerPayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      customerId,
      paymentDate,
      paymentAmount,
      paymentMode,
      transactionReferenceNumber,
      notes,
      paymentNumber,
    } = req.body;

    if (!customerId || !mongoose.Types.ObjectId.isValid(String(customerId))) {
      res.status(400).json({ success: false, error: 'Valid Wholesale Customer is required' });
      return;
    }

    const parsedAmount = Number(paymentAmount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      res.status(400).json({ success: false, error: 'Payment Amount must be greater than 0' });
      return;
    }

    const customer = await WholesaleCustomer.findById(customerId);
    if (!customer) {
      res.status(404).json({ success: false, error: 'Wholesale customer not found' });
      return;
    }

    const isoDate = normalizeToIsoDate(paymentDate);
    const year = extractYearFromDate(isoDate);
    const finalMode = normalizePaymentMode(paymentMode);
    const finalPaymentNumber =
      paymentNumber && String(paymentNumber).trim()
        ? String(paymentNumber).trim()
        : await generateNextPaymentNumber();

    const createdPayment = await runWithOptionalTransaction(async (session) => {
      const [payDoc] = await CustomerPayment.create(
        [
          {
            paymentNumber: finalPaymentNumber,
            customerId: customer._id,
            customerName:
              customer.customerName || customer.companyName || customer.mobileNumber || customer.idCode || 'Wholesale Customer',
            paymentDate: isoDate,
            paymentAmount: Number(parsedAmount.toFixed(2)),
            paymentMode: finalMode,
            transactionReferenceNumber: transactionReferenceNumber
              ? String(transactionReferenceNumber).trim()
              : '',
            notes: notes ? String(notes).trim() : '',
            year,
          },
        ],
        session ? { session } : undefined
      );

      await upsertWholesalePaymentLedgerEntry(payDoc, null, session);
      return payDoc;
    });

    const statsMap = await aggregateCustomerLedgerSummaries([
      customer._id as mongoose.Types.ObjectId,
    ]);
    const stats = statsMap.get(String(customer._id));

    res.status(201).json({
      success: true,
      data: createdPayment,
      updatedOutstandingBalance: stats ? stats.outstandingBalance : 0,
    });
  } catch (error) {
    next(error);
  }
};

export const updateCustomerPayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || '');
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, error: 'Invalid payment ID' });
      return;
    }

    const existing = await CustomerPayment.findById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Customer payment not found' });
      return;
    }

    const oldCustomerId = String(existing.customerId);
    const {
      customerId,
      paymentDate,
      paymentAmount,
      paymentMode,
      transactionReferenceNumber,
      notes,
    } = req.body;

    let targetCustomer = await WholesaleCustomer.findById(
      customerId && mongoose.Types.ObjectId.isValid(String(customerId))
        ? customerId
        : existing.customerId
    );
    if (!targetCustomer) {
      res.status(404).json({ success: false, error: 'Target wholesale customer not found' });
      return;
    }

    const parsedAmount =
      paymentAmount !== undefined ? Number(paymentAmount) : existing.paymentAmount;
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      res.status(400).json({ success: false, error: 'Payment Amount must be greater than 0' });
      return;
    }

    const updatedPayment = await runWithOptionalTransaction(async (session) => {
      existing.customerId = targetCustomer!._id as mongoose.Types.ObjectId;
      existing.customerName =
        targetCustomer!.customerName ||
        targetCustomer!.companyName ||
        targetCustomer!.mobileNumber ||
        targetCustomer!.idCode ||
        'Wholesale Customer';
      if (paymentDate !== undefined) {
        existing.paymentDate = normalizeToIsoDate(paymentDate);
        existing.year = extractYearFromDate(existing.paymentDate);
      }
      existing.paymentAmount = Number(parsedAmount.toFixed(2));
      if (paymentMode !== undefined) {
        existing.paymentMode = normalizePaymentMode(paymentMode);
      }
      if (transactionReferenceNumber !== undefined) {
        existing.transactionReferenceNumber = String(transactionReferenceNumber).trim();
      }
      if (notes !== undefined) {
        existing.notes = String(notes).trim();
      }

      await existing.save(session ? { session } : undefined);
      await upsertWholesalePaymentLedgerEntry(existing, oldCustomerId, session);
      return existing;
    });

    const statsMap = await aggregateCustomerLedgerSummaries([
      targetCustomer._id as mongoose.Types.ObjectId,
    ]);
    const stats = statsMap.get(String(targetCustomer._id));

    res.status(200).json({
      success: true,
      data: updatedPayment,
      updatedOutstandingBalance: stats ? stats.outstandingBalance : 0,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteCustomerPayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || '');
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, error: 'Invalid payment ID' });
      return;
    }

    const existing = await CustomerPayment.findById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Customer payment not found' });
      return;
    }

    const customerId = existing.customerId;

    await runWithOptionalTransaction(async (session) => {
      await CustomerPayment.findByIdAndDelete(id, session ? { session } : undefined);
      await removeWholesalePaymentLedgerEntry(id, customerId, session);
    });

    const statsMap = await aggregateCustomerLedgerSummaries([
      customerId as mongoose.Types.ObjectId,
    ]);
    const stats = statsMap.get(String(customerId));

    res.status(200).json({
      success: true,
      data: {},
      updatedOutstandingBalance: stats ? stats.outstandingBalance : 0,
    });
  } catch (error) {
    next(error);
  }
};
