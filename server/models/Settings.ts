import mongoose, { Schema, Document } from 'mongoose';
import { getFinancialYear } from '../utils/yearUtils';

export interface ISettings extends Document {
  companyName: string;
  tagline?: string;
  ownerName?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  city?: string;
  pincode?: string;
  state?: string;
  gstin?: string;
  licNo?: string;
  pan?: string;
  logoUrl?: string;
  enableTax?: boolean;
  defaultTaxRate?: string;
  gstTurnoverBaseline?: string;
  gstTurnoverCurrent?: string;
  billingYear?: number | string;
  billingStartDate?: string;
  billingEndDate?: string;
  billingStatus?: string;
  // Wholesale Bill Print Specific Settings
  wholesaleCompanyName?: string;
  wholesaleTagline?: string;
  wholesaleAddress?: string;
  wholesaleGstin?: string;
  wholesalePhone?: string;
  wholesaleDespatchFrom?: string;
  wholesaleHsnCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SettingsSchema: Schema = new Schema(
  {
    companyName: { type: String, default: 'Thulasi Crackers', trim: true },
    tagline: { type: String, default: 'Standard Fire Works & Fancy Crackers', trim: true },
    ownerName: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    whatsapp: { type: String, default: '', trim: true },
    email: { type: String, default: '', trim: true },
    address: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    pincode: { type: String, default: '', trim: true },
    state: { type: String, default: 'Tamil Nadu', trim: true },
    gstin: { type: String, default: '', trim: true },
    licNo: { type: String, default: '', trim: true },
    pan: { type: String, default: '', trim: true },
    logoUrl: { type: String, default: '' },
    enableTax: { type: Boolean, default: false },
    defaultTaxRate: { type: String, default: '18' },
    gstTurnoverBaseline: { type: String, default: '0.00', trim: true },
    gstTurnoverCurrent: { type: String, default: '0.00', trim: true },
    billingYear: { type: Schema.Types.Mixed, default: () => new Date().getFullYear() },
    billingStartDate: { type: String, default: () => `01.04.${getFinancialYear()}`, trim: true },
    billingEndDate: { type: String, default: () => `31.03.${getFinancialYear() + 1}`, trim: true },
    billingStatus: { type: String, default: 'Active', trim: true },
    // Wholesale Bill Print Specific Settings
    wholesaleCompanyName: { type: String, default: '', trim: true },
    wholesaleTagline: { type: String, default: '', trim: true },
    wholesaleAddress: { type: String, default: '', trim: true },
    wholesaleGstin: { type: String, default: '', trim: true },
    wholesalePhone: { type: String, default: '', trim: true },
    wholesaleDespatchFrom: { type: String, default: '', trim: true },
    wholesaleHsnCode: { type: String, default: '3604', trim: true },
  },
  { timestamps: true, strict: false }
);

export const Settings = mongoose.model<ISettings>('Settings', SettingsSchema);
