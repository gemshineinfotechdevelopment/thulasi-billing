import mongoose, { Schema, Document } from 'mongoose';

export type StockTransferDirection = 'GODOWN_TO_SHOP' | 'SHOP_TO_GODOWN';

export interface IStockTransfer extends Document {
  transferNo: string;
  date: string;
  direction: StockTransferDirection;
  productId?: string;
  productName: string;
  sku?: string;
  unit?: string;
  quantity: number;
  godownBefore: number;
  godownAfter: number;
  shopBefore: number;
  shopAfter: number;
  remarks?: string;
  year: number;
  createdAt: Date;
  updatedAt: Date;
}

const StockTransferSchema = new Schema<IStockTransfer>(
  {
    transferNo: { type: String, required: true, trim: true },
    date: { type: String, required: true },
    direction: {
      type: String,
      enum: ['GODOWN_TO_SHOP', 'SHOP_TO_GODOWN'],
      required: true,
    },
    productId: { type: String, default: '' },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, default: '' },
    unit: { type: String, default: 'Box' },
    quantity: { type: Number, required: true, min: 1 },
    godownBefore: { type: Number, default: 0 },
    godownAfter: { type: Number, default: 0 },
    shopBefore: { type: Number, default: 0 },
    shopAfter: { type: Number, default: 0 },
    remarks: { type: String, default: '' },
    year: { type: Number, default: () => new Date().getFullYear(), index: true },
  },
  { timestamps: true }
);

StockTransferSchema.index({ year: 1, createdAt: -1 });

export const StockTransfer = mongoose.model<IStockTransfer>('StockTransfer', StockTransferSchema);
