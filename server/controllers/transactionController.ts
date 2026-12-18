import type { Request, Response, NextFunction } from 'express';
import { Transaction } from '../models/Transaction';

const getPrefixForType = (entryType: string) => (entryType === 'JOURNAL' ? 'JE' : 'CE');

const generateNextVoucherNo = async (entryType: 'CASH' | 'JOURNAL', year?: number): Promise<string> => {
  const prefix = getPrefixForType(entryType);
  const filter: any = { entryType };
  if (year) filter.year = year;

  const existing = await Transaction.find(filter, 'voucherNo').lean();
  let maxNum = 1000;
  for (const doc of existing) {
    const m = String(doc.voucherNo || '').match(/\d+/);
    if (m) {
      const n = parseInt(m[0], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${maxNum + 1}`;
};

export const getTransactions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { entryType, year } = req.query;
    const filter: any = {};

    if (entryType && typeof entryType === 'string') {
      const upper = entryType.trim().toUpperCase();
      if (upper === 'CASH' || upper === 'JOURNAL') {
        filter.entryType = upper;
      }
    }

    if (year && typeof year === 'string' && year.toUpperCase() !== 'ALL') {
      const yNum = Number(year);
      if (!isNaN(yNum)) filter.year = yNum;
    }

    const entries = await Transaction.find(filter).sort({ createdAt: -1, _id: -1 });
    res.status(200).json({ success: true, count: entries.length, data: entries });
  } catch (error) {
    next(error);
  }
};

export const getNextVoucherNo = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const rawType = String(req.query.entryType || 'CASH').trim().toUpperCase();
    const entryType: 'CASH' | 'JOURNAL' = rawType === 'JOURNAL' ? 'JOURNAL' : 'CASH';
    const year = req.query.year ? Number(req.query.year) : undefined;
    const nextVoucherNo = await generateNextVoucherNo(entryType, year && !isNaN(year) ? year : undefined);
    res.status(200).json({ success: true, data: { nextVoucherNo } });
  } catch (error) {
    next(error);
  }
};

export const createTransaction = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const {
      entryType,
      voucherNo,
      date,
      year,
      cashType,
      partyName,
      paymentMode,
      debitAccount,
      creditAccount,
      amount,
      narration,
    } = req.body;

    const normalizedType: 'CASH' | 'JOURNAL' =
      String(entryType || '').trim().toUpperCase() === 'JOURNAL' ? 'JOURNAL' : 'CASH';

    const parsedAmount = Number(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      res.status(400).json({ success: false, error: 'Amount must be greater than 0.' });
      return;
    }

    if (normalizedType === 'CASH' && (!partyName || !String(partyName).trim())) {
      res.status(400).json({ success: false, error: 'Party / Account Name is required for Cash Entry.' });
      return;
    }

    if (normalizedType === 'JOURNAL') {
      if (!debitAccount || !String(debitAccount).trim() || !creditAccount || !String(creditAccount).trim()) {
        res.status(400).json({ success: false, error: 'Both Debit Account and Credit Account are required for Journal Entry.' });
        return;
      }
    }

    const targetYear = Number(year) || new Date().getFullYear();
    const finalVoucherNo =
      voucherNo && String(voucherNo).trim()
        ? String(voucherNo).trim()
        : await generateNextVoucherNo(normalizedType, targetYear);

    const created = await Transaction.create({
      entryType: normalizedType,
      voucherNo: finalVoucherNo,
      date: date || new Date().toISOString().split('T')[0],
      year: targetYear,
      cashType: cashType === 'PAYMENT' ? 'PAYMENT' : 'RECEIPT',
      partyName: partyName ? String(partyName).trim() : '',
      paymentMode: paymentMode === 'UPI' || paymentMode === 'BANK' ? paymentMode : 'CASH',
      debitAccount: debitAccount ? String(debitAccount).trim() : '',
      creditAccount: creditAccount ? String(creditAccount).trim() : '',
      amount: parsedAmount,
      narration: narration ? String(narration).trim() : '',
    });

    res.status(201).json({ success: true, data: created });
  } catch (error) {
    next(error);
  }
};

export const updateTransaction = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const existing = await Transaction.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Transaction entry not found.' });
      return;
    }

    const {
      voucherNo,
      date,
      year,
      cashType,
      partyName,
      paymentMode,
      debitAccount,
      creditAccount,
      amount,
      narration,
    } = req.body;

    if (voucherNo !== undefined && String(voucherNo).trim()) existing.voucherNo = String(voucherNo).trim();
    if (date !== undefined) existing.date = String(date);
    if (year !== undefined) existing.year = Number(year) || existing.year;
    if (cashType !== undefined) existing.cashType = cashType === 'PAYMENT' ? 'PAYMENT' : 'RECEIPT';
    if (partyName !== undefined) existing.partyName = String(partyName).trim();
    if (paymentMode !== undefined) {
      existing.paymentMode = paymentMode === 'UPI' || paymentMode === 'BANK' ? paymentMode : 'CASH';
    }
    if (debitAccount !== undefined) existing.debitAccount = String(debitAccount).trim();
    if (creditAccount !== undefined) existing.creditAccount = String(creditAccount).trim();
    if (amount !== undefined) {
      const parsedAmount = Number(amount);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        res.status(400).json({ success: false, error: 'Amount must be greater than 0.' });
        return;
      }
      existing.amount = parsedAmount;
    }
    if (narration !== undefined) existing.narration = String(narration).trim();

    await existing.save();
    res.status(200).json({ success: true, data: existing });
  } catch (error) {
    next(error);
  }
};

export const deleteTransaction = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const deleted = await Transaction.findByIdAndDelete(req.params.id);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Transaction entry not found.' });
      return;
    }
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};
