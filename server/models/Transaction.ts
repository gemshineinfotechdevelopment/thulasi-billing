import mongoose, { Schema, Document } from 'mongoose';

export type TransactionEntryType = 'CASH' | 'JOURNAL';
export type CashDirectionType = 'RECEIPT' | 'PAYMENT';

export interface ITransaction extends Document {
  entryType: TransactionEntryType;
  voucherNo: string;
  date: string;
  year: number;
  // Cash Entry fields
  cashType?: CashDirectionType;
  partyName?: string;
  paymentMode?: 'CASH' | 'UPI' | 'BANK';
  // Journal Entry fields
  debitAccount?: string;
  creditAccount?: string;
  // Common fields
  amount: number;
  narration?: string;
  createdAt: Date;
  updatedAt: Date;
}

const TransactionSchema = new Schema<ITransaction>(
  {
    entryType: {
      type: String,
      enum: ['CASH', 'JOURNAL'],
      required: true,
      index: true,
    },
    voucherNo: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: String,
      required: true,
    },
    year: {
      type: Number,
      default: () => new Date().getFullYear(),
      index: true,
    },
    cashType: {
      type: String,
      enum: ['RECEIPT', 'PAYMENT'],
      default: 'RECEIPT',
    },
    partyName: {
      type: String,
      default: '',
      trim: true,
    },
    paymentMode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK'],
      default: 'CASH',
    },
    debitAccount: {
      type: String,
      default: '',
      trim: true,
    },
    creditAccount: {
      type: String,
      default: '',
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    narration: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

TransactionSchema.index({ entryType: 1, year: 1, createdAt: -1 });

export const Transaction = mongoose.model<ITransaction>('Transaction', TransactionSchema);
