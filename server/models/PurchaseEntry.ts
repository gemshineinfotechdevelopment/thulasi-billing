import mongoose, { Schema, Document } from 'mongoose';

export interface IPurchaseEntryItem {
  productId?: string;
  productName: string;
  sku?: string;
  category?: string;
  unit?: string;
  quantity: number;
  pcs?: number;
  rate: number;
  amount: number;
}

export interface IPurchaseEntry extends Document {
  purchaseNo: string;
  date: string;
  supplierName: string;
  invoiceNo?: string;
  destination: 'Godown' | 'Shop';
  items: IPurchaseEntryItem[];
  totalAmount: number;
  notes?: string;
  year: number;
  createdAt: Date;
  updatedAt: Date;
}

const PurchaseEntryItemSchema = new Schema<IPurchaseEntryItem>(
  {
    productId: { type: String, default: '' },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, default: '' },
    category: { type: String, default: 'General' },
    unit: { type: String, default: 'Box' },
    quantity: { type: Number, required: true, min: 0 },
    pcs: { type: Number, default: 0, min: 0 },
    rate: { type: Number, default: 0, min: 0 },
    amount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const PurchaseEntrySchema = new Schema<IPurchaseEntry>(
  {
    purchaseNo: { type: String, required: true, trim: true },
    date: { type: String, required: true },
    supplierName: { type: String, required: true, trim: true },
    invoiceNo: { type: String, default: '', trim: true },
    destination: { type: String, enum: ['Godown', 'Shop'], default: 'Godown' },
    items: { type: [PurchaseEntryItemSchema], default: [] },
    totalAmount: { type: Number, default: 0 },
    notes: { type: String, default: '' },
    year: { type: Number, default: () => new Date().getFullYear(), index: true },
  },
  { timestamps: true }
);

PurchaseEntrySchema.index({ year: 1, createdAt: -1 });

export const PurchaseEntry = mongoose.model<IPurchaseEntry>('PurchaseEntry', PurchaseEntrySchema);
