import mongoose, { Schema, Document } from 'mongoose';

export type CustomerTransactionType = 'OPENING' | 'DEBIT' | 'CREDIT';

export interface ICustomerTransaction extends Document {
  customerId: mongoose.Types.ObjectId;
  transactionDate: string; // Normalized YYYY-MM-DD
  transactionType: CustomerTransactionType;
  referenceId: string;
  referenceNumber: string;
  description: string;
  debitAmount: number;
  creditAmount: number;
  balanceAfterTransaction: number;
  year: number;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerTransactionSchema: Schema = new Schema(
  {
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'WholesaleCustomer',
      required: true,
      index: true,
    },
    transactionDate: { type: String, required: true, trim: true },
    transactionType: {
      type: String,
      enum: ['OPENING', 'DEBIT', 'CREDIT'],
      required: true,
    },
    referenceId: { type: String, default: '', trim: true, index: true },
    referenceNumber: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    debitAmount: { type: Number, required: true, default: 0, min: 0 },
    creditAmount: { type: Number, required: true, default: 0, min: 0 },
    balanceAfterTransaction: { type: Number, required: true, default: 0 },
    year: { type: Number, index: true, default: () => new Date().getFullYear() },
  },
  {
    timestamps: true,
    collection: 'customer_transactions',
  }
);

CustomerTransactionSchema.index({ customerId: 1, transactionDate: 1, createdAt: 1 });
CustomerTransactionSchema.index(
  { customerId: 1, transactionType: 1, referenceId: 1 },
  {
    unique: true,
    partialFilterExpression: { referenceId: { $type: 'string', $gt: '' } },
  }
);

export const CustomerTransaction = mongoose.model<ICustomerTransaction>(
  'CustomerTransaction',
  CustomerTransactionSchema
);
