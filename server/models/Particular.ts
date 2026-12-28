import mongoose, { Schema, Document } from 'mongoose';

export interface IParticularProductItem {
  code?: string;
  particular: string;
  quantity: string;
  rate: string;
  pktUnit: string;
  pcs?: string;
  amount: string;
  hsnCode?: string;
  gstRate?: string;
  taxableAmount?: string;
  cgst?: string;
  sgst?: string;
  igst?: string;
}

export interface IParticular extends Document {
  customerName: string;
  wholesaleCustomerId?: mongoose.Types.ObjectId | string | null;
  customerCompanyName?: string;
  customerState?: string;
  customerCity?: string;
  agent?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerGst?: string;
  customerAadhar?: string;
  caseCount: string;
  companyName: string;
  discount: string;
  transport: string;
  packing: string;
  billNo: string;
  tax: string;
  amount: string;
  total: string;
  paymentStatus?: 'PAID' | 'UNPAID' | 'PARTIAL';
  paymentMode?: 'CASH' | 'UPI' | 'BANK' | 'CREDIT';
  paidAmount?: string;
  notes?: string;
  date: string;
  pdfData?: string;
  pdfName?: string;
  pdfPublicId?: string;
  products: IParticularProductItem[];
  // GST Specific Fields
  priceMap?: string;
  applyGst?: boolean;
  billType?: 'REGULAR' | 'GST' | 'QUOTATION' | 'ESTIMATE' | string;
  isConverted?: boolean;
  convertedBillNo?: string;
  convertedAt?: Date;
  placeOfSupply?: string;
  reverseCharge?: string;
  vehicleNo?: string;
  ewayBillNo?: string;
  gstRate?: string;
  cgstTotal?: string;
  sgstTotal?: string;
  igstTotal?: string;
  roundOff?: string;
  year?: number | string;
  despatchTo?: string;
  lorryTransport?: string;
  lrNo?: string;
  lrDate?: string;
  taxType?: 'CGST_SGST' | 'IGST' | string;
  taxPercent?: string;
  cgstPercent?: string;
  sgstPercent?: string;
  igstPercent?: string;
  subTotal?: string;
  netAmount?: string;
  inWords?: string;
  billFlag?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ParticularProductItemSchema: Schema = new Schema({
  code: { type: String, default: '' },
  particular: { type: String, required: true },
  quantity: { type: String, default: '' },
  rate: { type: String, default: '' },
  pktUnit: { type: String, default: '' },
  pcs: { type: String, default: '0' },
  amount: { type: String, default: '' },
  hsnCode: { type: String, default: '' },
  gstRate: { type: String, default: '' },
  taxableAmount: { type: String, default: '' },
  cgst: { type: String, default: '' },
  sgst: { type: String, default: '' },
  igst: { type: String, default: '' },
});

const ParticularSchema: Schema = new Schema(
  {
    customerName: { type: String, required: true, trim: true },
    wholesaleCustomerId: {
      type: Schema.Types.ObjectId,
      ref: 'WholesaleCustomer',
      default: null,
      index: true,
    },
    customerCompanyName: { type: String, default: '', trim: true },
    customerState: { type: String, default: '', trim: true },
    customerCity: { type: String, default: '', trim: true },
    agent: { type: String, default: '', trim: true },
    customerPhone: { type: String, default: '' },
    customerAddress: { type: String, default: '' },
    customerGst: { type: String, default: '' },
    customerAadhar: { type: String, default: '' },
    caseCount: { type: String, default: '0' },
    companyName: { type: String, required: true, trim: true },
    discount: { type: String, default: '' },
    transport: { type: String, default: '' },
    packing: { type: String, default: '' },
    billNo: { type: String, required: true, trim: true },
    tax: { type: String, default: '' },
    amount: { type: String, default: '0.00' },
    paymentStatus: { type: String, default: 'UNPAID' },
    paymentMode: { type: String, default: 'CREDIT' },
    paidAmount: { type: String, default: '0.00' },
    notes: { type: String, default: '' },
    date: { type: String, required: true },
    year: { type: Schema.Types.Mixed, index: true, default: () => new Date().getFullYear() },
    pdfData: { type: String, default: '' },
    pdfName: { type: String, default: '' },
    pdfPublicId: { type: String, default: '' },
    products: [ParticularProductItemSchema],
    // GST & Document Specific Fields
    priceMap: { type: String, default: '' },
    applyGst: { type: Boolean },
    billType: { type: String, default: 'REGULAR' },
    isConverted: { type: Boolean, default: false },
    convertedBillNo: { type: String, default: '' },
    convertedAt: { type: Date },
    placeOfSupply: { type: String, default: '' },
    reverseCharge: { type: String, default: 'No' },
    vehicleNo: { type: String, default: '' },
    ewayBillNo: { type: String, default: '' },
    gstRate: { type: String, default: '18' },
    cgstTotal: { type: String, default: '0.00' },
    sgstTotal: { type: String, default: '0.00' },
    igstTotal: { type: String, default: '0.00' },
    roundOff: { type: String, default: '0.00' },
    despatchTo: { type: String, default: '' },
    lorryTransport: { type: String, default: '' },
    lrNo: { type: String, default: '' },
    lrDate: { type: String, default: '' },
    taxType: { type: String, default: 'IGST' },
    taxPercent: { type: String, default: '18' },
    cgstPercent: { type: String, default: '0' },
    sgstPercent: { type: String, default: '0' },
    igstPercent: { type: String, default: '18' },
    subTotal: { type: String, default: '0' },
    netAmount: { type: String, default: '0' },
    inWords: { type: String, default: '' },
    billFlag: { type: String, default: '' },
  },
  { timestamps: true }
);

ParticularSchema.index({ customerName: 1, year: 1 });
ParticularSchema.index({ year: 1, createdAt: -1 });

export const Particular = mongoose.model<IParticular>('Particular', ParticularSchema);

