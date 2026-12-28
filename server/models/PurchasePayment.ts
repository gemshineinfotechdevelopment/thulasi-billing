import mongoose, { Schema, Document } from 'mongoose';

export type PurchasePaymentMode = 'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque' | 'Other';

export interface IPurchasePayment extends Document {
  paymentNumber: string;
  purchaseId: mongoose.Types.ObjectId;
  purchaseNo: string;
  supplierName: string;
  paymentDate: string; // YYYY-MM-DD
  paymentAmount: number;
  paymentMode: PurchasePaymentMode;
  transactionReferenceNumber?: string;
  notes?: string;
  year: number;
  createdAt: Date;
  updatedAt: Date;
}

const PurchasePaymentSchema: Schema = new Schema(
  {
    paymentNumber: { type: String, required: true, trim: true, unique: true },
    purchaseId: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseEntry',
      required: true,
      index: true,
    },
    purchaseNo: { type: String, required: true, trim: true },
    supplierName: { type: String, required: true, trim: true },
    paymentDate: { type: String, required: true, trim: true },
    paymentAmount: { type: Number, required: true, min: 0.01 },
    paymentMode: {
      type: String,
      enum: ['Cash', 'Bank Transfer', 'UPI', 'Cheque', 'Other'],
      required: true,
      default: 'Cash',
    },
    transactionReferenceNumber: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    year: { type: Number, index: true, default: () => new Date().getFullYear() },
  },
  {
    timestamps: true,
    collection: 'purchase_payments',
  }
);

PurchasePaymentSchema.index({ purchaseId: 1, paymentDate: -1 });

export const PurchasePayment = mongoose.model<IPurchasePayment>(
  'PurchasePayment',
  PurchasePaymentSchema
);
