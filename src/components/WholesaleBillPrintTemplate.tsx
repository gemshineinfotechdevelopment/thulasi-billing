import React from 'react';
import { type BillPrintData, formatCurrency, formatBillDate } from './BillPrintTemplate';
import { numberToIndianWords } from '../utils/numberToWords';
import {
  getWholesalePrintSettings,
  WHOLESALE_SETTINGS_UPDATED_EVENT,
  type WholesalePrintSettings,
} from '../utils/wholesaleSettings';

interface WholesaleBillPrintTemplateProps {
  bill: BillPrintData;
}

export interface WholesalePrintMetrics {
  wholesaleSettings: WholesalePrintSettings;
  isGstApplied: boolean;
  subtotal: number;
  discountPercent: string;
  discountAmount: number;
  isFlatDiscount: boolean;
  packingPercent: string;
  packingAmount: number;
  isIgst: boolean;
  cgstPct: string;
  cgstAmt: number;
  sgstPct: string;
  sgstAmt: number;
  igstPct: string;
  igstAmt: number;
  roundOff: number;
  grandTotalNum: number;
  paidAmountNum: number;
  balanceDueNum: number;
  amountInWords: string;
  formattedDate: string;
}

export const computeWholesalePrintMetrics = (bill: BillPrintData): WholesalePrintMetrics => {
  const wholesaleSettings = getWholesalePrintSettings();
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

  let discountPercent = '0';
  let discountAmount = 0;
  let isFlatDiscount = false;

  if (
    bill.discountPercent !== undefined &&
    bill.discountPercent !== null &&
    String(bill.discountPercent).trim() !== '' &&
    (parseFloat(String(bill.discountPercent)) || 0) > 0
  ) {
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

  const taxableBase = Math.max(0, subtotal - discountAmount + packingAmount);

  const rawCgstTotal = parseFloat(String(bill.cgstTotal || 0).replace(/,/g, '')) || 0;
  const rawSgstTotal = parseFloat(String(bill.sgstTotal || 0).replace(/,/g, '')) || 0;
  const rawIgstTotal = parseFloat(String(bill.igstTotal || 0).replace(/,/g, '')) || 0;
  const rawTaxPercent =
    bill.taxPercent !== undefined && bill.taxPercent !== null && String(bill.taxPercent).trim() !== ''
      ? parseFloat(String(bill.taxPercent)) || 0
      : bill.gstRate !== undefined && bill.gstRate !== null && String(bill.gstRate).trim() !== ''
      ? parseFloat(String(bill.gstRate)) || 0
      : 0;

  const isGstApplied =
    bill.applyGst !== undefined
      ? Boolean(bill.applyGst)
      : rawIgstTotal > 0 || rawCgstTotal > 0 || rawSgstTotal > 0 || rawTaxPercent > 0;

  const isIgst =
    bill.taxType === 'IGST' ||
    (bill.taxType !== 'CGST_SGST' && (rawIgstTotal > 0 || rawCgstTotal === 0));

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
        igstAmt = rawIgstTotal > 0 ? rawIgstTotal : (taxableBase * (parseFloat(igstPct) || 0)) / 100;
      } else if (rawIgstTotal > 0) {
        igstAmt = rawIgstTotal;
        igstPct = taxableBase > 0 ? ((igstAmt / taxableBase) * 100).toFixed(0) : String(rawTaxPercent || 0);
      } else if (rawTaxPercent > 0) {
        igstPct = String(rawTaxPercent);
        igstAmt = (taxableBase * rawTaxPercent) / 100;
      }
    } else {
      const halfTax = rawTaxPercent / 2;
      if (bill.cgstPercent !== undefined && bill.cgstPercent !== null && String(bill.cgstPercent).trim() !== '') {
        cgstPct = String(bill.cgstPercent);
        cgstAmt = rawCgstTotal > 0 ? rawCgstTotal : (taxableBase * (parseFloat(cgstPct) || 0)) / 100;
      } else if (rawCgstTotal > 0) {
        cgstAmt = rawCgstTotal;
        cgstPct = taxableBase > 0 ? ((cgstAmt / taxableBase) * 100).toFixed(0) : String(halfTax || 0);
      } else if (halfTax > 0) {
        cgstPct = String(halfTax);
        cgstAmt = (taxableBase * halfTax) / 100;
      }

      if (bill.sgstPercent !== undefined && bill.sgstPercent !== null && String(bill.sgstPercent).trim() !== '') {
        sgstPct = String(bill.sgstPercent);
        sgstAmt = rawSgstTotal > 0 ? rawSgstTotal : (taxableBase * (parseFloat(sgstPct) || 0)) / 100;
      } else if (rawSgstTotal > 0) {
        sgstAmt = rawSgstTotal;
        sgstPct = taxableBase > 0 ? ((sgstAmt / taxableBase) * 100).toFixed(0) : String(halfTax || 0);
      } else if (halfTax > 0) {
        sgstPct = String(halfTax);
        sgstAmt = (taxableBase * halfTax) / 100;
      }
    }
  }

  const taxSum = isGstApplied ? (isIgst ? igstAmt : cgstAmt + sgstAmt) : 0;
  const netCalculated = taxableBase + taxSum;
  const rawTotalNum = parseFloat(String(bill.total || 0).replace(/,/g, '')) || 0;
  const grandTotalNum = rawTotalNum > 0 ? rawTotalNum : Math.round(netCalculated);
  const roundOff =
    bill.roundOff !== undefined && bill.roundOff !== null && String(bill.roundOff).trim() !== ''
      ? parseFloat(String(bill.roundOff)) || 0
      : Math.round((grandTotalNum - netCalculated) * 100) / 100;

  const paidAmountNum = Math.max(0, parseFloat(String(bill.paidAmount || 0).replace(/,/g, '')) || 0);
  const balanceDueNum = Math.max(0, grandTotalNum - paidAmountNum);

  const fullWords = numberToIndianWords(Math.round(grandTotalNum));
  const amountInWords = fullWords.replace(/\s*Rupees\s*/gi, ' ').replace(/\s+/g, ' ').trim();

  return {
    wholesaleSettings,
    isGstApplied,
    subtotal,
    discountPercent,
    discountAmount,
    isFlatDiscount,
    packingPercent,
    packingAmount,
    isIgst,
    cgstPct,
    cgstAmt,
    sgstPct,
    sgstAmt,
    igstPct,
    igstAmt,
    roundOff,
    grandTotalNum,
    paidAmountNum,
    balanceDueNum,
    amountInWords,
    formattedDate: formatBillDate(bill.date),
  };
};

export const WholesaleBillPrintTemplate: React.FC<WholesaleBillPrintTemplateProps> = ({ bill }) => {
  const [, setTick] = React.useState(0);

  React.useEffect(() => {
    const onWholesaleUpdated = () => setTick((t) => t + 1);
    window.addEventListener(WHOLESALE_SETTINGS_UPDATED_EVENT, onWholesaleUpdated);
    return () => window.removeEventListener(WHOLESALE_SETTINGS_UPDATED_EVENT, onWholesaleUpdated);
  }, []);

  const metrics = computeWholesalePrintMetrics(bill);
  const {
    wholesaleSettings,
    isGstApplied,
    subtotal,
    discountPercent,
    discountAmount,
    isFlatDiscount,
    packingPercent,
    packingAmount,
    isIgst,
    cgstPct,
    cgstAmt,
    sgstPct,
    sgstAmt,
    igstPct,
    igstAmt,
    roundOff,
    grandTotalNum,
    paidAmountNum,
    balanceDueNum,
    amountInWords,
    formattedDate,
  } = metrics;

  const products = bill.products || [];
  const addressLines = (wholesaleSettings.address || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const spacerHeight = Math.max(60, (18 - products.length) * 24);
  const transportText = bill.transport && bill.transport !== '0' && bill.transport !== '-' ? bill.transport : '';
  const despatchToText = (bill.customerAddress || bill.customerCity || '').trim().toUpperCase();
  const despatchFromText = (wholesaleSettings.despatchFrom || '').trim().toUpperCase();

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
        boxSizing: 'border-box',
        padding: '4px',
      }}
    >
      <div
        style={{
          border: '1px solid #000000',
          backgroundColor: '#FFFFFF',
        }}
      >
        {/* Top Centered Wholesale Header (Strictly from Wholesale Settings) */}
        <div
          style={{
            borderBottom: '1px solid #000000',
            textAlign: 'center',
            padding: '10px 14px 8px 14px',
            lineHeight: 1.4,
          }}
        >
          <div
            style={{
              fontSize: '19px',
              fontWeight: 800,
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              color: '#000000',
            }}
          >
            {wholesaleSettings.companyName ? wholesaleSettings.companyName.toUpperCase() : 'WHOLESALE BILL'}
          </div>

          {wholesaleSettings.tagline.trim() !== '' && (
            <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '2px' }}>
              {wholesaleSettings.tagline.trim()}
            </div>
          )}

          {addressLines.length > 0 && (
            <div style={{ fontSize: '11.5px', fontWeight: 600, marginTop: '3px' }}>
              <span style={{ marginRight: '4px' }}>📍</span>
              {addressLines.map((line, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <br />}
                  <span>{line}</span>
                </React.Fragment>
              ))}
            </div>
          )}

          {((isGstApplied && wholesaleSettings.gstin.trim() !== '') || wholesaleSettings.phone.trim() !== '' || wholesaleSettings.email.trim() !== '') && (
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
              {isGstApplied && wholesaleSettings.gstin.trim() !== '' && (
                <span>GSTIN : {wholesaleSettings.gstin.trim().toUpperCase()}</span>
              )}
              {wholesaleSettings.phone.trim() !== '' && (
                <span>Mobile : {wholesaleSettings.phone.trim()}</span>
              )}
              {wholesaleSettings.email.trim() !== '' && (
                <span>{wholesaleSettings.email.trim()}</span>
              )}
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
          {/* Left: Name, Address, GSTIN, Contact */}
          <table style={{ width: '68%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <tbody>
              <tr>
                <td style={{ width: '78px', fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>Name</td>
                <td style={{ fontWeight: 700, textTransform: 'uppercase', padding: '1px 0' }}>
                  : {bill.customerName || 'CASH'}
                </td>
              </tr>
              <tr>
                <td style={{ fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>Address</td>
                <td style={{ fontWeight: 600, textTransform: 'uppercase', padding: '1px 0' }}>
                  : {bill.customerAddress || bill.customerCity || ''}
                </td>
              </tr>
              {isGstApplied && bill.customerGst && bill.customerGst.trim() !== '' && bill.customerGst !== 'N/A' && (
                <tr>
                  <td style={{ fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>GSTIN</td>
                  <td style={{ fontWeight: 600, textTransform: 'uppercase', padding: '1px 0' }}>
                    : {bill.customerGst.trim()}
                  </td>
                </tr>
              )}
              <tr>
                <td style={{ fontWeight: 700, verticalAlign: 'top', padding: '1px 0' }}>Contact</td>
                <td style={{ fontWeight: 600, padding: '1px 0' }}>
                  : {bill.customerPhone || ''}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Right: Invoice No & Date */}
          <table style={{ width: '30%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <tbody>
              <tr>
                <td style={{ fontWeight: 700, textAlign: 'left', padding: '1px 0', whiteSpace: 'nowrap' }}>
                  Invoice No : <span style={{ fontWeight: 800 }}>{bill.billNo || '1'}</span>
                </td>
              </tr>
              <tr>
                <td style={{ fontWeight: 700, textAlign: 'left', padding: '1px 0', whiteSpace: 'nowrap' }}>
                  Date : <span style={{ fontWeight: 600 }}>{formattedDate}</span>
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

        {/* Main Products Table (S.No | Particulars | Case | Rate | Amount) */}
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
                Case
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
            {products.map((item, idx) => {
              const qNum = parseFloat(String(item.quantity || 0)) || 0;
              const rNum = parseFloat(String(item.rate || 0)) || 0;
              const rowAmount = item.amount ? parseFloat(String(item.amount).replace(/,/g, '')) : qNum * rNum;
              return (
                <tr key={idx} style={{ height: '24px', verticalAlign: 'middle' }}>
                  <td style={{ borderRight: '1px solid #000000', textAlign: 'right', padding: '2px 8px', fontWeight: 600 }}>
                    {idx + 1}
                  </td>
                  <td style={{ borderRight: '1px solid #000000', textAlign: 'left', padding: '2px 8px', fontWeight: 600 }}>
                    {item.particular}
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
            })}

            {/* Spacer to keep full-page vertical borders */}
            <tr style={{ height: `${spacerHeight}px` }}>
              <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
              <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
              <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
              <td style={{ borderRight: '1px solid #000000' }}>&nbsp;</td>
              <td>&nbsp;</td>
            </tr>
          </tbody>
        </table>

        {/* Summary Footer Row: Left HSN CODE : 3604 | Right Totals */}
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
            {isGstApplied
              ? (wholesaleSettings.hsnCode.trim() ? `HSN CODE : ${wholesaleSettings.hsnCode.trim()}` : 'HSN CODE : 3604')
              : ''}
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
                      {isFlatDiscount ? 'Discount :' : `Discount (${discountPercent}%) :`}
                    </td>
                    <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                      -{formatCurrency(discountAmount)}
                    </td>
                  </tr>
                )}
                {packingAmount > 0 && (
                  <tr>
                    <td style={{ fontWeight: 600, padding: '1.5px 0' }}>
                      Packing{Number(packingPercent) > 0 ? ` (${packingPercent}%)` : ''} :
                    </td>
                    <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                      {formatCurrency(packingAmount)}
                    </td>
                  </tr>
                )}
                {isGstApplied && (isIgst ? (
                  igstAmt > 0 && (
                    <tr>
                      <td style={{ fontWeight: 600, padding: '1.5px 0' }}>IGST {igstPct} %</td>
                      <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                        {formatCurrency(igstAmt)}
                      </td>
                    </tr>
                  )
                ) : (
                  (cgstAmt > 0 || sgstAmt > 0) && (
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
                  )
                ))}
                <tr>
                  <td style={{ fontWeight: 600, padding: '1.5px 0' }}>Round off :</td>
                  <td style={{ fontWeight: 600, textAlign: 'right', padding: '1.5px 0' }}>
                    {formatCurrency(roundOff)}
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
          {amountInWords}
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
              <strong>Transport:</strong> {transportText}
            </div>
            <div>
              <strong>Despatch from:</strong> {despatchFromText}
            </div>
            <div>
              <strong>Despatch to:</strong> {despatchToText}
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
