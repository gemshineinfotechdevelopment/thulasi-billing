import mongoose, { Schema, Document } from 'mongoose';

export type OpeningBalanceType = 'DEBIT' | 'CREDIT';
export interface IWholesaleCustomer extends Document {
  idCode: string;
  customerName?: string;
  companyName?: string;
  mobileNumber?: string;
  billingAddress?: string;
  gstNumber?: string;
  state?: string;
  city?: string;
  openingBalance: number;
  openingBalanceType: OpeningBalanceType;
  openingBalanceDate: string;
  year: number;
  createdAt: Date;
  updatedAt: Date;
}

const WholesaleCustomerSchema: Schema = new Schema(
  {
    idCode: { type: String, trim: true, default: '' },
    customerName: { type: String, default: '', trim: true },
    companyName: { type: String, default: '', trim: true },
    mobileNumber: { type: String, default: '', trim: true },
    billingAddress: { type: String, default: '', trim: true },
    gstNumber: { type: String, default: '', trim: true, uppercase: true },
    state: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    openingBalance: { type: Number, default: 0, min: 0 },
    openingBalanceType: {
      type: String,
      enum: ['DEBIT', 'CREDIT'],
      default: 'DEBIT',
    },
    openingBalanceDate: {
      type: String,
      default: () => new Date().toISOString().split('T')[0],
    },
    year: { type: Number, index: true, default: () => new Date().getFullYear() },
  },
  {
    timestamps: true,
    collection: 'wholesale_customers',
  }
);

WholesaleCustomerSchema.index({ customerName: 1 });
WholesaleCustomerSchema.index({ mobileNumber: 1 });

export const WholesaleCustomer = mongoose.model<IWholesaleCustomer>(
  'WholesaleCustomer',
  WholesaleCustomerSchema
);
