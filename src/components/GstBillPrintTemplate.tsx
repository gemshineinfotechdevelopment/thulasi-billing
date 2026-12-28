import React from 'react';
import { getStoredSettings } from './SettingsPage';
import { getModulePrintSettings, MODULE_SETTINGS_KEYS } from '../utils/modulePrintSettings';
import { numberToIndianWords } from '../utils/numberToWords';
import { splitProductParticular } from './BillPrintTemplate';

export interface GstProductItem {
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

export const formatCompanyAddressLines = (addr?: string): string[] => {
  if (!addr || typeof addr !== 'string' || !addr.trim() || addr === 'false' || addr === 'true' || addr.toLowerCase().includes('rajivgandhi') || addr.toLowerCase().includes('67 - h/e')) {
    return [];
  }
  const clean = addr.trim();
  if (clean.includes('\n')) {
    const parts = clean.split('\n').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) return parts;
  }
  const match = clean.match(/^(.*?(?:Sivakasi\s*-\s*Virudhunagar\s*Main\s*Road,?|Road,?))\s*(.+)$/i);
  if (match) {
    let line1 = match[1].trim();
    if (!line1.endsWith(',')) line1 += ',';
    const line2 = match[2].trim();
    return [line1, line2];
  }
  const commaIdx = clean.indexOf(',');
  if (commaIdx !== -1 && commaIdx < clean.length - 1) {
    const secondCommaIdx = clean.indexOf(',', commaIdx + 1);
    const splitPoint = secondCommaIdx !== -1 ? secondCommaIdx + 1 : commaIdx + 1;
    return [clean.slice(0, splitPoint).trim(), clean.slice(splitPoint).trim()];
  }
  return [clean];
};

export const formatCurrency = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null || val === '') return '0.00';
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '')) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export const formatTurnover = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null || val === '') return '0.00';
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '')) || 0;
  return num.toFixed(2);
};

export const GstBillPrintTemplate: React.FC<GstBillPrintTemplateProps> = ({ bill, copyLabel }) => {
  const [storeSettings, setStoreSettings] = React.useState(() => getStoredSettings());
  const [salesInvSettings, setSalesInvSettings] = React.useState(() => getModulePrintSettings('salesInvoice'));

  React.useEffect(() => {
    const handleSettingsUpdate = () => {
      setStoreSettings(getStoredSettings());
      setSalesInvSettings(getModulePrintSettings('salesInvoice'));
    };
    window.addEventListener('thulasi_settings_updated', handleSettingsUpdate);
    window.addEventListener(MODULE_SETTINGS_KEYS.salesInvoice.eventName, handleSettingsUpdate);
    return () => {
      window.removeEventListener('thulasi_settings_updated', handleSettingsUpdate);
      window.removeEventListener(MODULE_SETTINGS_KEYS.salesInvoice.eventName, handleSettingsUpdate);
    };
  }, []);

  // Company Details (Prioritize Sales Invoice Print Settings)
  const companyNameLine1 =
    (salesInvSettings.companyName.trim()
      ? salesInvSettings.companyName.trim()
      : storeSettings.companyName && typeof storeSettings.companyName === 'string' && storeSettings.companyName.trim() !== '' && storeSettings.companyName !== 'General' && storeSettings.companyName !== 'false'
      ? storeSettings.companyName.trim()
      : bill.companyName && typeof bill.companyName === 'string' && bill.companyName.trim() !== '' && bill.companyName !== 'General' && bill.companyName !== 'Thulasi Crackers' && bill.companyName !== 'false'
        ? bill.companyName.trim()
        : 'THULASI CRACKERS').toUpperCase();

  const companySubtitle = (salesInvSettings.tagline.trim() || storeSettings.tagline || '').trim();
  const parsedAddrLines = formatCompanyAddressLines(salesInvSettings.address.trim() || storeSettings.address || bill.companyAddress);
  const companyAddressLine1 = parsedAddrLines[0] || '';
  const companyAddressLine2 = parsedAddrLines.slice(1).join(', ') || '';

  const companyPhones =
    salesInvSettings.phone.trim() ||
    (storeSettings.phone && storeSettings.phone.trim() !== ''
      ? storeSettings.phone
      : '');

  const companyEmail =
    salesInvSettings.email.trim() ||
    (storeSettings.email && storeSettings.email.trim() !== ''
      ? storeSettings.email
      : '');

  const rawConfiguredGstin = (salesInvSettings.gstin.trim() || (storeSettings.gstin && typeof storeSettings.gstin === 'string' ? storeSettings.gstin : bill.gstin) || '').trim();

  // Customer Details
  const customerDisplayName = (bill.customerName || '').trim();
  const customerAddressDisplay = (bill.customerAddress || bill.customerCity || '').trim();
  const customerPhoneDisplay = (bill.customerPhone || '').trim();
  const customerGstDisplay = (bill.customerGst && bill.customerGst !== 'N/A' && bill.customerGst !== '-')
    ? bill.customerGst.trim()
    : '';
  const customerAadharDisplay = (bill.customerAadhar && bill.customerAadhar !== 'N/A' && bill.customerAadhar !== '-')
    ? bill.customerAadhar.trim()
    : '';

  // Despatch / Transport Info
  const despatchFromDisplay = (bill.despatchFrom || bill.dispatchFrom || salesInvSettings.despatchFrom.trim() || storeSettings.city || '').trim().toUpperCase();
  const despatchToDisplay = (bill.despatchTo || bill.dispatchTo || customerAddressDisplay || '').trim().toUpperCase();
  const lorryTransportDisplay = (bill.lorryTransport || (bill.transport && bill.transport !== '-' && bill.transport !== '0') ? (bill.lorryTransport || bill.transport) : '') || '';

  // Products
  const products = bill.products || [];
  const prodSubtotal = products.reduce((acc, p) => {
    const q = parseFloat(String(p.quantity || 0)) || 0;
    const r = parseFloat(String(p.rate || 0)) || 0;
    const amt = p.amount ? parseFloat(String(p.amount).replace(/,/g, '')) : q * r;
    return acc + amt;
  }, 0);
  const subtotal = prodSubtotal > 0 ? prodSubtotal : (parseFloat(String(bill.subtotal || bill.total || 0).replace(/,/g, '')) || 0);

  // Discount calculation
  let discountPercent = '0.00';
  let discountAmount = 0;
  if (bill.discountPercent !== undefined && bill.discountPercent !== null && bill.discountPercent !== '') {
    const dPct = parseFloat(String(bill.discountPercent)) || 0;
    discountPercent = dPct.toFixed(2);
    discountAmount = (subtotal * dPct) / 100;
  } else if (bill.discount !== undefined && bill.discount !== null && bill.discount !== '') {
    const dVal = parseFloat(String(bill.discount).replace(/[^0-9.]/g, '')) || 0;
    if (String(bill.discount).includes('%') || (dVal > 0 && dVal <= 100 && !String(bill.discount).startsWith('₹'))) {
      discountPercent = dVal.toFixed(2);
      discountAmount = (subtotal * dVal) / 100;
    } else {
      discountAmount = dVal;
      discountPercent = subtotal > 0 ? ((discountAmount / subtotal) * 100).toFixed(2) : '0.00';
    }
  }

  // Packing & Forwarding (P & F CHGS)
  let packingPercent = '0.00';
  let packingAmount = 0;
  if (bill.packingPercent !== undefined && bill.packingPercent !== null && bill.packingPercent !== '') {
    const pPct = parseFloat(String(bill.packingPercent)) || 0;
    packingPercent = pPct.toFixed(2);
    packingAmount = (subtotal * pPct) / 100;
  } else if (bill.packingCharges !== undefined && bill.packingCharges !== null && bill.packingCharges !== '') {
    const pVal = parseFloat(String(bill.packingCharges).replace(/[^0-9.]/g, '')) || 0;
    if (String(bill.packingCharges).includes('%')) {
      packingPercent = pVal.toFixed(2);
      packingAmount = (subtotal * pVal) / 100;
    } else {
      packingAmount = pVal;
      packingPercent = subtotal > 0 ? ((packingAmount / subtotal) * 100).toFixed(2) : '0.00';
    }
  }

  // Tax calculations
  const taxableBase = Math.max(0, subtotal - discountAmount + packingAmount);
  const rawTaxPctCheck = bill.taxPercent !== undefined && bill.taxPercent !== null ? parseFloat(String(bill.taxPercent)) : undefined;
  const rawIgstCheck = parseFloat(String(bill.igstTotal || 0).replace(/,/g, '')) || 0;
  const rawCgstCheck = parseFloat(String(bill.cgstTotal || 0).replace(/,/g, '')) || 0;
  const isGstApplied =
    bill.applyGst !== undefined
      ? Boolean(bill.applyGst)
      : (rawIgstCheck > 0 || rawCgstCheck > 0 || (rawTaxPctCheck !== undefined && rawTaxPctCheck > 0) || rawTaxPctCheck === undefined);
  const gstinNo = isGstApplied ? rawConfiguredGstin : '';
  const taxType = bill.taxType || (rawIgstCheck > 0 ? 'IGST' : (rawCgstCheck > 0 ? 'CGST_SGST' : 'IGST'));
  const isIgst = taxType === 'IGST' || (rawIgstCheck > 0 && rawCgstCheck === 0);

  let cgstPct = '0';
  let cgstAmt = 0;
  let sgstPct = '0';
  let sgstAmt = 0;
  let igstPct = '0';
  let igstAmt = 0;

  if (isGstApplied) {
    if (isIgst) {
      if (bill.igstPercent !== undefined && bill.igstPercent !== null && String(bill.igstPercent).trim() !== '') {
        igstPct = String(bill.igstPercent);
        igstAmt = (taxableBase * (parseFloat(igstPct) || 0)) / 100;
      } else if (bill.igstTotal !== undefined && bill.igstTotal !== null && String(bill.igstTotal).trim() !== '') {
        igstAmt = parseFloat(String(bill.igstTotal).replace(/,/g, '')) || 0;
        igstPct = taxableBase > 0 ? ((igstAmt / taxableBase) * 100).toFixed(0) : '18';
      } else if (bill.taxPercent !== undefined && bill.taxPercent !== null && String(bill.taxPercent).trim() !== '') {
        igstPct = String(bill.taxPercent);
        igstAmt = (taxableBase * (parseFloat(igstPct) || 0)) / 100;
      } else {
        igstPct = '18';
        igstAmt = (taxableBase * 18) / 100;
      }
    } else {
      if (bill.cgstPercent !== undefined && bill.cgstPercent !== null && String(bill.cgstPercent).trim() !== '') {
        cgstPct = String(bill.cgstPercent);
        cgstAmt = (taxableBase * (parseFloat(cgstPct) || 0)) / 100;
      } else if (bill.cgstTotal !== undefined && bill.cgstTotal !== null && String(bill.cgstTotal).trim() !== '') {
        cgstAmt = parseFloat(String(bill.cgstTotal).replace(/,/g, '')) || 0;
        cgstPct = taxableBase > 0 ? ((cgstAmt / taxableBase) * 100).toFixed(0) : '9';
      } else {
        cgstPct = '9';
        cgstAmt = (taxableBase * 9) / 100;
      }

      if (bill.sgstPercent !== undefined && bill.sgstPercent !== null && String(bill.sgstPercent).trim() !== '') {
        sgstPct = String(bill.sgstPercent);
        sgstAmt = (taxableBase * (parseFloat(sgstPct) || 0)) / 100;
      } else if (bill.sgstTotal !== undefined && bill.sgstTotal !== null && String(bill.sgstTotal).trim() !== '') {
        sgstAmt = parseFloat(String(bill.sgstTotal).replace(/,/g, '')) || 0;
        sgstPct = taxableBase > 0 ? ((sgstAmt / taxableBase) * 100).toFixed(0) : '9';
      } else {
        sgstPct = '9';
        sgstAmt = (taxableBase * 9) / 100;
      }
    }
  }

  const taxSum = isGstApplied ? (isIgst ? igstAmt : cgstAmt + sgstAmt) : 0;
  const netCalculated = taxableBase + taxSum;

  const rawTotalNum = parseFloat(String(bill.total || bill.netAmount || 0).replace(/,/g, '')) || 0;
  const grandTotalNum = rawTotalNum > 0 ? rawTotalNum : Math.round(netCalculated);
  const roundOffVal =
    bill.roundOff !== undefined && bill.roundOff !== null && String(bill.roundOff).trim() !== ''
      ? parseFloat(String(bill.roundOff)) || 0
      : Math.round((grandTotalNum - netCalculated) * 100) / 100;

  const paidAmountNum = Math.max(0, parseFloat(String(bill.paidAmount || 0).replace(/,/g, '')) || 0);
  const balanceDueNum = Math.max(0, grandTotalNum - paidAmountNum);

  const amountInWords = numberToIndianWords(Math.round(grandTotalNum));
  const wordsWithOnly = amountInWords.replace(/\s*Rupees\s*/gi, ' ').replace(/\s+/g, ' ').trim();
  const hsnDisplayHeader = bill.hsnNo || salesInvSettings.hsnCode.trim() || products[0]?.hsnCode || '3604';

  const taxIdentDisplay = (isGstApplied ? customerGstDisplay : '')
    ? customerGstDisplay
    : customerAadharDisplay
    ? `AADHAR ${customerAadharDisplay}`
    : '';

  // Spacer calculation to push vertical lines down
  const spacerMinHeight = Math.max(60, (18 - products.length) * 24);

  return (
    <div
      className="gst-bill-container"
      style={{
        width: '100%',
        maxWidth: '794px',
        margin: '0 auto',
        backgroundColor: '#FFFFFF',
        color: '#000000',
        fontFamily: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
        boxSizing: 'border-box',
        fontSize: '12px',
        padding: '4px',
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
            .gst-bill-container {
              width: 100% !important;
              max-width: none !important;
              padding: 0 !important;
            }
            .gst-page-wrapper {
              page-break-after: always !important;
              break-after: page !important;
              box-shadow: none !important;
              margin-bottom: 0 !important;
            }
            .gst-page-wrapper:last-child {
              page-break-after: auto !important;
              break-after: auto !important;
            }
          }
        `}
      </style>

      {/* Main Outer Box matching attached bill format */}
      <div
        className="gst-page-wrapper"
        style={{
          border: '1px solid #000000',
          boxSizing: 'border-box',
          backgroundColor: '#FFFFFF',
          width: '100%',
        }}
      >
        {/* Top Centered Company Header */}
        <div
          style={{
            borderBottom: '1px solid #000000',
            textAlign: 'center',
            padding: '10px 14px 8px 14px',
            lineHeight: 1.4,
            position: 'relative',
          }}
        >
          {(bill.invoiceCopy || copyLabel) && (
            <div style={{ position: 'absolute', top: '6px', right: '10px', fontSize: '10.5px', fontWeight: 700 }}>
              {bill.invoiceCopy || copyLabel}
            </div>
          )}

          <div
            style={{
              fontSize: '19px',
              fontWeight: 800,
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              color: '#000000',
            }}
          >
            {companyNameLine1}
          </div>

          {companySubtitle && (
            <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '2px' }}>
              {companySubtitle}
            </div>
          )}

          {(companyAddressLine1 || companyAddressLine2) && (
            <div style={{ fontSize: '11.5px', fontWeight: 600, marginTop: '3px' }}>
              <span style={{ marginRight: '4px' }}>📍</span>
              {companyAddressLine1}
              {companyAddressLine1 && companyAddressLine2 && <br />}
              {companyAddressLine2}
            </div>
          )}

          {(gstinNo || companyPhones || companyEmail) && (
            <div
              style={{
                fontSize: '12px',
                fontWeight: 700,
                marginTop: '4px',
                display: 'flex',
                justifyContent: 'center',
                gap: '16px',
                flexWrap: 'wrap',
              }}
            >
              {gstinNo && <span>GSTIN : {gstinNo.toUpperCase()}</span>}
              {companyPhones && <span>Mobile : {companyPhones}</span>}
              {companyEmail && <span>{companyEmail}</span>}
            </div>
          )}
        </div>

        {/* Customer & Invoice Info Row */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            borderBottom: '1px solid #000000',
            padding: '6px 10px',
            fontSize: '12px',
            lineHeight: 1.45,
          }}
        >
          {/* Left: Name, Address, GSTIN / Aadhar, Contact */}
          <table style={{ width: '68%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <tbody>
              <tr>
                <td style={{ width: '78px', fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>Name</td>
                <td style={{ fontWeight: 700, textTransform: 'uppercase', padding: '1px 0' }}>
                  : {customerDisplayName || 'CASH'}
                </td>
              </tr>
              <tr>
                <td style={{ fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>Address</td>
                <td style={{ fontWeight: 600, textTransform: 'uppercase', padding: '1px 0' }}>
                  : {customerAddressDisplay}
                </td>
              </tr>
              <tr>
                <td style={{ fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>GSTIN</td>
                <td style={{ fontWeight: 600, textTransform: 'uppercase', padding: '1px 0' }}>
                  : {taxIdentDisplay}
                </td>
              </tr>
              {customerGstDisplay && customerAadharDisplay && (
                <tr>
                  <td style={{ fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>Aadhar</td>
                  <td style={{ fontWeight: 600, padding: '1px 0' }}>
                    : {customerAadharDisplay}
                  </td>
                </tr>
              )}
              <tr>
                <td style={{ fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>Contact</td>
                <td style={{ fontWeight: 600, padding: '1px 0' }}>
                  : {customerPhoneDisplay}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Right: Invoice No & Date */}
          <table style={{ width: '30%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <tbody>
              <tr>
                <td style={{ fontWeight: 700, textAlign: 'left', padding: '1px 0', whiteSpace: 'nowrap' }}>
                  Invoice No : <span style={{ fontWeight: 800 }}>{bill.billNo || '0001'}</span>
                </td>
              </tr>
              <tr>
                <td style={{ fontWeight: 700, textAlign: 'left', padding: '1px 0', whiteSpace: 'nowrap' }}>
                  Date : <span style={{ fontWeight: 600 }}>{bill.date}</span>
                </td>
              </tr>
              {bill.agent && bill.agent.trim() !== '' && (
                <tr>
                  <td style={{ fontWeight: 700, textAlign: 'left', padding: '1px 0' }}>
                    Agent : <span style={{ fontWeight: 600 }}>{bill.agent.trim()}</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Main Products Table (S.No | Particulars | Qty | Rate | Amount) */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '12px',
            tableLayout: 'fixed',
          }}
        >
          <thead>
            <tr
              style={{
                borderBottom: '1px solid #000000',
                height: '26px',
                backgroundColor: '#FFFFFF',
              }}
            >
              <th style={{ width: '7%', borderRight: '1px solid #000000', textAlign: 'center', fontWeight: 700, padding: '3px 4px' }}>
                S.No
              </th>
              <th style={{ width: '53%', borderRight: '1px solid #000000', textAlign: 'center', fontWeight: 700, padding: '3px 8px' }}>
                Particulars
              </th>
              <th style={{ width: '10%', borderRight: '1px solid #000000', textAlign: 'center', fontWeight: 700, padding: '3px 4px' }}>
                Qty
              </th>
              <th style={{ width: '14%', borderRight: '1px solid #000000', textAlign: 'center', fontWeight: 700, padding: '3px 6px' }}>
                Rate
              </th>
              <th style={{ width: '16%', textAlign: 'center', fontWeight: 700, padding: '3px 6px' }}>
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {products.length === 0 ? (
              <tr style={{ height: '24px', verticalAlign: 'middle' }}>
                <td colSpan={5} style={{ textAlign: 'center', padding: '4px 8px', color: '#64748B' }}>
                  No items
                </td>
              </tr>
            ) : (
              products.map((item, idx) => {
                const qNum = parseFloat(String(item.quantity || 0)) || 0;
                const rNum = parseFloat(String(item.rate || 0)) || 0;
                const rowAmount = item.amount ? parseFloat(String(item.amount).replace(/,/g, '')) : qNum * rNum;
                const { name: prodName, extra: prodExtra } = splitProductParticular(item.particular);

                return (
                  <tr key={idx} style={{ height: '24px', verticalAlign: 'middle' }}>
                    <td style={{ borderRight: '1px solid #000000', textAlign: 'right', padding: '2px 8px', fontWeight: 600 }}>
                      {idx + 1}
                    </td>
                    <td style={{ borderRight: '1px solid #000000', textAlign: 'left', padding: '2px 8px', fontWeight: 600 }}>
                      {prodExtra ? `${prodName} ${prodExtra}` : prodName}
                    </td>
                    <td style={{ borderRight: '1px solid #000000', textAlign: 'right', padding: '2px 10px', fontWeight: 600 }}>
                      {item.quantity}
                    </td>
                    <td style={{ borderRight: '1px solid #000000', textAlign: 'right', padding: '2px 8px', fontWeight: 600 }}>
                      {formatCurrency(item.rate)}
                    </td>
                    <td style={{ textAlign: 'right', padding: '2px 8px', fontWeight: 600 }}>
                      {formatCurrency(rowAmount)}
                    </td>
                  </tr>
                );
              })
            )}

            {/* Spacer to keep vertical column borders extending cleanly */}
            <tr style={{ height: `${spacerMinHeight}px` }}>
              <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
              <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
              <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
              <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
              <td>&nbsp;</td>
            </tr>
          </tbody>
        </table>

        {/* Summary Footer Row: Left HSN CODE | Right Sub Total, Tax, Round off, Grant total */}
        <div
          style={{
            display: 'flex',
            alignItems: 'stretch',
            borderTop: '1px solid #000000',
            borderBottom: '1px solid #000000',
            fontSize: '12px',
          }}
        >
          <div
            style={{
              width: '70%',
              borderRight: '1px solid #000000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              padding: '10px',
            }}
          >
            {isGstApplied ? `HSN CODE : ${hsnDisplayHeader}` : ''}
          </div>

          <div style={{ width: '30%', padding: '5px 8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <tbody>
                <tr>
                  <td style={{ fontWeight: 600, padding: '1.5px 0' }}>Sub Total :</td>
                  <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                    {formatCurrency(subtotal)}
                  </td>
                </tr>
                {discountAmount > 0 && (
                  <tr>
                    <td style={{ fontWeight: 600, padding: '1.5px 0' }}>
                      Discount ({discountPercent}%) :
                    </td>
                    <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                      -{formatCurrency(discountAmount)}
                    </td>
                  </tr>
                )}
                {packingAmount > 0 && (
                  <tr>
                    <td style={{ fontWeight: 600, padding: '1.5px 0' }}>
                      Packing ({packingPercent}%) :
                    </td>
                    <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                      {formatCurrency(packingAmount)}
                    </td>
                  </tr>
                )}
                {isGstApplied && (isIgst ? (
                  <tr>
                    <td style={{ fontWeight: 600, padding: '1.5px 0' }}>IGST {igstPct} %</td>
                    <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                      {formatCurrency(igstAmt)}
                    </td>
                  </tr>
                ) : (
                  <>
                    <tr>
                      <td style={{ fontWeight: 600, padding: '1.5px 0' }}>CGST {cgstPct} %</td>
                      <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                        {formatCurrency(cgstAmt)}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600, padding: '1.5px 0' }}>SGST {sgstPct} %</td>
                      <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                        {formatCurrency(sgstAmt)}
                      </td>
                    </tr>
                  </>
                ))}
                <tr>
                  <td style={{ fontWeight: 600, padding: '1.5px 0' }}>Round off</td>
                  <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                    {formatCurrency(roundOffVal)}
                  </td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 800, fontSize: '13px', paddingTop: '6px' }}>Grant total :</td>
                  <td style={{ fontWeight: 800, fontSize: '13px', textAlign: 'right', paddingTop: '6px' }}>
                    {formatCurrency(grandTotalNum)}
                  </td>
                </tr>
                {paidAmountNum > 0 && (
                  <>
                    <tr>
                      <td style={{ fontWeight: 700, paddingTop: '3px', color: '#166534' }}>Paid :</td>
                      <td style={{ fontWeight: 700, textAlign: 'right', paddingTop: '3px', color: '#166534' }}>
                        {formatCurrency(paidAmountNum)}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 700, padding: '1.5px 0', color: '#991B1B' }}>Balance :</td>
                      <td style={{ fontWeight: 700, textAlign: 'right', padding: '1.5px 0', color: '#991B1B' }}>
                        {formatCurrency(balanceDueNum)}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Amount in Words */}
        <div
          style={{
            borderBottom: '1px solid #000000',
            padding: '5px 10px',
            fontSize: '12px',
            fontWeight: 700,
          }}
        >
          {wordsWithOnly}
        </div>

        {/* Bottom Transport / Despatch & Signature Row */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            padding: '6px 10px 8px 10px',
            fontSize: '11.5px',
            lineHeight: 1.45,
          }}
        >
          <div>
            <div>
              <strong>Transport:</strong> {lorryTransportDisplay}
            </div>
            <div>
              <strong>Despatch from:</strong> {despatchFromDisplay}
            </div>
            <div>
              <strong>Despatch to:</strong> {despatchToDisplay}
            </div>
          </div>

          <div style={{ textAlign: 'center', minWidth: '160px', paddingTop: '28px' }}>
            <div style={{ fontWeight: 700, fontSize: '12px' }}>Authorized Signature</div>
          </div>
        </div>
      </div>
    </div>
  );
};
