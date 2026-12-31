import React from 'react';
import { getStoredSettings } from './SettingsPage';
import { getModulePrintSettings, MODULE_SETTINGS_KEYS } from '../utils/modulePrintSettings';
import { numberToIndianWords } from '../utils/numberToWords';

export interface BillPrintProduct {
  code?: string | number;
  particular: string;
  quantity: string | number;
  rate: string | number;
  pktUnit?: string;
  content?: string | number;
  amount?: string | number;
  per?: string;
}

export interface BillPrintData {
  billNo: string;
  date: string;
  customerName: string;
  agent?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerCity?: string;
  customerGst?: string;
  customerAadhar?: string;
  companyName?: string;
  companyAddress?: string;
  companyCity?: string;
  companyPincode?: string;
  companyState?: string;
  companyPhone?: string;
  companyWhatsapp?: string;
  logoUrl?: string;
  products: BillPrintProduct[];
  subtotal?: string | number;
  discount?: string | number;
  discountPercent?: string | number;
  packing?: string | number;
  packingCharges?: string | number;
  packingPercent?: string | number;
  tax?: string | number;
  taxType?: string;
  taxPercent?: string | number;
  gstRate?: string | number;
  cgstPercent?: string | number;
  cgstTotal?: string | number;
  sgstPercent?: string | number;
  sgstTotal?: string | number;
  igstPercent?: string | number;
  igstTotal?: string | number;
  roundOff?: string | number;
  amount?: string | number;
  total?: string | number;
  transport?: string;
  caseCount?: string | number;
  paymentMode?: string;
  paymentStatus?: string;
  paidAmount?: string | number;
  rateType?: string;
  notes?: string;
  pdfData?: string;
  pdfUrl?: string;
  priceMap?: string;
  applyGst?: boolean;
  isEstimate?: boolean;
  isWholesale?: boolean;
  isSalesInvoice?: boolean;
  title?: string;
  invoiceTitle?: string;
}

interface BillPrintTemplateProps {
  bill: BillPrintData;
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

export const formatBillDate = (dateStr?: string): string => {
  if (!dateStr) return '';
  const clean = dateStr.trim();
  const ymd = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) {
    return `${ymd[3].padStart(2, '0')}-${ymd[2].padStart(2, '0')}-${ymd[1]}`;
  }
  const dmy = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
  }
  const d = new Date(clean);
  if (!isNaN(d.getTime())) {
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
  }
  return clean;
};

export const numberToWordsClean = (amount: number | string): string => {
  const num = typeof amount === 'string' ? parseFloat(amount.replace(/,/g, '')) : amount;
  if (isNaN(num) || num === 0) return 'Zero';
  const full = numberToIndianWords(Math.round(num));
  return full
    .replace(/\s*Rupees\s*/gi, ' ')
    .replace(/\s*Only\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
};

export const DEFAULT_CRACKER_CODES: Record<string, string> = {};

export const getProductCode = (item: BillPrintProduct): string => {
  if (item.code !== undefined && item.code !== null && String(item.code).trim() !== '') {
    return String(item.code).trim();
  }
  if ((item as any).itemCode !== undefined && (item as any).itemCode !== null && String((item as any).itemCode).trim() !== '') {
    return String((item as any).itemCode).trim();
  }
  if ((item as any).slNo !== undefined && (item as any).slNo !== null && String((item as any).slNo).trim() !== '') {
    return String((item as any).slNo).trim();
  }
  const cleanName = (item.particular || '').toLowerCase().trim();
  if (DEFAULT_CRACKER_CODES[cleanName]) {
    return DEFAULT_CRACKER_CODES[cleanName];
  }
  const noParens = cleanName.replace(/\(.*?\)/g, '').trim();
  if (DEFAULT_CRACKER_CODES[noParens]) {
    return DEFAULT_CRACKER_CODES[noParens];
  }

  // Fallback: search cached price maps in localStorage for matching product name
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('thulasi_pricemaps_')) {
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              for (const map of parsed) {
                if (map && Array.isArray(map.rates)) {
                  for (const r of map.rates) {
                    if (r && r.code && r.productName) {
                      const rName = String(r.productName).toLowerCase().trim();
                      if (rName === cleanName || rName.replace(/\(.*?\)/g, '').trim() === noParens) {
                        return String(r.code).trim();
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  } catch (e) {
    // Ignore storage parse error
  }

  return '';
};

export const splitProductParticular = (particular: string): { name: string; extra: string } => {
  if (!particular) return { name: '', extra: '' };
  const clean = particular.trim();
  const matchParen = clean.match(/^(.*?)\s*(\([^)]{1,25}\))\s*$/);
  if (matchParen && matchParen[1].trim()) {
    return { name: matchParen[1].trim(), extra: matchParen[2].trim() };
  }
  const matchSony = clean.match(/^(.*?)\s+(Sony)$/i);
  if (matchSony) {
    return { name: matchSony[1].trim(), extra: matchSony[2].trim() };
  }
  return { name: clean, extra: '' };
};

export const splitRateAndContent = (item: BillPrintProduct): { rate: string; content: string } => {
  const rNum = parseFloat(String(item.rate || 0).replace(/,/g, '')) || 0;
  const rateStr = Number.isInteger(rNum) ? String(rNum) : rNum.toFixed(2);
  let content = item.content || item.per;
  if (!content && item.pktUnit && !isNaN(Number(item.pktUnit))) {
    content = item.pktUnit;
  }
  if (!content) {
    content = '1';
  }
  return { rate: rateStr, content: String(content).trim() };
};

export const formatRateAndContent = (item: BillPrintProduct): string => {
  const { rate, content } = splitRateAndContent(item);
  return `${rate} / ${content}`;
};

export const paginateProducts = (products: BillPrintProduct[]): BillPrintProduct[][] => {
  if (products.length === 0) return [[]];
  if (products.length <= 28) {
    return [products];
  }
  const pages: BillPrintProduct[][] = [];
  pages.push(products.slice(0, 35));
  let currentIndex = 35;
  while (currentIndex < products.length) {
    const remaining = products.length - currentIndex;
    if (remaining <= 30) {
      pages.push(products.slice(currentIndex, currentIndex + remaining));
      currentIndex += remaining;
    } else {
      pages.push(products.slice(currentIndex, currentIndex + 35));
      currentIndex += 35;
    }
  }
  return pages;
};

export const BillPrintTemplate: React.FC<BillPrintTemplateProps> = ({ bill }) => {
  const [storeSettings, setStoreSettings] = React.useState(() => getStoredSettings());
  const [estimateSettings, setEstimateSettings] = React.useState(() => getModulePrintSettings('estimate'));
  const [wholesaleSettings, setWholesaleSettings] = React.useState(() => getModulePrintSettings('wholesale'));
  const [salesInvoiceSettings, setSalesInvoiceSettings] = React.useState(() => getModulePrintSettings('salesInvoice'));
  const [activeMasterPriceMap, setActiveMasterPriceMap] = React.useState<string>(() => {
    try {
      return localStorage.getItem('thulasi_selected_pricemap_name') || '';
    } catch {
      return '';
    }
  });

  React.useEffect(() => {
    const handleSettingsUpdate = () => {
      setStoreSettings(getStoredSettings());
      setEstimateSettings(getModulePrintSettings('estimate'));
      setWholesaleSettings(getModulePrintSettings('wholesale'));
      setSalesInvoiceSettings(getModulePrintSettings('salesInvoice'));
    };
    const handlePriceMapSelectionUpdate = () => {
      try {
        setActiveMasterPriceMap(localStorage.getItem('thulasi_selected_pricemap_name') || '');
      } catch {}
    };
    window.addEventListener('thulasi_settings_updated', handleSettingsUpdate);
    window.addEventListener(MODULE_SETTINGS_KEYS.estimate.eventName, handleSettingsUpdate);
    window.addEventListener(MODULE_SETTINGS_KEYS.wholesale.eventName, handleSettingsUpdate);
    window.addEventListener(MODULE_SETTINGS_KEYS.salesInvoice.eventName, handleSettingsUpdate);
    window.addEventListener('thulasi_pricemaps_updated', handlePriceMapSelectionUpdate);
    window.addEventListener('thulasi_selected_pricemap_changed', handlePriceMapSelectionUpdate);
    return () => {
      window.removeEventListener('thulasi_settings_updated', handleSettingsUpdate);
      window.removeEventListener(MODULE_SETTINGS_KEYS.estimate.eventName, handleSettingsUpdate);
      window.removeEventListener(MODULE_SETTINGS_KEYS.wholesale.eventName, handleSettingsUpdate);
      window.removeEventListener(MODULE_SETTINGS_KEYS.salesInvoice.eventName, handleSettingsUpdate);
      window.removeEventListener('thulasi_pricemaps_updated', handlePriceMapSelectionUpdate);
      window.removeEventListener('thulasi_selected_pricemap_changed', handlePriceMapSelectionUpdate);
    };
  }, []);

  const invoiceTitle = bill.invoiceTitle || bill.title || (bill.isSalesInvoice ? 'Sales Invoice' : bill.isWholesale ? 'WHOLESALE ESTIMATE' : 'Estimate');
  const isSalesInvoiceBill = Boolean(bill.isSalesInvoice || String(invoiceTitle).toUpperCase().includes('INVOICE'));
  const isWholesaleBill = Boolean(!isSalesInvoiceBill && (bill.isWholesale || String(invoiceTitle).toUpperCase().includes('WHOLESALE')));
  const activeModuleSettings = isSalesInvoiceBill
    ? salesInvoiceSettings
    : isWholesaleBill
    ? wholesaleSettings
    : estimateSettings;

  // Header Details (Prioritize active module Print Settings when configured)
  const companyNameLine1 =
    (activeModuleSettings.companyName.trim()
      ? activeModuleSettings.companyName.trim()
      : storeSettings.companyName && storeSettings.companyName !== 'General' && storeSettings.companyName !== 'false'
      ? storeSettings.companyName
      : bill.companyName && bill.companyName !== 'General' && bill.companyName !== 'false'
      ? bill.companyName
      : 'THULASI CRACKERS').toUpperCase();

  const companySubtitle = (bill.priceMap || activeMasterPriceMap || activeModuleSettings.tagline || '').trim();
  const estAddrLines = activeModuleSettings.address.trim()
    ? activeModuleSettings.address.split('\n').map((l) => l.trim()).filter(Boolean)
    : [];
  const companyAddressLine1 = estAddrLines[0] || storeSettings.address || '2/A13-14, SIVAKASI-VIRUDHUNAGAR MAIN ROAD,';
  const companyAddressLine2 = estAddrLines.slice(1).join(', ') || (estAddrLines.length > 0 ? '' : 'THIRUTHANGAL, SIVAKASI - 626130.');

  const companyPhones =
    activeModuleSettings.phone.trim() ||
    (storeSettings.phone && storeSettings.phone.trim() !== ''
      ? storeSettings.phone
      : '+91 96292 85344, 97900 62612');

  const companyEmail =
    activeModuleSettings.email.trim() ||
    (storeSettings.email && storeSettings.email.trim() !== ''
      ? storeSettings.email
      : 'crackersbazarsivakasi@gmail.com');

  const cgstNum = parseFloat(String(bill.cgstTotal || 0).replace(/,/g, '')) || 0;
  const sgstNum = parseFloat(String(bill.sgstTotal || 0).replace(/,/g, '')) || 0;
  const igstNum = parseFloat(String(bill.igstTotal || 0).replace(/,/g, '')) || 0;
  const explicitTaxNum = parseFloat(String(bill.tax || 0).replace(/,/g, '')) || 0;

  const isGstApplied =
    bill.applyGst === true ||
    igstNum > 0 ||
    cgstNum > 0 ||
    sgstNum > 0 ||
    explicitTaxNum > 0;

  const companyGstinDisplay = isGstApplied
    ? (activeModuleSettings.gstin.trim() || storeSettings.gstin || '').toUpperCase()
    : '';
  const gstTaxNum = isGstApplied
    ? (explicitTaxNum > 0 ? explicitTaxNum : cgstNum + sgstNum + igstNum)
    : 0;
  const gstTaxLabel =
    bill.taxType === 'CGST_SGST'
      ? `CGST (${bill.cgstPercent || 0}%) + SGST (${bill.sgstPercent || 0}%)`
      : `IGST (${bill.igstPercent || bill.taxPercent || bill.gstRate || 18}%)`;
  const paidNum = Math.max(0, parseFloat(String(bill.paidAmount || 0).replace(/,/g, '')) || 0);

  // Subtotal Calculation
  const products = bill.products || [];
  const prodSubtotal = products.reduce((acc, p) => {
    const q = parseFloat(String(p.quantity || 0)) || 0;
    const r = parseFloat(String(p.rate || 0)) || 0;
    const amt = p.amount ? parseFloat(String(p.amount).replace(/,/g, '')) : q * r;
    return acc + amt;
  }, 0);
  const subtotal =
    prodSubtotal > 0
      ? prodSubtotal
      : parseFloat(String(bill.subtotal || bill.amount || bill.total || 0).replace(/,/g, '')) || 0;

  // Discount Calculation
  let discountPercent = '0';
  let discountAmount = 0;
  let isFlatDiscount = false;
  if (bill.discountPercent !== undefined && bill.discountPercent !== null && String(bill.discountPercent).trim() !== '' && (parseFloat(String(bill.discountPercent)) || 0) > 0) {
    const dPct = parseFloat(String(bill.discountPercent)) || 0;
    discountPercent = Number.isInteger(dPct) ? String(dPct) : dPct.toFixed(2);
    discountAmount = (subtotal * dPct) / 100;
  } else if (bill.discount !== undefined && bill.discount !== null && bill.discount !== '') {
    const rawDisc = String(bill.discount).trim();
    const dVal = parseFloat(rawDisc.replace(/[^0-9.]/g, '')) || 0;
    if (rawDisc.includes('%') || (dVal > 0 && dVal <= 100 && !rawDisc.startsWith('₹'))) {
      discountPercent = Number.isInteger(dVal) ? String(dVal) : dVal.toFixed(2);
      discountAmount = (subtotal * dVal) / 100;
    } else {
      discountAmount = dVal;
      isFlatDiscount = dVal > 0 && rawDisc.startsWith('₹');
      const pct = subtotal > 0 ? (discountAmount / subtotal) * 100 : 0;
      discountPercent = Number.isInteger(pct) ? String(pct) : pct.toFixed(0);
    }
  }

  // Packing Calculation
  let packingPercent = '0';
  let packingAmount = 0;
  if (bill.packingPercent !== undefined && bill.packingPercent !== null && bill.packingPercent !== '') {
    const pPct = parseFloat(String(bill.packingPercent)) || 0;
    packingPercent = Number.isInteger(pPct) ? String(pPct) : pPct.toFixed(2);
    packingAmount = (subtotal * pPct) / 100;
  } else if (
    (bill.packingCharges !== undefined && bill.packingCharges !== null && bill.packingCharges !== '') ||
    (bill.packing !== undefined && bill.packing !== null && bill.packing !== '')
  ) {
    const rawPack = String(bill.packingCharges ?? bill.packing).trim();
    const pVal = parseFloat(rawPack.replace(/[^0-9.]/g, '')) || 0;
    if (rawPack.includes('%')) {
      packingPercent = Number.isInteger(pVal) ? String(pVal) : pVal.toFixed(2);
      packingAmount = (subtotal * pVal) / 100;
    } else {
      packingAmount = pVal;
      const pct = subtotal > 0 ? (packingAmount / subtotal) * 100 : 0;
      packingPercent = Number.isInteger(pct) ? String(pct) : pct.toFixed(0);
    }
  }

  // Net Amount (always rounded off to nearest rupee)
  const netCalculated = Math.max(0, subtotal - discountAmount + packingAmount + gstTaxNum);
  const rawTotalNum = parseFloat(String(bill.total || 0).replace(/,/g, '')) || 0;
  const grandTotalNum = Math.round(rawTotalNum > 0 ? rawTotalNum : netCalculated);
  const explicitRoundOff = parseFloat(String(bill.roundOff ?? 'NaN'));
  const roundOffNum = !isNaN(explicitRoundOff)
    ? explicitRoundOff
    : parseFloat((grandTotalNum - netCalculated).toFixed(2));
  const hasRoundOff = Math.abs(roundOffNum) >= 0.005;

  const formattedDate = formatBillDate(bill.date);

  // Paginate items to guarantee exact match with photo
  const pages = paginateProducts(products);

  return (
    <div
      className="Thulasi-bill-print-container"
      style={{
        width: '100%',
        maxWidth: '794px',
        margin: '0 auto',
        backgroundColor: '#FFFFFF',
        color: '#000000',
        fontFamily: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
        fontWeight: 700,
        boxSizing: 'border-box',
      }}
    >
      <style>
        {`
          @media print {
            @page {
              size: A4 portrait;
              margin: 8mm 6mm;
            }
            body {
              margin: 0 !important;
              padding: 0 !important;
              background-color: #FFFFFF !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .Thulasi-bill-print-container {
              width: 100% !important;
              max-width: none !important;
            }
            .Thulasi-page-wrapper {
              page-break-after: always !important;
              break-after: page !important;
              box-shadow: none !important;
              margin-bottom: 0 !important;
            }
            .Thulasi-page-wrapper:last-child {
              page-break-after: auto !important;
              break-after: auto !important;
            }
          }
        `}
      </style>

      {pages.map((pageProducts, pageIdx) => {
        const isFirstPage = pageIdx === 0;
        const isLastPage = pageIdx === pages.length - 1;
        const startItemIndex = pageIdx === 0 ? 0 : 35 + (pageIdx - 1) * 35;
        const pageNumber = pageIdx + 1;

        // Dynamic spacer calculation to push vertical lines down
        const targetPageItems = isLastPage ? 28 : 35;
        const spacerHeight = Math.max(16, (targetPageItems - pageProducts.length) * 22);

        return (
          <div
            key={pageIdx}
            className="Thulasi-page-wrapper"
            style={{
              position: 'relative',
              boxSizing: 'border-box',
              marginBottom: pageIdx < pages.length - 1 ? '32px' : '0',
              paddingBottom: '22px',
            }}
          >
            {/* Outer Box Enclosing Entire Bill */}
            <div
              style={{
                border: '1px solid #000000',
                boxSizing: 'border-box',
                backgroundColor: '#FFFFFF',
              }}
            >
              {/* Header: Company (Left 70%) | Contacts (Right 30%) - Only on Page 1 */}
              {isFirstPage && (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'stretch',
                      borderBottom: '1px solid #000000',
                      minHeight: '76px',
                    }}
                  >
                    {/* Left 70%: Company Details */}
                    <div
                      style={{
                        width: '70%',
                        borderRight: '1px solid #000000',
                        textAlign: 'center',
                        padding: '6px 8px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '17px',
                          fontWeight: 800,
                          letterSpacing: '0.04em',
                          lineHeight: 1.2,
                          color: '#000000',
                        }}
                      >
                        {companyNameLine1}
                      </div>
                      {companySubtitle && (
                        <div
                          style={{
                            fontSize: '10.5px',
                            fontWeight: 600,
                            letterSpacing: '0.03em',
                            lineHeight: 1.25,
                            marginTop: '1px',
                            color: '#000000',
                          }}
                        >
                          {companySubtitle}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 700,
                          lineHeight: 1.25,
                          marginTop: '2px',
                          color: '#000000',
                        }}
                      >
                        {companyAddressLine1}
                      </div>
                      {companyAddressLine2 && (
                        <div
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 700,
                            lineHeight: 1.25,
                            color: '#000000',
                          }}
                        >
                          {companyAddressLine2}
                        </div>
                      )}
                      {companyGstinDisplay && (
                        <div
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            lineHeight: 1.25,
                            marginTop: '2px',
                            color: '#000000',
                          }}
                        >
                          GSTIN : {companyGstinDisplay}
                        </div>
                      )}
                    </div>

                    {/* Right 30%: Contact Information */}
                    <div
                      style={{
                        width: '30%',
                        padding: '6px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        lineHeight: 1.45,
                        color: '#000000',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0 }}>
                          <path d="M6.62 10.79a15.053 15.053 0 006.59 6.59l2.2-2.2a1 1 0 011.02-.24c1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/>
                        </svg>
                        <span style={{ fontWeight: 700 }}>{companyPhones}</span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          marginTop: '4px',
                        }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0 }}>
                          <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                        </svg>
                        <span style={{ fontWeight: 700, wordBreak: 'break-all' }}>
                          {companyEmail}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Title Bar: Estimate */}
                  <div
                    style={{
                      borderBottom: '1px solid #000000',
                      textAlign: 'center',
                      padding: '2px 0',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '14px',
                        fontWeight: 800,
                        textDecoration: 'underline',
                        textUnderlineOffset: '2px',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {invoiceTitle}
                    </span>
                  </div>

                  {/* Info Row: To (Left 65%) | Estimate No & Date (Right 35%) */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'stretch',
                      borderBottom: '1px solid #000000',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    {/* Left: To */}
                    <div
                      style={{
                        width: '65%',
                        borderRight: '1px solid #000000',
                        padding: '4px 8px',
                        lineHeight: 1.35,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center' }}>
                        <span
                          style={{
                            border: '1px solid #000000',
                            padding: '0.5px 4px',
                            fontWeight: 700,
                            fontSize: '12px',
                            marginRight: '8px',
                            lineHeight: 1.1,
                          }}
                        >
                          To
                        </span>
                        <span style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: '12.5px' }}>
                          {bill.customerName || 'CASH'}
                        </span>
                      </div>
                      {(bill.customerAddress || bill.customerCity) && (
                        <div style={{ paddingLeft: '32px', textTransform: 'capitalize', fontWeight: 700 }}>
                          {bill.customerAddress || bill.customerCity}
                        </div>
                      )}
                      {bill.customerPhone && (
                        <div style={{ paddingLeft: '32px', fontWeight: 700 }}>
                          {bill.customerPhone}
                        </div>
                      )}
                      {bill.customerGst && bill.customerGst.trim() !== '' && bill.customerGst !== '-' && (
                        <div style={{ paddingLeft: '32px', fontWeight: 700 }}>
                          GSTIN: {bill.customerGst.trim().toUpperCase()}
                        </div>
                      )}
                      {bill.customerAadhar && bill.customerAadhar.trim() !== '' && bill.customerAadhar !== '-' && (
                        <div style={{ paddingLeft: '32px', fontWeight: 700 }}>
                          Aadhar: {bill.customerAadhar.trim()}
                        </div>
                      )}
                    </div>

                    {/* Right: Bill No & Date */}
                    <div
                      style={{
                        width: '35%',
                        padding: '4px 12px',
                        lineHeight: 1.45,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'flex-start', gap: '8px' }}>
                        <span style={{ fontWeight: 700 }}>
                          {isSalesInvoiceBill ? 'Invoice No:' : isWholesaleBill ? 'Wholesale No:' : 'Estimate No:'}
                        </span>
                        <span style={{ fontWeight: 700 }}>{bill.billNo || '1'}</span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'flex-start',
                          gap: '8px',
                          marginTop: '2px',
                        }}
                      >
                        <span style={{ fontWeight: 700 }}>Date :</span>
                        <span style={{ fontWeight: 700 }}>{formattedDate}</span>
                      </div>
                      {bill.agent && bill.agent.trim() !== '' && (
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'flex-start',
                            gap: '8px',
                            marginTop: '2px',
                          }}
                        >
                          <span style={{ fontWeight: 700 }}>Agent :</span>
                          <span style={{ fontWeight: 700 }}>{bill.agent.trim()}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Products Table */}
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '12px',
                  fontWeight: 700,
                  backgroundColor: '#FFFFFF',
                  tableLayout: 'fixed',
                }}
              >
                <thead>
                  <tr
                    style={{
                      borderBottom: '1px solid #000000',
                      height: '24px',
                      backgroundColor: '#FFFFFF',
                      color: '#000000',
                    }}
                  >
                    <th
                      style={{
                        width: '6%',
                        borderRight: '1px solid #000000',
                        textAlign: 'center',
                        padding: '3px 2px',
                        fontWeight: 700,
                      }}
                    >
                      S.No.
                    </th>
                    <th
                      style={{
                        width: '7%',
                        borderRight: '1px solid #000000',
                        textAlign: 'center',
                        padding: '3px 2px',
                        fontWeight: 700,
                      }}
                    >
                      Code
                    </th>
                    <th
                      style={{
                        width: '49%',
                        borderRight: '1px solid #000000',
                        textAlign: 'center',
                        padding: '3px 8px',
                        fontWeight: 700,
                      }}
                    >
                      Product
                    </th>
                    <th
                      style={{
                        width: '6%',
                        borderRight: '1px solid #000000',
                        textAlign: 'center',
                        padding: '3px 2px',
                        fontWeight: 700,
                      }}
                    >
                      {isWholesaleBill ? 'Case' : 'Qty'}
                    </th>
                    <th
                      style={{
                        width: '18%',
                        borderRight: '1px solid #000000',
                        textAlign: 'center',
                        padding: '3px 4px',
                        fontWeight: 700,
                      }}
                    >
                      Rate (Rs.) / Content
                    </th>
                    <th
                      style={{
                        width: '14%',
                        textAlign: 'center',
                        padding: '3px 4px',
                        fontWeight: 700,
                      }}
                    >
                      Total ₹
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {pageProducts.map((item, idx) => {
                    const rowSNo = startItemIndex + idx + 1;
                    const codeDisplay = getProductCode(item);
                    const { rate, content } = splitRateAndContent(item);
                    const { name: prodName, extra: prodExtra } = splitProductParticular(item.particular);
                    const qNum = parseFloat(String(item.quantity || 0)) || 0;
                    const rNum = parseFloat(String(item.rate || 0)) || 0;
                    const rowAmount = item.amount
                      ? parseFloat(String(item.amount).replace(/,/g, ''))
                      : qNum * rNum;

                    return (
                      <tr
                        key={idx}
                        style={{
                          height: '22px',
                          verticalAlign: 'middle',
                        }}
                      >
                        {/* 1. S.No. */}
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            textAlign: 'center',
                            padding: '2px 2px',
                            fontWeight: 700,
                          }}
                        >
                          {rowSNo}
                        </td>

                        {/* 2. Code */}
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            textAlign: 'center',
                            padding: '2px 2px',
                            fontWeight: 700,
                          }}
                        >
                          {codeDisplay}
                        </td>

                        {/* 3. Product */}
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            textAlign: 'left',
                            padding: '2px 8px',
                            fontWeight: 700,
                            overflow: 'hidden',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {prodExtra ? (
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                              <span>{prodName}</span>
                              <span style={{ paddingLeft: '8px', color: '#000000' }}>{prodExtra}</span>
                            </div>
                          ) : (
                            <span>{prodName}</span>
                          )}
                        </td>

                        {/* 4. Qty */}
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            textAlign: 'right',
                            paddingRight: '10px',
                            fontWeight: 700,
                          }}
                        >
                          {item.quantity}
                        </td>

                        {/* 5. Rate (Rs.) / Content */}
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            padding: '2px 0',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', width: '100%' }}>
                            <span style={{ width: '48%', textAlign: 'right', paddingRight: '4px', fontWeight: 700 }}>
                              {rate}
                            </span>
                            <span style={{ width: '52%', textAlign: 'left', paddingLeft: '4px', fontWeight: 700 }}>
                              / {content}
                            </span>
                          </div>
                        </td>

                        {/* 6. Total ₹ */}
                        <td
                          style={{
                            textAlign: 'right',
                            paddingRight: '10px',
                            fontWeight: 700,
                          }}
                        >
                          {formatCurrency(rowAmount)}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Spacer to push table down and keep vertical borders running */}
                  {spacerHeight > 0 && (
                    <tr style={{ height: `${spacerHeight}px` }}>
                      <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
                      <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
                      <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
                      <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
                      <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
                      <td>&nbsp;</td>
                    </tr>
                  )}

                  {/* Totals Summary Footer (Printed ONLY on the Last Page) */}
                  {isLastPage && (
                    <>
                      {/* Row 1: Sub Total */}
                      <tr style={{ height: '24px', borderTop: '1px solid #000000' }}>
                        {/* Cols 1, 2, 3, 4: Empty space spanning S.No., Code, Product, Qty */}
                        <td
                          colSpan={4}
                          rowSpan={4 + (isGstApplied && gstTaxNum > 0 ? 1 : 0) + (hasRoundOff ? 1 : 0) + (paidNum > 0 ? 2 : 0)}
                          style={{
                            borderRight: '1px solid #000000',
                            verticalAlign: 'bottom',
                            padding: '4px 8px',
                          }}
                        >
                          {isGstApplied && activeModuleSettings.hsnCode.trim() ? (
                            <div style={{ fontSize: '11px', fontWeight: 700 }}>
                              HSN CODE : {activeModuleSettings.hsnCode.trim()}
                            </div>
                          ) : (
                            '\u00A0'
                          )}
                        </td>

                        {/* Col 5: Sub Total Label */}
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            borderBottom: '1px solid #000000',
                            textAlign: 'center',
                            fontWeight: 700,
                            padding: '2px 4px',
                            fontSize: '12px',
                          }}
                        >
                          Sub Total
                        </td>

                        {/* Col 6: Sub Total Amount */}
                        <td
                          style={{
                            borderBottom: '1px solid #000000',
                            textAlign: 'right',
                            fontWeight: 700,
                            paddingRight: '10px',
                            fontSize: '12px',
                          }}
                        >
                          {formatCurrency(subtotal)}
                        </td>
                      </tr>

                      {/* Row 2: Discount */}
                      <tr style={{ height: '24px' }}>
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            borderBottom: '1px solid #000000',
                            textAlign: 'center',
                            fontWeight: 700,
                            padding: '2px 4px',
                            fontSize: '12px',
                          }}
                        >
                          {isFlatDiscount ? 'Discount' : `Discount (${discountPercent}%)`}
                        </td>
                        <td
                          style={{
                            borderBottom: '1px solid #000000',
                            textAlign: 'right',
                            fontWeight: 700,
                            paddingRight: '10px',
                            fontSize: '12px',
                          }}
                        >
                          {formatCurrency(discountAmount)}
                        </td>
                      </tr>

                      {/* Row 3: Packing */}
                      <tr style={{ height: '24px' }}>
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            borderBottom: '1px solid #000000',
                            textAlign: 'center',
                            fontWeight: 700,
                            padding: '2px 4px',
                            fontSize: '12px',
                          }}
                        >
                          Packing ({packingPercent}%)
                        </td>
                        <td
                          style={{
                            borderBottom: '1px solid #000000',
                            textAlign: 'right',
                            fontWeight: 700,
                            paddingRight: '10px',
                            fontSize: '12px',
                          }}
                        >
                          {formatCurrency(packingAmount)}
                        </td>
                      </tr>

                      {/* Optional GST Row (when GST is applied on Estimate) */}
                      {isGstApplied && gstTaxNum > 0 && (
                        <tr style={{ height: '24px' }}>
                          <td
                            style={{
                              borderRight: '1px solid #000000',
                              borderBottom: '1px solid #000000',
                              textAlign: 'center',
                              fontWeight: 700,
                              padding: '2px 4px',
                              fontSize: '12px',
                            }}
                          >
                            {gstTaxLabel}
                          </td>
                          <td
                            style={{
                              borderBottom: '1px solid #000000',
                              textAlign: 'right',
                              fontWeight: 700,
                              paddingRight: '10px',
                              fontSize: '12px',
                            }}
                          >
                            {formatCurrency(gstTaxNum)}
                          </td>
                        </tr>
                      )}

                      {/* Optional Round Off Row */}
                      {hasRoundOff && (
                        <tr style={{ height: '22px' }}>
                          <td
                            style={{
                              borderRight: '1px solid #000000',
                              borderBottom: '1px solid #000000',
                              textAlign: 'center',
                              fontWeight: 700,
                              padding: '2px 4px',
                              fontSize: '12px',
                            }}
                          >
                            Round Off
                          </td>
                          <td
                            style={{
                              borderBottom: '1px solid #000000',
                              textAlign: 'right',
                              fontWeight: 700,
                              paddingRight: '10px',
                              fontSize: '12px',
                            }}
                          >
                            {roundOffNum > 0 ? `+${roundOffNum.toFixed(2)}` : roundOffNum.toFixed(2)}
                          </td>
                        </tr>
                      )}

                      {/* Row 4: Net Amount */}
                      <tr style={{ height: '26px' }}>
                        <td
                          style={{
                            borderRight: '1px solid #000000',
                            borderBottom: paidNum > 0 ? '1px solid #000000' : undefined,
                            textAlign: 'center',
                            fontWeight: 800,
                            padding: '2px 4px',
                            fontSize: '13px',
                          }}
                        >
                          Net Amount
                        </td>
                        <td
                          style={{
                            borderBottom: paidNum > 0 ? '1px solid #000000' : undefined,
                            textAlign: 'right',
                            fontWeight: 800,
                            fontSize: '15px',
                            paddingRight: '10px',
                          }}
                        >
                          {formatCurrency(grandTotalNum)}
                        </td>
                      </tr>

                      {/* Optional Paid / Balance rows */}
                      {paidNum > 0 && (
                        <>
                          <tr style={{ height: '22px' }}>
                            <td
                              style={{
                                borderRight: '1px solid #000000',
                                borderBottom: '1px solid #000000',
                                textAlign: 'center',
                                fontWeight: 700,
                                padding: '2px 4px',
                                fontSize: '12px',
                              }}
                            >
                              Paid Amount
                            </td>
                            <td
                              style={{
                                borderBottom: '1px solid #000000',
                                textAlign: 'right',
                                fontWeight: 700,
                                paddingRight: '10px',
                                fontSize: '12px',
                              }}
                            >
                              {formatCurrency(paidNum)}
                            </td>
                          </tr>
                          <tr style={{ height: '22px' }}>
                            <td
                              style={{
                                borderRight: '1px solid #000000',
                                textAlign: 'center',
                                fontWeight: 700,
                                padding: '2px 4px',
                                fontSize: '12px',
                              }}
                            >
                              Balance Due
                            </td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontWeight: 700,
                                paddingRight: '10px',
                                fontSize: '12px',
                              }}
                            >
                              {formatCurrency(Math.max(0, grandTotalNum - paidNum))}
                            </td>
                          </tr>
                        </>
                      )}
                    </>
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Right Page Number (e.g. 1, 2) */}
            <div
              style={{
                position: 'absolute',
                right: '4px',
                bottom: '2px',
                fontSize: '12px',
                fontWeight: 700,
                color: '#000000',
              }}
            >
              {pageNumber}
            </div>
          </div>
        );
      })}
    </div>
  );
};
