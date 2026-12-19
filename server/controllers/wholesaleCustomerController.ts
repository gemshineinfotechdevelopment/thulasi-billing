import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { WholesaleCustomer } from '../models/WholesaleCustomer';
import { CustomerTransaction } from '../models/CustomerTransaction';
import { CustomerPayment } from '../models/CustomerPayment';
import { Particular } from '../models/Particular';
import {
  aggregateCustomerLedgerSummaries,
  normalizeToIsoDate,
  runWithOptionalTransaction,
  syncOpeningTransactionForCustomer,
} from '../utils/wholesaleLedgerUtils';
import { extractYearFromDate } from '../utils/yearUtils';

const generateNextCustomerCode = async (): Promise<string> => {
  const existing = await WholesaleCustomer.find({}, 'idCode').lean();
  let maxNum = 0;
  for (const c of existing) {
    const m = String(c.idCode || '').match(/\d+/);
    if (m) {
      const n = parseInt(m[0], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `WC-${(maxNum + 1).toString().padStart(4, '0')}`;
};

const enrichCustomerWithStats = (c: any, statsMap: Map<string, any>) => {
  const cid = String(c._id);
  const stats = statsMap.get(cid);
  const openingSigned =
    c.openingBalanceType === 'CREDIT'
      ? -(Number(c.openingBalance) || 0)
      : Number(c.openingBalance) || 0;

  const totalBills = stats ? stats.totalBills : 0;
  const totalPayments = stats ? stats.totalPayments : 0;
  const totalDebit = stats ? stats.totalDebit : Math.max(0, openingSigned);
  const totalCredit = stats ? stats.totalCredit : Math.max(0, -openingSigned);
  const outstandingBalance = stats ? stats.outstandingBalance : Number(openingSigned.toFixed(2));

  let balanceStatus: 'DEBIT' | 'SETTLED' | 'CREDIT' = 'SETTLED';
  if (outstandingBalance > 0.005) {
    balanceStatus = 'DEBIT';
  } else if (outstandingBalance < -0.005) {
    balanceStatus = 'CREDIT';
  }

  return {
    ...c,
    totalBills,
    totalPayments,
    totalDebit,
    totalCredit,
    outstandingBalance: Math.abs(outstandingBalance) < 0.005 ? 0 : outstandingBalance,
    balanceStatus,
    billCount: stats ? stats.billCount : 0,
    paymentCount: stats ? stats.paymentCount : 0,
    lastTransactionDate: stats?.lastTransactionDate || c.openingBalanceDate || null,
  };
};

export const getWholesaleCustomers = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { search } = req.query;
    const filter: any = {};

    if (search && typeof search === 'string' && search.trim() !== '') {
      const regex = new RegExp(search.trim().replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&'), 'i');
      filter.$or = [
        { customerName: regex },
        { companyName: regex },
        { mobileNumber: regex },
        { city: regex },
        { gstNumber: regex },
        { idCode: regex },
      ];
    }

    const customers = await WholesaleCustomer.find(filter).sort({ createdAt: -1 }).lean();
    const customerIds = customers.map((c) => c._id as mongoose.Types.ObjectId);
    const statsMap = await aggregateCustomerLedgerSummaries(customerIds);

    const enriched = customers.map((c) => enrichCustomerWithStats(c, statsMap));
    res.status(200).json({ success: true, count: enriched.length, data: enriched });
  } catch (error) {
    next(error);
  }
};

export const getWholesaleCustomerById = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || '');
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, error: 'Invalid customer ID' });
      return;
    }

    const customer = await WholesaleCustomer.findById(id).lean();
    if (!customer) {
      res.status(404).json({ success: false, error: 'Wholesale customer not found' });
      return;
    }

    const statsMap = await aggregateCustomerLedgerSummaries([new mongoose.Types.ObjectId(id)]);
    const enriched = enrichCustomerWithStats(customer, statsMap);
    res.status(200).json({ success: true, data: enriched });
  } catch (error) {
    next(error);
  }
};

export const createWholesaleCustomer = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      customerName,
      companyName,
      mobileNumber,
      billingAddress,
      gstNumber,
      state,
      city,
      openingBalance,
      openingBalanceType,
      openingBalanceDate,
      year,
    } = req.body;

    const cleanMobile = mobileNumber ? String(mobileNumber).replace(/\D/g, '') : '';
    if (cleanMobile && cleanMobile.length !== 10) {
      res.status(400).json({ success: false, error: 'Mobile Number must be exactly 10 digits.' });
      return;
    }

    const cleanGst = gstNumber ? String(gstNumber).trim().toUpperCase() : '';
    if (cleanGst && !/^[A-Z0-9]{15}$/.test(cleanGst)) {
      res.status(400).json({
        success: false,
        error: 'GST Number must be exactly 15 alphanumeric characters.',
      });
      return;
    }

    const parsedOpening = Math.max(0, Number(openingBalance) || 0);
    const normalizedType: 'DEBIT' | 'CREDIT' =
      String(openingBalanceType || 'DEBIT').trim().toUpperCase() === 'CREDIT'
        ? 'CREDIT'
        : 'DEBIT';
    const isoDate = normalizeToIsoDate(openingBalanceDate);
    const idCode = await generateNextCustomerCode();
    const custYear = Number(year) || extractYearFromDate(isoDate);

    const created = await runWithOptionalTransaction(async (session) => {
      const [doc] = await WholesaleCustomer.create(
        [
          {
            idCode,
            customerName: customerName ? String(customerName).trim() : '',
            companyName: companyName ? String(companyName).trim() : '',
            mobileNumber: cleanMobile,
            billingAddress: billingAddress ? String(billingAddress).trim() : '',
            gstNumber: cleanGst,
            state: state ? String(state).trim() : '',
            city: city ? String(city).trim() : '',
            openingBalance: Number(parsedOpening.toFixed(2)),
            openingBalanceType: normalizedType,
            openingBalanceDate: isoDate,
            year: custYear,
          },
        ],
        session ? { session } : undefined
      );

      await syncOpeningTransactionForCustomer(doc, session);
      return doc;
    });

    const statsMap = await aggregateCustomerLedgerSummaries([created._id as mongoose.Types.ObjectId]);
    res.status(201).json({
      success: true,
      data: enrichCustomerWithStats(created.toObject(), statsMap),
    });
  } catch (error) {
    next(error);
  }
};

export const updateWholesaleCustomer = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || '');
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, error: 'Invalid customer ID' });
      return;
    }

    const existing = await WholesaleCustomer.findById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Wholesale customer not found' });
      return;
    }

    const oldName = existing.customerName || '';
    const {
      customerName,
      companyName,
      mobileNumber,
      billingAddress,
      gstNumber,
      state,
      city,
      openingBalance,
      openingBalanceType,
      openingBalanceDate,
    } = req.body;

    if (mobileNumber !== undefined) {
      const cleanMobile = String(mobileNumber).replace(/\D/g, '');
      if (cleanMobile && cleanMobile.length !== 10) {
        res.status(400).json({ success: false, error: 'Mobile Number must be exactly 10 digits.' });
        return;
      }
    }

    if (gstNumber !== undefined) {
      const cleanGst = String(gstNumber).trim().toUpperCase();
      if (cleanGst && !/^[A-Z0-9]{15}$/.test(cleanGst)) {
        res.status(400).json({
          success: false,
          error: 'GST Number must be exactly 15 alphanumeric characters.',
        });
        return;
      }
    }

    const updated = await runWithOptionalTransaction(async (session) => {
      if (customerName !== undefined) existing.customerName = String(customerName).trim();
      if (companyName !== undefined) existing.companyName = String(companyName).trim();
      if (mobileNumber !== undefined) existing.mobileNumber = String(mobileNumber).replace(/\D/g, '');
      if (billingAddress !== undefined) existing.billingAddress = String(billingAddress).trim();
      if (gstNumber !== undefined) existing.gstNumber = String(gstNumber).trim().toUpperCase();
      if (state !== undefined) existing.state = String(state).trim();
      if (city !== undefined) existing.city = String(city).trim();
      if (openingBalance !== undefined) {
        existing.openingBalance = Number(Math.max(0, Number(openingBalance) || 0).toFixed(2));
      }
      if (openingBalanceType !== undefined) {
        existing.openingBalanceType =
          String(openingBalanceType).trim().toUpperCase() === 'CREDIT' ? 'CREDIT' : 'DEBIT';
      }
      if (openingBalanceDate !== undefined) {
        existing.openingBalanceDate = normalizeToIsoDate(openingBalanceDate);
      }

      await existing.save(session ? { session } : undefined);

      // Update opening balance ledger entry cleanly without duplicating
      await syncOpeningTransactionForCustomer(existing, session);

      // Sync customer name on linked payments & wholesale bills if renamed
      const resolvedDisplayName =
        existing.customerName || existing.companyName || existing.mobileNumber || existing.idCode || 'Wholesale Customer';
      if ((existing.customerName || '') !== oldName) {
        await CustomerPayment.updateMany(
          { customerId: existing._id },
          { $set: { customerName: resolvedDisplayName } },
          session ? { session } : undefined
        );
        await Particular.updateMany(
          { wholesaleCustomerId: existing._id, billType: 'WHOLESALE' },
          {
            $set: {
              customerName: resolvedDisplayName,
              customerCompanyName: existing.companyName || '',
              customerPhone: existing.mobileNumber || '',
              customerAddress: existing.billingAddress || '',
              customerGst: existing.gstNumber || '',
              customerState: existing.state || '',
              customerCity: existing.city || '',
            },
          },
          session ? { session } : undefined
        );
      }

      return existing;
    });

    const statsMap = await aggregateCustomerLedgerSummaries([updated._id as mongoose.Types.ObjectId]);
    res.status(200).json({
      success: true,
      data: enrichCustomerWithStats(updated.toObject(), statsMap),
    });
  } catch (error) {
    next(error);
  }
};

export const deleteWholesaleCustomer = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = String(req.params.id || '');
    const force = String(req.query.force || '').toLowerCase() === 'true';

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, error: 'Invalid customer ID' });
      return;
    }

    const customer = await WholesaleCustomer.findById(id);
    if (!customer) {
      res.status(404).json({ success: false, error: 'Wholesale customer not found' });
      return;
    }

    const [billCount, paymentCount] = await Promise.all([
      Particular.countDocuments({ wholesaleCustomerId: customer._id, billType: 'WHOLESALE' }),
      CustomerPayment.countDocuments({ customerId: customer._id }),
    ]);

    if (!force && (billCount > 0 || paymentCount > 0)) {
      res.status(400).json({
        success: false,
        error: `Cannot delete "${customer.customerName}" because they have ${billCount} wholesale bill(s) and ${paymentCount} payment(s). Please delete bills/payments first.`,
      });
      return;
    }

    await runWithOptionalTransaction(async (session) => {
      await CustomerTransaction.deleteMany(
        { customerId: customer._id },
        session ? { session } : undefined
      );
      await CustomerPayment.deleteMany(
        { customerId: customer._id },
        session ? { session } : undefined
      );
      await WholesaleCustomer.findByIdAndDelete(
        customer._id,
        session ? { session } : undefined
      );
    });

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};

export const getWholesaleOutstandingSummary = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const customers = await WholesaleCustomer.find().sort({ customerName: 1 }).lean();
    const customerIds = customers.map((c) => c._id as mongoose.Types.ObjectId);
    const statsMap = await aggregateCustomerLedgerSummaries(customerIds);
    const enriched = customers.map((c) => enrichCustomerWithStats(c, statsMap));

    let totalOutstandingAmount = 0;
    let totalCreditBalanceAmount = 0;
    let totalPaymentsReceived = 0;
    let totalWholesaleBills = 0;
    let pendingPaymentsCount = 0;
    let zeroBalanceCount = 0;
    let creditBalanceCount = 0;

    for (const c of enriched) {
      totalPaymentsReceived += Number(c.totalPayments) || 0;
      totalWholesaleBills += Number(c.totalBills) || 0;
      if (c.balanceStatus === 'DEBIT') {
        totalOutstandingAmount += Number(c.outstandingBalance) || 0;
        pendingPaymentsCount += 1;
      } else if (c.balanceStatus === 'CREDIT') {
        totalCreditBalanceAmount += Math.abs(Number(c.outstandingBalance) || 0);
        creditBalanceCount += 1;
      } else {
        zeroBalanceCount += 1;
      }
    }

    res.status(200).json({
      success: true,
      data: {
        summary: {
          totalCustomers: enriched.length,
          totalOutstandingAmount: Number(totalOutstandingAmount.toFixed(2)),
          totalCreditBalanceAmount: Number(totalCreditBalanceAmount.toFixed(2)),
          totalPaymentsReceived: Number(totalPaymentsReceived.toFixed(2)),
          totalWholesaleBills: Number(totalWholesaleBills.toFixed(2)),
          pendingPaymentsCount,
          zeroBalanceCount,
          creditBalanceCount,
        },
        customers: enriched,
      },
    });
  } catch (error) {
    next(error);
  }
};
