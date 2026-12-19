import mongoose, { Schema, Document } from 'mongoose';

export type WholesalePaymentMode = 'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque' | 'Other';

export interface ICustomerPayment extends Document {
  paymentNumber: string;
  customerId: mongoose.Types.ObjectId;
  customerName: string;
  paymentDate: string; // Normalized YYYY-MM-DD
  paymentAmount: number;
  paymentMode: WholesalePaymentMode;
  transactionReferenceNumber?: string;
  notes?: string;
  year: number;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerPaymentSchema: Schema = new Schema(
  {
    paymentNumber: { type: String, required: true, trim: true, unique: true },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'WholesaleCustomer',
      required: true,
      index: true,
    },
    customerName: { type: String, required: true, trim: true },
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
    collection: 'customer_payments',
  }
);

CustomerPaymentSchema.index({ customerId: 1, paymentDate: -1 });

export const CustomerPayment = mongoose.model<ICustomerPayment>(
  'CustomerPayment',
  CustomerPaymentSchema
);
