import React from 'react';
import { BillPrintTemplate, type BillPrintData } from './BillPrintTemplate';

export interface GstProductItem {
  code?: string | number;
  particular: string;
  hsnCode?: string;
  quantity: string | number;
  pcs?: string | number;
  unit?: string;
  rate: string | number;
  discount?: string | number;
  taxableAmount?: string | number;
  gstRate?: string | number;
  cgst?: string | number;
  sgst?: string | number;
  igst?: string | number;
  amount: string | number;
  per?: string;
}

export interface GstBillPrintData {
  billNo: string;
  date: string;
  customerName: string;
  agent?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerCity?: string;
  customerGst?: string;
  customerAadhar?: string;
  customerPan?: string;
  deliveryName?: string;
  deliveryPhone?: string;
  deliveryAddress?: string;
  deliveryGst?: string;
  deliveryAadhar?: string;
  customerState?: string;
  customerStateCode?: string;
  placeOfSupply?: string;
  reverseCharge?: string;
  vehicleNo?: string;
  ewayBillNo?: string;
  transport?: string;
  transportGstin?: string;
  dispatchFrom?: string;
  dispatchTo?: string;
  despatchFrom?: string;
  despatchTo?: string;
  lorryTransport?: string;
  lrNo?: string;
  lrDate?: string;
  caseCount?: string | number;
  companyName?: string;
  companyAddress?: string;
  companyCity?: string;
  companyPincode?: string;
  companyState?: string;
  companyPhone?: string;
  companyWhatsapp?: string;
  gstin?: string;
  licNo?: string;
  hsnNo?: string;
  products: GstProductItem[];
  subtotal?: string | number;
  discount?: string | number;
  discountPercent?: string | number;
  packingCharges?: string | number;
  packingPercent?: string | number;
  taxableAmount?: string | number;
  taxType?: string;
  taxPercent?: string | number;
  cgstPercent?: string | number;
  cgstTotal?: string | number;
  sgstPercent?: string | number;
  sgstTotal?: string | number;
  igstPercent?: string | number;
  igstTotal?: string | number;
  roundOff?: string | number;
  netAmount?: string | number;
  total: string | number;
  previousTurnover?: string | number;
  thisBillTurnover?: string | number;
  totalTurnover?: string | number;
  paymentStatus?: string;
  paymentMode?: string;
  paidAmount?: string | number;
  applyGst?: boolean;
  invoiceCopy?: string;
}

interface GstBillPrintTemplateProps {
  bill: GstBillPrintData;
  copyLabel?: string;
}

export const formatCurrency = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null || val === '') return '0.00';
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '')) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export const gstBillToBillPrintData = (bill: GstBillPrintData): BillPrintData => {
  const cgstNum = parseFloat(String(bill.cgstTotal || 0).replace(/,/g, '')) || 0;
  const sgstNum = parseFloat(String(bill.sgstTotal || 0).replace(/,/g, '')) || 0;
  const igstNum = parseFloat(String(bill.igstTotal || 0).replace(/,/g, '')) || 0;
  const totalTaxNum = cgstNum + sgstNum + igstNum;

  return {
    billNo: bill.billNo || '',
    date: bill.date || '',
    customerName: bill.customerName || '',
    agent: bill.agent || '',
    customerPhone: bill.customerPhone || '',
    customerAddress: bill.customerAddress || bill.customerCity || '',
    customerCity: bill.customerCity || '',
    customerGst: bill.customerGst || '',
    customerAadhar: bill.customerAadhar || '',
    companyName: bill.companyName || 'THULASI CRACKERS',
    companyAddress: bill.companyAddress || '',
    companyCity: bill.companyCity || '',
    companyPincode: bill.companyPincode || '',
    companyState: bill.companyState || '',
    companyPhone: bill.companyPhone || '',
    companyWhatsapp: bill.companyWhatsapp || '',
    subtotal: bill.subtotal,
    discount: bill.discount,
    discountPercent: bill.discountPercent,
    packingCharges: bill.packingCharges,
    packingPercent: bill.packingPercent,
    tax: totalTaxNum > 0 ? totalTaxNum.toFixed(2) : '0',
    taxType: bill.taxType,
    taxPercent: bill.taxPercent,
    cgstPercent: bill.cgstPercent,
    cgstTotal: bill.cgstTotal,
    sgstPercent: bill.sgstPercent,
    sgstTotal: bill.sgstTotal,
    igstPercent: bill.igstPercent,
    igstTotal: bill.igstTotal,
    roundOff: bill.roundOff,
    total: Math.round(parseFloat(String(bill.netAmount || bill.total || 0).replace(/,/g, '')) || 0),
    amount: bill.subtotal || bill.total || 0,
    transport: bill.lorryTransport || bill.transport || '',
    caseCount: bill.caseCount,
    paymentMode: bill.paymentMode,
    paymentStatus: bill.paymentStatus,
    paidAmount: bill.paidAmount,
    applyGst: bill.applyGst !== undefined ? bill.applyGst : true,
    isSalesInvoice: true,
    invoiceTitle: 'Sales Invoice',
    products: (bill.products || []).map((p) => ({
      code: p.code ?? '',
      particular: p.particular,
      quantity: p.quantity,
      rate: p.rate,
      pktUnit: p.unit || p.per || 'Case',
      content: p.unit || p.per || 'Case',
      amount: p.amount,
      per: p.per || p.unit,
    })),
  };
};

export const GstBillPrintTemplate: React.FC<GstBillPrintTemplateProps> = ({ bill, copyLabel }) => {
  return <BillPrintTemplate bill={gstBillToBillPrintData(bill)} copyLabel={copyLabel} />;
};

export default GstBillPrintTemplate;
