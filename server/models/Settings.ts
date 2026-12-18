import mongoose, { Schema, Document } from 'mongoose';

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
    companyName: { type: String, default: 'S.V.M Fireworks Agencies', trim: true },
    tagline: { type: String, default: 'Standard Fire Works & Fancy Crackers', trim: true },
    ownerName: { type: String, default: '', trim: true },
    phone: { type: String, default: '9843067073', trim: true },
    whatsapp: { type: String, default: '8778429299', trim: true },
    email: { type: String, default: '', trim: true },
    address: { type: String, default: 'No. 2/A13 & 2/A14, Sivakasi - Virudhunagar Road, Keela Thiruthangal - 626 130. Tamil Nadu', trim: true },
    city: { type: String, default: 'Sivakasi', trim: true },
    pincode: { type: String, default: '626130', trim: true },
    state: { type: String, default: 'Tamil Nadu', trim: true },
    gstin: { type: String, default: '33ADBFS7999E1ZO', trim: true },
    licNo: { type: String, default: 'E/SS/TN/24/83 (E86652)', trim: true },
    pan: { type: String, default: '', trim: true },
    logoUrl: { type: String, default: '' },
    enableTax: { type: Boolean, default: false },
    defaultTaxRate: { type: String, default: '18' },
    gstTurnoverBaseline: { type: String, default: '726900.00', trim: true },
    gstTurnoverCurrent: { type: String, default: '726900.00', trim: true },
    billingYear: { type: Schema.Types.Mixed, default: () => new Date().getFullYear() },
    billingStartDate: { type: String, default: () => `01-01-${new Date().getFullYear()}`, trim: true },
    billingEndDate: { type: String, default: () => `31-12-${new Date().getFullYear()}`, trim: true },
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
