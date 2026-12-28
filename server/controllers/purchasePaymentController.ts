import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { PurchaseEntry } from '../models/PurchaseEntry';
import { PurchasePayment, type PurchasePaymentMode } from '../models/PurchasePayment';
import { extractYearFromDate } from '../utils/yearUtils';

const VALID_PAYMENT_MODES: PurchasePaymentMode[] = [
  'Cash',
  'Bank Transfer',
  'UPI',
  'Cheque',
  'Other',
];

const normalizePaymentMode = (mode?: string): PurchasePaymentMode => {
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

const generateNextPurchasePaymentNumber = async (): Promise<string> => {
  const existing = await PurchasePayment.find({}, 'paymentNumber').lean();
  let maxNum = 0;
  for (const p of existing) {
    const m = String(p.paymentNumber || '').match(/\d+/);
    if (m) {
      const n = parseInt(m[0], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PPAY-${(maxNum + 1).toString().padStart(3, '0')}`;
};

export const getNextPurchasePaymentNumber = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const nextPaymentNumber = await generateNextPurchasePaymentNumber();
    res.status(200).json({ success: true, data: { nextPaymentNumber } });
  } catch (error) {
    next(error);
  }
};

export const getPurchasePayments = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { purchaseId, year } = req.query;
    const filter: any = {};

    if (purchaseId && typeof purchaseId === 'string' && mongoose.Types.ObjectId.isValid(purchaseId)) {
      filter.purchaseId = new mongoose.Types.ObjectId(purchaseId);
    }
    if (year && typeof year === 'string' && year !== 'ALL') {
      const yNum = Number(year);
      if (!isNaN(yNum)) filter.year = yNum;
    }

    const payments = await PurchasePayment.find(filter)
      .sort({ paymentDate: -1, createdAt: -1 })
      .lean();

    res.status(200).json({ success: true, count: payments.length, data: payments });
  } catch (error) {
    next(error);
  }
};

export const createPurchasePayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const {
      purchaseId,
      paymentDate,
      paymentAmount,
      paymentMode,
      transactionReferenceNumber,
      notes,
      paymentNumber,
    } = req.body;

    if (!purchaseId || !mongoose.Types.ObjectId.isValid(String(purchaseId))) {
      res.status(400).json({ success: false, error: 'Valid purchaseId is required.' });
      return;
    }

    const purchase = await PurchaseEntry.findById(purchaseId).lean();
    if (!purchase) {
      res.status(404).json({ success: false, error: 'Purchase entry not found.' });
      return;
    }

    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ success: false, error: 'Payment amount must be greater than 0.' });
      return;
    }

    const finalPayNo = String(paymentNumber || '').trim() || (await generateNextPurchasePaymentNumber());
    const finalDate = String(paymentDate || '').trim() || new Date().toISOString().split('T')[0];
    const derivedYear = Number(purchase.year) || extractYearFromDate(finalDate) || new Date().getFullYear();

    const created = await PurchasePayment.create({
      paymentNumber: finalPayNo,
      purchaseId: new mongoose.Types.ObjectId(String(purchaseId)),
      purchaseNo: purchase.purchaseNo,
      supplierName: purchase.supplierName,
      paymentDate: finalDate,
      paymentAmount: Math.round(amount * 100) / 100,
      paymentMode: normalizePaymentMode(paymentMode),
      transactionReferenceNumber: String(transactionReferenceNumber || '').trim(),
      notes: String(notes || '').trim(),
      year: derivedYear,
    });

    res.status(201).json({ success: true, data: created });
  } catch (error) {
    next(error);
  }
};

export const updatePurchasePayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const existing = await PurchasePayment.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Purchase payment not found.' });
      return;
    }

    const {
      purchaseId,
      paymentDate,
      paymentAmount,
      paymentMode,
      transactionReferenceNumber,
      notes,
    } = req.body;

    if (purchaseId && mongoose.Types.ObjectId.isValid(String(purchaseId))) {
      const targetPurchase = await PurchaseEntry.findById(purchaseId).lean();
      if (!targetPurchase) {
        res.status(404).json({ success: false, error: 'Target purchase entry not found.' });
        return;
      }
      existing.purchaseId = new mongoose.Types.ObjectId(String(purchaseId));
      existing.purchaseNo = targetPurchase.purchaseNo;
      existing.supplierName = targetPurchase.supplierName;
      existing.year = Number(targetPurchase.year) || existing.year;
    }

    if (paymentAmount !== undefined) {
      const amt = Number(paymentAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        res.status(400).json({ success: false, error: 'Payment amount must be greater than 0.' });
        return;
      }
      existing.paymentAmount = Math.round(amt * 100) / 100;
    }

    if (paymentDate) existing.paymentDate = String(paymentDate).trim();
    if (paymentMode) existing.paymentMode = normalizePaymentMode(paymentMode);
    if (transactionReferenceNumber !== undefined) {
      existing.transactionReferenceNumber = String(transactionReferenceNumber || '').trim();
    }
    if (notes !== undefined) {
      existing.notes = String(notes || '').trim();
    }

    await existing.save();
    res.status(200).json({ success: true, data: existing });
  } catch (error) {
    next(error);
  }
};

export const deletePurchasePayment = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const existing = await PurchasePayment.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Purchase payment not found.' });
      return;
    }

    await PurchasePayment.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};
