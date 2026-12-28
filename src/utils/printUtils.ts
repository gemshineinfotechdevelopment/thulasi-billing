import {
  type BillPrintData,
  formatCurrency,
  formatBillDate,
  getProductCode,
  splitRateAndContent,
  splitProductParticular,
  paginateProducts,
} from '../components/BillPrintTemplate';
import { type GstBillPrintData } from '../components/GstBillPrintTemplate';
import { getStoredSettings } from '../components/SettingsPage';
import { getModulePrintSettings } from './modulePrintSettings';
import { numberToIndianWords } from './numberToWords';
import { computeWholesalePrintMetrics } from '../components/WholesaleBillPrintTemplate';

/**
 * Robust date parser supporting DD-MM-YYYY, YYYY-MM-DD, DD/MM/YYYY, ISO, etc.
 */
export const parseDateToTimestamp = (dateStr: string): number => {
  if (!dateStr || typeof dateStr !== 'string') return 0;
  const clean = dateStr.trim();

  // Format: DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    return new Date(year, month, day).getTime();
  }

  // Format: YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10) - 1;
    const day = parseInt(ymdMatch[3], 10);
    return new Date(year, month, day).getTime();
  }

  const parsed = Date.parse(clean);
  return isNaN(parsed) ? 0 : parsed;
};

/**
 * Checks whether an item's date falls within [fromDate, toDate]
 */
export const isDateInRange = (dateStr: string, fromDateStr: string, toDateStr: string): boolean => {
  if (!fromDateStr && !toDateStr) return true;
  const itemTime = parseDateToTimestamp(dateStr);
  if (!itemTime) return true;

  if (fromDateStr) {
    const fromTime = parseDateToTimestamp(fromDateStr);
    if (fromTime && itemTime < fromTime) return false;
  }

  if (toDateStr) {
    const toTime = parseDateToTimestamp(toDateStr);
    // Include the full day until 23:59:59
    if (toTime && itemTime > toTime + (24 * 60 * 60 * 1000 - 1)) return false;
  }

  return true;
};

export const generateBillHtml = (bill: BillPrintData): string => {
  const storeSettings = getStoredSettings();
  const estimateSettings = getModulePrintSettings('estimate');

  const companyNameLine1 =
    (estimateSettings.companyName.trim()
      ? estimateSettings.companyName.trim()
      : storeSettings.companyName && storeSettings.companyName !== 'General' && storeSettings.companyName !== 'false'
      ? storeSettings.companyName
      : bill.companyName && bill.companyName !== 'General' && bill.companyName !== 'false'
      ? bill.companyName
      : 'THULASI CRACKERS').toUpperCase();

  const storedPriceMap = (() => {
    try {
      return typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem('thulasi_selected_pricemap_name') || ''
        : '';
    } catch {
      return '';
    }
  })();
  const companySubtitle = (bill.priceMap || storedPriceMap || estimateSettings.tagline || '').trim();
  const estAddrLines = estimateSettings.address.trim()
    ? estimateSettings.address.split('\n').map((l) => l.trim()).filter(Boolean)
    : [];
  const companyAddressLine1 = estAddrLines[0] || '2/A13-14, SIVAKASI-VIRUDHUNAGAR MAIN ROAD,';
  const companyAddressLine2 = estAddrLines.slice(1).join(', ') || (estAddrLines.length > 0 ? '' : 'THIRUTHANGAL, SIVAKASI - 626130.');

  const companyPhones =
    estimateSettings.phone.trim() ||
    (storeSettings.phone && storeSettings.phone.trim() !== ''
      ? storeSettings.phone
      : '+91 96292 85344, 97900 62612');

  const companyEmail =
    estimateSettings.email.trim() ||
    (storeSettings.email && storeSettings.email.trim() !== ''
      ? storeSettings.email
      : 'crackersbazarsivakasi@gmail.com');

  const isGstApplied =
    bill.applyGst === true ||
    parseFloat(String(bill.igstTotal || 0).replace(/,/g, '')) > 0 ||
    parseFloat(String(bill.cgstTotal || 0).replace(/,/g, '')) > 0 ||
    parseFloat(String(bill.sgstTotal || 0).replace(/,/g, '')) > 0 ||
    parseFloat(String(bill.tax || 0).replace(/,/g, '')) > 0;
  const companyGstinDisplay = isGstApplied
    ? (estimateSettings.gstin.trim() || storeSettings.gstin || '').toUpperCase()
    : '';
  const gstTaxNum = isGstApplied ? (parseFloat(String(bill.tax || 0).replace(/,/g, '')) || 0) : 0;
  const gstTaxLabel =
    bill.taxType === 'CGST_SGST'
      ? `CGST (${bill.cgstPercent || 0}%) + SGST (${bill.sgstPercent || 0}%)`
      : `IGST (${bill.igstPercent || bill.taxPercent || bill.gstRate || 18}%)`;
  const paidNum = Math.max(0, parseFloat(String(bill.paidAmount || 0).replace(/,/g, '')) || 0);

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

  const netCalculated = Math.max(0, subtotal - discountAmount + packingAmount);
  const rawTotalNum = parseFloat(String(bill.total || 0).replace(/,/g, '')) || 0;
  const grandTotalNum = rawTotalNum > 0 ? rawTotalNum : Math.round(netCalculated);

  const formattedDate = formatBillDate(bill.date);
  const invoiceTitle = bill.invoiceTitle || bill.title || (bill.isEstimate ? 'Estimate' : 'Estimate');

  const pages = paginateProducts(products);

  const pagesHtml = pages
    .map((pageProducts, pageIdx) => {
      const isFirstPage = pageIdx === 0;
      const isLastPage = pageIdx === pages.length - 1;
      const startItemIndex = pageIdx === 0 ? 0 : 35 + (pageIdx - 1) * 35;
      const pageNumber = pageIdx + 1;
      const targetPageItems = isLastPage ? 28 : 35;
      const spacerHeight = Math.max(16, (targetPageItems - pageProducts.length) * 22);

      const rowsHtml = pageProducts
        .map((item, idx) => {
          const rowSNo = startItemIndex + idx + 1;
          const codeDisplay = getProductCode(item);
          const { rate, content } = splitRateAndContent(item);
          const { name: prodName, extra: prodExtra } = splitProductParticular(item.particular);
          const qNum = parseFloat(String(item.quantity || 0)) || 0;
          const rNum = parseFloat(String(item.rate || 0)) || 0;
          const rowAmount = item.amount ? parseFloat(String(item.amount).replace(/,/g, '')) : qNum * rNum;

          const prodDisplayHtml = prodExtra
            ? `<div style="display: flex; justify-content: space-between; align-items: center; width: 100%;"><span>${prodName}</span><span style="padding-left: 8px; color: #000000;">${prodExtra}</span></div>`
            : `<span>${prodName}</span>`;

          return `
            <tr style="height: 22px; vertical-align: middle; font-weight: 700;">
              <td style="border-right: 1px solid #000000; text-align: center; padding: 2px 2px; font-weight: 700;">${rowSNo}</td>
              <td style="border-right: 1px solid #000000; text-align: center; padding: 2px 2px; font-weight: 700;">${codeDisplay}</td>
              <td style="border-right: 1px solid #000000; text-align: left; padding: 2px 8px; font-weight: 700; overflow: hidden; white-space: nowrap;">${prodDisplayHtml}</td>
              <td style="border-right: 1px solid #000000; text-align: right; padding-right: 10px; font-weight: 700;">${item.quantity}</td>
              <td style="border-right: 1px solid #000000; padding: 2px 0;">
                <div style="display: flex; justify-content: center; align-items: center; width: 100%;">
                  <span style="width: 48%; text-align: right; padding-right: 4px; font-weight: 700;">${rate}</span>
                  <span style="width: 52%; text-align: left; padding-left: 4px; font-weight: 700;">/ ${content}</span>
                </div>
              </td>
              <td style="text-align: right; padding-right: 10px; font-weight: 700;">${formatCurrency(rowAmount)}</td>
            </tr>
          `;
        })
        .join('');

      const spacerHtml =
        spacerHeight > 0
          ? `
            <tr style="height: ${spacerHeight}px;">
              <td style="border-right: 1px solid #000000;">&nbsp;</td>
              <td style="border-right: 1px solid #000000;">&nbsp;</td>
              <td style="border-right: 1px solid #000000;">&nbsp;</td>
              <td style="border-right: 1px solid #000000;">&nbsp;</td>
              <td style="border-right: 1px solid #000000;">&nbsp;</td>
              <td>&nbsp;</td>
            </tr>
          `
          : '';

      const summaryHtml = isLastPage
        ? `
          <tr style="height: 24px; border-top: 1px solid #000000;">
            <td colspan="4" rowspan="${4 + (isGstApplied && gstTaxNum > 0 ? 1 : 0) + (paidNum > 0 ? 2 : 0)}" style="border-right: 1px solid #000000; vertical-align: bottom; padding: 4px 8px;">
              ${isGstApplied && estimateSettings.hsnCode.trim() ? `<div style="font-size: 11px; font-weight: 700;">HSN CODE : ${estimateSettings.hsnCode.trim()}</div>` : '&nbsp;'}
            </td>
            <td style="border-right: 1px solid #000000; border-bottom: 1px solid #000000; text-align: center; font-weight: 700; padding: 2px 4px; font-size: 12px;">
              Sub Total
            </td>
            <td style="border-bottom: 1px solid #000000; text-align: right; font-weight: 700; padding-right: 10px; font-size: 12px;">
              ${formatCurrency(subtotal)}
            </td>
          </tr>
          <tr style="height: 24px;">
            <td style="border-right: 1px solid #000000; border-bottom: 1px solid #000000; text-align: center; font-weight: 700; padding: 2px 4px; font-size: 12px;">
              ${isFlatDiscount ? 'Discount' : `Discount (${discountPercent}%)`}
            </td>
            <td style="border-bottom: 1px solid #000000; text-align: right; font-weight: 700; padding-right: 10px; font-size: 12px;">
              ${formatCurrency(discountAmount)}
            </td>
          </tr>
          <tr style="height: 24px;">
            <td style="border-right: 1px solid #000000; border-bottom: 1px solid #000000; text-align: center; font-weight: 700; padding: 2px 4px; font-size: 12px;">
              Packing (${packingPercent}%)
            </td>
            <td style="border-bottom: 1px solid #000000; text-align: right; font-weight: 700; padding-right: 10px; font-size: 12px;">
              ${formatCurrency(packingAmount)}
            </td>
          </tr>
          ${isGstApplied && gstTaxNum > 0 ? `
            <tr style="height: 24px;">
              <td style="border-right: 1px solid #000000; border-bottom: 1px solid #000000; text-align: center; font-weight: 700; padding: 2px 4px; font-size: 12px;">
                ${gstTaxLabel}
              </td>
              <td style="border-bottom: 1px solid #000000; text-align: right; font-weight: 700; padding-right: 10px; font-size: 12px;">
                ${formatCurrency(gstTaxNum)}
              </td>
            </tr>
          ` : ''}
          <tr style="height: 26px;">
            <td style="border-right: 1px solid #000000; ${paidNum > 0 ? 'border-bottom: 1px solid #000000;' : ''} text-align: center; font-weight: 800; padding: 2px 4px; font-size: 13px;">
              Net Amount
            </td>
            <td style="${paidNum > 0 ? 'border-bottom: 1px solid #000000;' : ''} text-align: right; font-weight: 800; font-size: 15px; padding-right: 10px;">
              ${formatCurrency(grandTotalNum)}
            </td>
          </tr>
          ${paidNum > 0 ? `
            <tr style="height: 22px;">
              <td style="border-right: 1px solid #000000; border-bottom: 1px solid #000000; text-align: center; font-weight: 700; padding: 2px 4px; font-size: 12px;">
                Paid Amount
              </td>
              <td style="border-bottom: 1px solid #000000; text-align: right; font-weight: 700; padding-right: 10px; font-size: 12px;">
                ${formatCurrency(paidNum)}
              </td>
            </tr>
            <tr style="height: 22px;">
              <td style="border-right: 1px solid #000000; text-align: center; font-weight: 700; padding: 2px 4px; font-size: 12px;">
                Balance Due
              </td>
              <td style="text-align: right; font-weight: 700; padding-right: 10px; font-size: 12px;">
                ${formatCurrency(Math.max(0, grandTotalNum - paidNum))}
              </td>
            </tr>
          ` : ''}
        `
        : '';

      const headerHtml = isFirstPage
        ? `
          <div style="display: flex; align-items: stretch; border-bottom: 1px solid #000000; min-height: 76px;">
            <div style="width: 70%; border-right: 1px solid #000000; text-align: center; padding: 6px 8px; display: flex; flex-direction: column; justify-content: center;">
              <div style="font-size: 17px; font-weight: 800; letter-spacing: 0.04em; line-height: 1.2; color: #000000;">${companyNameLine1}</div>
              ${companySubtitle ? `<div style="font-size: 10.5px; font-weight: 600; letter-spacing: 0.03em; line-height: 1.25; margin-top: 1px; color: #000000;">${companySubtitle}</div>` : ''}
              <div style="font-size: 11.5px; font-weight: 700; line-height: 1.25; margin-top: 2px; color: #000000;">${companyAddressLine1}</div>
              ${companyAddressLine2 ? `<div style="font-size: 11.5px; font-weight: 700; line-height: 1.25; color: #000000;">${companyAddressLine2}</div>` : ''}
              ${companyGstinDisplay ? `<div style="font-size: 11px; font-weight: 700; line-height: 1.25; margin-top: 2px; color: #000000;">GSTIN : ${companyGstinDisplay}</div>` : ''}
            </div>
            <div style="width: 30%; padding: 6px 10px; display: flex; flex-direction: column; justify-content: center; font-size: 11.5px; font-weight: 700; line-height: 1.45; color: #000000;">
              <div style="display: flex; align-items: center; gap: 6px;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="flex-shrink: 0;">
                  <path d="M6.62 10.79a15.053 15.053 0 006.59 6.59l2.2-2.2a1 1 0 011.02-.24c1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/>
                </svg>
                <span style="font-weight: 700;">${companyPhones}</span>
              </div>
              <div style="display: flex; align-items: center; gap: 6px; margin-top: 4px;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="flex-shrink: 0;">
                  <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                </svg>
                <span style="font-weight: 700; word-break: break-all;">${companyEmail}</span>
              </div>
            </div>
          </div>
          <div style="border-bottom: 1px solid #000000; text-align: center; padding: 2px 0;">
            <span style="font-size: 14px; font-weight: 800; text-decoration: underline; text-underline-offset: 2px; letter-spacing: 0.04em;">${invoiceTitle}</span>
          </div>
          <div style="display: flex; align-items: stretch; border-bottom: 1px solid #000000; font-size: 12px; font-weight: 700;">
            <div style="width: 65%; border-right: 1px solid #000000; padding: 4px 8px; line-height: 1.35;">
              <div style="display: flex; align-items: center;">
                <span style="border: 1px solid #000000; padding: 0.5px 4px; font-weight: 700; font-size: 12px; margin-right: 8px; line-height: 1.1;">To</span>
                <span style="font-weight: 700; text-transform: uppercase; font-size: 12.5px;">${bill.customerName || 'CASH'}</span>
              </div>
              ${(bill.customerAddress || bill.customerCity) ? `<div style="padding-left: 32px; text-transform: capitalize; font-weight: 700;">${bill.customerAddress || bill.customerCity}</div>` : ''}
              ${bill.customerPhone ? `<div style="padding-left: 32px; font-weight: 700;">${bill.customerPhone}</div>` : ''}
            </div>
            <div style="width: 35%; padding: 4px 12px; line-height: 1.45; display: flex; flex-direction: column; justify-content: center;">
              <div style="display: flex; justify-content: flex-start; gap: 8px;">
                <span style="font-weight: 700;">Estimate No:</span>
                <span style="font-weight: 700;">${bill.billNo || '1'}</span>
              </div>
              <div style="display: flex; justify-content: flex-start; gap: 8px; margin-top: 2px;">
                <span style="font-weight: 700;">Date :</span>
                <span style="font-weight: 700;">${formattedDate}</span>
              </div>
              ${bill.agent && bill.agent.trim() !== '' ? `<div style="display: flex; justify-content: flex-start; gap: 8px; margin-top: 2px;"><span style="font-weight: 700;">Agent :</span><span style="font-weight: 700;">${bill.agent.trim()}</span></div>` : ''}
            </div>
          </div>
        `
        : '';

      return `
        <div class="Thulasi-page-wrapper" style="position: relative; box-sizing: border-box; margin-bottom: ${pageIdx < pages.length - 1 ? '32px' : '0'}; padding-bottom: 22px;">
          <div style="border: 1px solid #000000; box-sizing: border-box; background-color: #FFFFFF;">
            ${headerHtml}
            <table style="width: 100%; border-collapse: collapse; font-size: 12px; font-weight: 700; background-color: #FFFFFF; table-layout: fixed;">
              <thead>
                <tr style="border-bottom: 1px solid #000000; height: 24px; background-color: #FFFFFF; color: #000000;">
                  <th style="width: 6%; border-right: 1px solid #000000; text-align: center; padding: 3px 2px; font-weight: 700;">S.No.</th>
                  <th style="width: 7%; border-right: 1px solid #000000; text-align: center; padding: 3px 2px; font-weight: 700;">Code</th>
                  <th style="width: 49%; border-right: 1px solid #000000; text-align: center; padding: 3px 8px; font-weight: 700;">Product</th>
                  <th style="width: 6%; border-right: 1px solid #000000; text-align: center; padding: 3px 2px; font-weight: 700;">Qty</th>
                  <th style="width: 18%; border-right: 1px solid #000000; text-align: center; padding: 3px 4px; font-weight: 700;">Rate (Rs.) / Content</th>
                  <th style="width: 14%; text-align: center; padding: 3px 4px; font-weight: 700;">Total ₹</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
                ${spacerHtml}
                ${summaryHtml}
              </tbody>
            </table>
          </div>
          <div style="position: absolute; right: 4px; bottom: 2px; font-size: 12px; font-weight: 700; color: #000000;">
            ${pageNumber}
          </div>
        </div>
      `;
    })
    .join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${invoiceTitle} #${bill.billNo || ''}</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      font-weight: 700;
      background-color: #FFFFFF;
      color: #000000;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    @page {
      size: A4 portrait;
      margin: 8mm 6mm;
    }
    .Thulasi-bill-print-container {
      width: 100%;
      max-width: 794px;
      margin: 0 auto;
      background-color: #FFFFFF;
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
  </style>
</head>
<body>
  <div class="Thulasi-bill-print-container">
    ${pagesHtml}
  </div>
</body>
</html>
  `;
};

export const generateWholesaleBillHtml = (bill: BillPrintData): string => {
  const esc = (val: unknown): string =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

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

  const rowsHtml = products
    .map((item, idx) => {
      const qNum = parseFloat(String(item.quantity || 0)) || 0;
      const rNum = parseFloat(String(item.rate || 0)) || 0;
      const rowAmount = item.amount ? parseFloat(String(item.amount).replace(/,/g, '')) : qNum * rNum;
      return `
        <tr style="height:24px;vertical-align:middle;">
          <td style="border-right:1px solid #000;text-align:right;padding:2px 8px;font-weight:600;">${idx + 1}</td>
          <td style="border-right:1px solid #000;text-align:left;padding:2px 8px;font-weight:600;">${esc(item.particular)}</td>
          <td style="border-right:1px solid #000;text-align:right;padding:2px 10px;font-weight:600;">${esc(item.quantity)}</td>
          <td style="border-right:1px solid #000;text-align:right;padding:2px 8px;font-weight:600;">${formatCurrency(item.rate)}</td>
          <td style="text-align:right;padding:2px 8px;font-weight:600;">${formatCurrency(rowAmount)}</td>
        </tr>
      `;
    })
    .join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Wholesale Bill - ${esc(bill.billNo)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      background: #FFFFFF;
      color: #000000;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    @page { size: A4 portrait; margin: 8mm 6mm; }
  </style>
</head>
<body>
  <div style="width:100%;max-width:794px;margin:0 auto;padding:4px;background:#fff;">
    <div style="border:1px solid #000;background:#fff;">
      <div style="border-bottom:1px solid #000;text-align:center;padding:10px 14px 8px 14px;line-height:1.4;">
        <div style="font-size:19px;font-weight:800;letter-spacing:0.03em;text-transform:uppercase;">
          ${esc(wholesaleSettings.companyName ? wholesaleSettings.companyName.toUpperCase() : 'WHOLESALE BILL')}
        </div>
        ${wholesaleSettings.tagline.trim() ? `<div style="font-size:12px;font-weight:700;margin-top:2px;">${esc(wholesaleSettings.tagline.trim())}</div>` : ''}
        ${addressLines.length > 0 ? `<div style="font-size:11.5px;font-weight:600;margin-top:3px;">&#128205; ${addressLines.map(esc).join('<br/>')}</div>` : ''}
        ${((isGstApplied && wholesaleSettings.gstin.trim()) || wholesaleSettings.phone.trim() || wholesaleSettings.email.trim()) ? `
          <div style="font-size:12px;font-weight:700;margin-top:4px;display:flex;justify-content:center;gap:16px;flex-wrap:wrap;">
            ${isGstApplied && wholesaleSettings.gstin.trim() ? `<span>GSTIN : ${esc(wholesaleSettings.gstin.trim().toUpperCase())}</span>` : ''}
            ${wholesaleSettings.phone.trim() ? `<span>Mobile : ${esc(wholesaleSettings.phone.trim())}</span>` : ''}
            ${wholesaleSettings.email.trim() ? `<span>${esc(wholesaleSettings.email.trim())}</span>` : ''}
          </div>
        ` : ''}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #000;padding:6px 10px;font-size:12px;line-height:1.45;">
        <table style="width:68%;border-collapse:collapse;font-size:12px;">
          <tbody>
            <tr>
              <td style="width:78px;font-weight:700;vertical-align:top;padding:1px 0;">Name</td>
              <td style="font-weight:700;text-transform:uppercase;padding:1px 0;">: ${esc(bill.customerName || 'CASH')}</td>
            </tr>
            <tr>
              <td style="font-weight:700;vertical-align:top;padding:1px 0;">Address</td>
              <td style="font-weight:600;text-transform:uppercase;padding:1px 0;">: ${esc(bill.customerAddress || bill.customerCity || '')}</td>
            </tr>
            ${isGstApplied && bill.customerGst && bill.customerGst.trim() !== '' && bill.customerGst !== 'N/A' ? `
              <tr>
                <td style="font-weight:700;vertical-align:top;padding:1px 0;">GSTIN</td>
                <td style="font-weight:600;text-transform:uppercase;padding:1px 0;">: ${esc(bill.customerGst.trim())}</td>
              </tr>
            ` : ''}
            <tr>
              <td style="font-weight:700;vertical-align:top;padding:1px 0;">Contact</td>
              <td style="font-weight:600;padding:1px 0;">: ${esc(bill.customerPhone || '')}</td>
            </tr>
          </tbody>
        </table>
        <table style="width:30%;border-collapse:collapse;font-size:12px;">
          <tbody>
            <tr><td style="font-weight:700;padding:1px 0;white-space:nowrap;">Invoice No : <strong>${esc(bill.billNo || '1')}</strong></td></tr>
            <tr><td style="font-weight:700;padding:1px 0;white-space:nowrap;">Date : <span style="font-weight:600;">${esc(formattedDate)}</span></td></tr>
            ${bill.agent && bill.agent.trim() ? `<tr><td style="font-weight:700;padding:1px 0;">Agent : <span style="font-weight:600;">${esc(bill.agent.trim())}</span></td></tr>` : ''}
          </tbody>
        </table>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed;">
        <thead>
          <tr style="border-bottom:1px solid #000;height:26px;background:#fff;">
            <th style="width:7%;border-right:1px solid #000;text-align:center;font-weight:700;padding:3px 4px;">S.No</th>
            <th style="width:53%;border-right:1px solid #000;text-align:center;font-weight:700;padding:3px 8px;">Particulars</th>
            <th style="width:10%;border-right:1px solid #000;text-align:center;font-weight:700;padding:3px 4px;">Case</th>
            <th style="width:14%;border-right:1px solid #000;text-align:center;font-weight:700;padding:3px 6px;">Rate</th>
            <th style="width:16%;text-align:center;font-weight:700;padding:3px 6px;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr style="height:${spacerHeight}px;">
            <td style="border-right:1px solid #000;">&nbsp;</td>
            <td style="border-right:1px solid #000;">&nbsp;</td>
            <td style="border-right:1px solid #000;">&nbsp;</td>
            <td style="border-right:1px solid #000;">&nbsp;</td>
            <td>&nbsp;</td>
          </tr>
        </tbody>
      </table>

      <div style="display:flex;align-items:stretch;border-top:1px solid #000;border-bottom:1px solid #000;font-size:12px;">
        <div style="width:70%;border-right:1px solid #000;display:flex;align-items:center;justify-content:center;font-weight:800;padding:10px;">
          ${isGstApplied ? (wholesaleSettings.hsnCode.trim() ? `HSN CODE : ${esc(wholesaleSettings.hsnCode.trim())}` : 'HSN CODE : 3604') : ''}
        </div>
        <div style="width:30%;padding:5px 8px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <tbody>
              <tr>
                <td style="font-weight:600;padding:1.5px 0;">Sub Total :</td>
                <td style="font-weight:600;text-align:right;padding:1.5px 0;">${formatCurrency(subtotal)}</td>
              </tr>
              ${discountAmount > 0 ? `
                <tr>
                  <td style="font-weight:600;padding:1.5px 0;">${isFlatDiscount ? 'Discount :' : `Discount (${esc(discountPercent)}%) :`}</td>
                  <td style="font-weight:600;text-align:right;padding:1.5px 0;">-${formatCurrency(discountAmount)}</td>
                </tr>
              ` : ''}
              ${packingAmount > 0 ? `
                <tr>
                  <td style="font-weight:600;padding:1.5px 0;">Packing${Number(packingPercent) > 0 ? ` (${esc(packingPercent)}%)` : ''} :</td>
                  <td style="font-weight:600;text-align:right;padding:1.5px 0;">${formatCurrency(packingAmount)}</td>
                </tr>
              ` : ''}
              ${isGstApplied ? (isIgst ? (
                igstAmt > 0 ? `
                  <tr>
                    <td style="font-weight:600;padding:1.5px 0;">IGST ${esc(igstPct)} %</td>
                    <td style="font-weight:600;text-align:right;padding:1.5px 0;">${formatCurrency(igstAmt)}</td>
                  </tr>
                ` : ''
              ) : (
                (cgstAmt > 0 || sgstAmt > 0) ? `
                  <tr>
                    <td style="font-weight:600;padding:1.5px 0;">CGST ${esc(cgstPct)} %</td>
                    <td style="font-weight:600;text-align:right;padding:1.5px 0;">${formatCurrency(cgstAmt)}</td>
                  </tr>
                  <tr>
                    <td style="font-weight:600;padding:1.5px 0;">SGST ${esc(sgstPct)} %</td>
                    <td style="font-weight:600;text-align:right;padding:1.5px 0;">${formatCurrency(sgstAmt)}</td>
                  </tr>
                ` : ''
              )) : ''}
              <tr>
                <td style="font-weight:600;padding:1.5px 0;">Round off :</td>
                <td style="font-weight:600;text-align:right;padding:1.5px 0;">${formatCurrency(roundOff)}</td>
              </tr>
              <tr>
                <td style="font-weight:800;font-size:13px;padding-top:6px;">Grant total :</td>
                <td style="font-weight:800;font-size:13px;text-align:right;padding-top:6px;">${formatCurrency(grandTotalNum)}</td>
              </tr>
              ${paidAmountNum > 0 ? `
                <tr>
                  <td style="font-weight:700;padding-top:3px;color:#166534;">Paid :</td>
                  <td style="font-weight:700;text-align:right;padding-top:3px;color:#166534;">${formatCurrency(paidAmountNum)}</td>
                </tr>
                <tr>
                  <td style="font-weight:700;padding:1.5px 0;color:#991B1B;">Balance :</td>
                  <td style="font-weight:700;text-align:right;padding:1.5px 0;color:#991B1B;">${formatCurrency(balanceDueNum)}</td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
      </div>

      <div style="border-bottom:1px solid #000;padding:5px 10px;font-size:12px;font-weight:700;">
        ${esc(amountInWords)}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:flex-end;padding:6px 10px 8px 10px;font-size:11.5px;line-height:1.45;">
        <div>
          <div><strong>Transport:</strong> ${esc(transportText)}</div>
          <div><strong>Despatch from:</strong> ${esc(despatchFromText)}</div>
          <div><strong>Despatch to:</strong> ${esc(despatchToText)}</div>
        </div>
        <div style="text-align:center;min-width:160px;padding-top:28px;">
          <div style="font-weight:700;font-size:12px;">Authorized Signature</div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>
  `;
};

export const printBillDirectly = (bill: BillPrintData) => {
  const isWholesaleBill = Boolean(
    bill.isWholesale || (bill.invoiceTitle && bill.invoiceTitle.toUpperCase().includes('WHOLESALE'))
  );
  const htmlContent = isWholesaleBill ? generateWholesaleBillHtml(bill) : generateBillHtml(bill);
  triggerBrowserPrint(htmlContent);
};

export const generateGstBillHtml = (bill: GstBillPrintData, copiesCount: number = 1): string => {
  const storeSettings = getStoredSettings();
  const salesInvSettings = getModulePrintSettings('salesInvoice');
  const companyNameLine1 =
    (salesInvSettings.companyName.trim()
      ? salesInvSettings.companyName.trim()
      : storeSettings.companyName && typeof storeSettings.companyName === 'string' && storeSettings.companyName.trim() !== '' && storeSettings.companyName !== 'General' && storeSettings.companyName !== 'false'
      ? storeSettings.companyName.trim()
      : bill.companyName && typeof bill.companyName === 'string' && bill.companyName.trim() !== '' && bill.companyName !== 'General' && bill.companyName !== 'Thulasi Crackers' && bill.companyName !== 'false'
        ? bill.companyName.trim()
        : 'THULASI CRACKERS').toUpperCase();

  const companySubtitle = (salesInvSettings.tagline.trim() || storeSettings.tagline || '').trim();
  const rawAddr = (salesInvSettings.address.trim() || storeSettings.address || bill.companyAddress || '').trim();
  const addrParts = rawAddr ? rawAddr.split('\n').map((s) => s.trim()).filter(Boolean) : [];
  const companyAddressLine1 = addrParts[0] || '';
  const companyAddressLine2 = addrParts.slice(1).join(', ') || '';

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

  const customerDisplayName = (bill.customerName || '').trim();
  const customerAddressDisplay = (bill.customerAddress || bill.customerCity || '').trim();
  const customerPhoneDisplay = (bill.customerPhone || '').trim();
  const customerGstDisplay = (bill.customerGst && bill.customerGst !== 'N/A' && bill.customerGst !== '-')
    ? bill.customerGst.trim()
    : '';
  const customerAadharDisplay = (bill.customerAadhar && bill.customerAadhar !== 'N/A' && bill.customerAadhar !== '-')
    ? bill.customerAadhar.trim()
    : '';

  const despatchFromDisplay = (bill.despatchFrom || bill.dispatchFrom || salesInvSettings.despatchFrom.trim() || storeSettings.city || '').trim().toUpperCase();
  const despatchToDisplay = (bill.despatchTo || bill.dispatchTo || customerAddressDisplay || '').trim().toUpperCase();
  const lorryTransportDisplay = (bill.lorryTransport || (bill.transport && bill.transport !== '-' && bill.transport !== '0') ? (bill.lorryTransport || bill.transport) : '') || '';

  const copyLabels = ['ORIGINAL', 'DUPLICATE', 'TRIPLICATE', 'EXTRA COPY'];

  const formatCur = (val: string | number | undefined | null) => {
    if (val === undefined || val === null || val === '') return '0.00';
    const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '')) || 0;
    return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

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

  // Packing & Forwarding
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

  const spacerMinHeight = Math.max(60, (18 - products.length) * 24);

  const productRowsHtml = products.length === 0
    ? `
      <tr style="height: 24px; vertical-align: middle;">
        <td colspan="5" style="text-align: center; padding: 4px 8px; color: #64748B;">No items</td>
      </tr>
    `
    : products.map((item, idx) => {
      const qNum = parseFloat(String(item.quantity || 0)) || 0;
      const rNum = parseFloat(String(item.rate || 0)) || 0;
      const rowAmount = item.amount ? parseFloat(String(item.amount).replace(/,/g, '')) : qNum * rNum;
      const { name: prodName, extra: prodExtra } = splitProductParticular(item.particular);

      return `
        <tr style="height: 24px; vertical-align: middle;">
          <td style="border-right: 1px solid #000000; text-align: right; padding: 2px 8px; font-weight: 600;">
            ${idx + 1}
          </td>
          <td style="border-right: 1px solid #000000; text-align: left; padding: 2px 8px; font-weight: 600;">
            ${prodExtra ? `${prodName} ${prodExtra}` : prodName}
          </td>
          <td style="border-right: 1px solid #000000; text-align: right; padding: 2px 10px; font-weight: 600;">
            ${item.quantity}
          </td>
          <td style="border-right: 1px solid #000000; text-align: right; padding: 2px 8px; font-weight: 600;">
            ${formatCur(item.rate)}
          </td>
          <td style="text-align: right; padding: 2px 8px; font-weight: 600;">
            ${formatCur(rowAmount)}
          </td>
        </tr>
      `;
    }).join('');

  const renderSingleInvoice = (copyName: string) => `
    <div class="gst-page-wrapper" style="border: 1px solid #000000; box-sizing: border-box; background-color: #FFFFFF; width: 100%; margin-bottom: 24px; font-size: 12px;">
      <!-- Top Centered Company Header -->
      <div style="position: relative; border-bottom: 1px solid #000000; text-align: center; padding: 8px 12px; line-height: 1.35;">
        ${copiesCount > 1 ? `<div style="position: absolute; top: 6px; right: 10px; font-size: 10.5px; font-weight: 700;">${copyName}</div>` : ''}
        <div style="font-size: 19px; font-weight: 800; letter-spacing: 0.03em; text-transform: uppercase; color: #000000;">
          ${companyNameLine1}
        </div>
        ${companySubtitle ? `<div style="font-size: 12px; font-weight: 700; margin-top: 2px;">${companySubtitle}</div>` : ''}
        ${(companyAddressLine1 || companyAddressLine2) ? `
          <div style="font-size: 11.5px; font-weight: 600; margin-top: 3px;">
            <span style="margin-right: 4px;">📍</span>${companyAddressLine1}${companyAddressLine1 && companyAddressLine2 ? '<br />' : ''}${companyAddressLine2}
          </div>
        ` : ''}
        ${(gstinNo || companyPhones || companyEmail) ? `
          <div style="font-size: 12px; font-weight: 700; margin-top: 4px; display: flex; justify-content: center; gap: 16px; flex-wrap: wrap;">
            ${gstinNo ? `<span>GSTIN : ${gstinNo.toUpperCase()}</span>` : ''}
            ${companyPhones ? `<span>Mobile : ${companyPhones}</span>` : ''}
            ${companyEmail ? `<span>${companyEmail}</span>` : ''}
          </div>
        ` : ''}
      </div>

      <!-- Customer & Invoice Info Row -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #000000; padding: 6px 10px; font-size: 12px; line-height: 1.45;">
        <!-- Left: Name, Address, GSTIN / Aadhar, Contact -->
        <table style="width: 68%; border-collapse: collapse; font-size: 12px;">
          <tbody>
            <tr>
              <td style="width: 78px; font-weight: 700; vertical-align: top; padding: 1px 0;">Name</td>
              <td style="font-weight: 700; text-transform: uppercase; padding: 1px 0;">: ${customerDisplayName || 'CASH'}</td>
            </tr>
            <tr>
              <td style="font-weight: 700; vertical-align: top; padding: 1px 0;">Address</td>
              <td style="font-weight: 600; text-transform: uppercase; padding: 1px 0;">: ${customerAddressDisplay}</td>
            </tr>
            <tr>
              <td style="font-weight: 700; vertical-align: top; padding: 1px 0;">GSTIN</td>
              <td style="font-weight: 600; text-transform: uppercase; padding: 1px 0;">: ${taxIdentDisplay}</td>
            </tr>
            ${(customerGstDisplay && customerAadharDisplay) ? `
              <tr>
                <td style="font-weight: 700; vertical-align: top; padding: 1px 0;">Aadhar</td>
                <td style="font-weight: 600; padding: 1px 0;">: ${customerAadharDisplay}</td>
              </tr>
            ` : ''}
            <tr>
              <td style="font-weight: 700; vertical-align: top; padding: 1px 0;">Contact</td>
              <td style="font-weight: 600; padding: 1px 0;">: ${customerPhoneDisplay}</td>
            </tr>
          </tbody>
        </table>

        <!-- Right: Invoice No & Date -->
        <table style="width: 30%; border-collapse: collapse; font-size: 12px;">
          <tbody>
            <tr>
              <td style="font-weight: 700; text-align: left; padding: 1px 0; white-space: nowrap;">
                Invoice No : <span style="font-weight: 800;">${bill.billNo || '0001'}</span>
              </td>
            </tr>
            <tr>
              <td style="font-weight: 700; text-align: left; padding: 1px 0; white-space: nowrap;">
                Date : <span style="font-weight: 600;">${bill.date}</span>
              </td>
            </tr>
            ${bill.agent && bill.agent.trim() !== '' ? `
              <tr>
                <td style="font-weight: 700; text-align: left; padding: 1px 0;">
                  Agent : <span style="font-weight: 600;">${bill.agent.trim()}</span>
                </td>
              </tr>
            ` : ''}
          </tbody>
        </table>
      </div>

      <!-- Main Products Table (S.No | Particulars | Qty | Rate | Amount) -->
      <table style="width: 100%; border-collapse: collapse; font-size: 12px; table-layout: fixed;">
        <thead>
          <tr style="border-bottom: 1px solid #000000; height: 26px; background-color: #FFFFFF;">
            <th style="width: 7%; border-right: 1px solid #000000; text-align: center; font-weight: 700; padding: 3px 4px;">S.No</th>
            <th style="width: 53%; border-right: 1px solid #000000; text-align: center; font-weight: 700; padding: 3px 8px;">Particulars</th>
            <th style="width: 10%; border-right: 1px solid #000000; text-align: center; font-weight: 700; padding: 3px 4px;">Qty</th>
            <th style="width: 14%; border-right: 1px solid #000000; text-align: center; font-weight: 700; padding: 3px 6px;">Rate</th>
            <th style="width: 16%; text-align: center; font-weight: 700; padding: 3px 6px;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${productRowsHtml}
          <tr style="height: ${spacerMinHeight}px;">
            <td style="border-right: 1px solid #000000;">&nbsp;</td>
            <td style="border-right: 1px solid #000000;">&nbsp;</td>
            <td style="border-right: 1px solid #000000;">&nbsp;</td>
            <td style="border-right: 1px solid #000000;">&nbsp;</td>
            <td>&nbsp;</td>
          </tr>
        </tbody>
      </table>

      <!-- Summary Footer Row: Left HSN CODE | Right Sub Total, Tax, Round off, Grant total -->
      <div style="display: flex; align-items: stretch; border-top: 1px solid #000000; border-bottom: 1px solid #000000; font-size: 12px;">
        <div style="width: 70%; border-right: 1px solid #000000; display: flex; align-items: center; justify-content: center; font-weight: 800; padding: 10px;">
          ${isGstApplied ? `HSN CODE : ${hsnDisplayHeader}` : ''}
        </div>
        <div style="width: 30%; padding: 5px 8px;">
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <tbody>
              <tr>
                <td style="font-weight: 600; padding: 1.5px 0;">Sub Total :</td>
                <td style="font-weight: 600; text-align: right; padding: 1.5px 0;">${formatCur(subtotal)}</td>
              </tr>
              ${discountAmount > 0 ? `
                <tr>
                  <td style="font-weight: 600; padding: 1.5px 0;">Discount (${discountPercent}%) :</td>
                  <td style="font-weight: 600; text-align: right; padding: 1.5px 0;">-${formatCur(discountAmount)}</td>
                </tr>
              ` : ''}
              ${packingAmount > 0 ? `
                <tr>
                  <td style="font-weight: 600; padding: 1.5px 0;">Packing (${packingPercent}%) :</td>
                  <td style="font-weight: 600; text-align: right; padding: 1.5px 0;">${formatCur(packingAmount)}</td>
                </tr>
              ` : ''}
              ${isGstApplied ? (isIgst ? `
                <tr>
                  <td style="font-weight: 600; padding: 1.5px 0;">IGST ${igstPct} %</td>
                  <td style="font-weight: 600; text-align: right; padding: 1.5px 0;">${formatCur(igstAmt)}</td>
                </tr>
              ` : `
                <tr>
                  <td style="font-weight: 600; padding: 1.5px 0;">CGST ${cgstPct} %</td>
                  <td style="font-weight: 600; text-align: right; padding: 1.5px 0;">${formatCur(cgstAmt)}</td>
                </tr>
                <tr>
                  <td style="font-weight: 600; padding: 1.5px 0;">SGST ${sgstPct} %</td>
                  <td style="font-weight: 600; text-align: right; padding: 1.5px 0;">${formatCur(sgstAmt)}</td>
                </tr>
              `) : ''}
              <tr>
                <td style="font-weight: 600; padding: 1.5px 0;">Round off</td>
                <td style="font-weight: 600; text-align: right; padding: 1.5px 0;">${formatCur(roundOffVal)}</td>
              </tr>
              <tr>
                <td style="font-weight: 800; font-size: 13px; padding-top: 6px;">Grant total :</td>
                <td style="font-weight: 800; font-size: 13px; text-align: right; padding-top: 6px;">${formatCur(grandTotalNum)}</td>
              </tr>
              ${paidAmountNum > 0 ? `
                <tr>
                  <td style="font-weight: 700; padding-top: 3px; color: #166534;">Paid :</td>
                  <td style="font-weight: 700; text-align: right; padding-top: 3px; color: #166534;">${formatCur(paidAmountNum)}</td>
                </tr>
                <tr>
                  <td style="font-weight: 700; padding: 1.5px 0; color: #991B1B;">Balance :</td>
                  <td style="font-weight: 700; text-align: right; padding: 1.5px 0; color: #991B1B;">${formatCur(balanceDueNum)}</td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Amount in Words -->
      <div style="border-bottom: 1px solid #000000; padding: 5px 10px; font-size: 12px; font-weight: 700;">
        ${wordsWithOnly}
      </div>

      <!-- Bottom Transport / Despatch & Signature Row -->
      <div style="display: flex; justify-content: space-between; align-items: flex-end; padding: 6px 10px 8px 10px; font-size: 11.5px; line-height: 1.45;">
        <div>
          <div><strong>Transport:</strong> ${lorryTransportDisplay}</div>
          <div><strong>Despatch from:</strong> ${despatchFromDisplay}</div>
          <div><strong>Despatch to:</strong> ${despatchToDisplay}</div>
        </div>
        <div style="text-align: center; min-width: 160px; padding-top: 28px;">
          <div style="font-weight: 700; font-size: 12px;">Authorized Signature</div>
        </div>
      </div>
    </div>
  `;

  const copiesToPrint = Math.max(1, Math.min(copiesCount, 4));
  let allPagesHtml = '';
  for (let i = 0; i < copiesToPrint; i++) {
    allPagesHtml += renderSingleInvoice(copyLabels[i] || `COPY ${i + 1}`);
  }

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice #${bill.billNo || ''}</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      font-weight: 700;
      background-color: #FFFFFF;
      color: #000000;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    @page {
      size: A4 portrait;
      margin: 8mm 6mm;
    }
    .gst-bill-container {
      width: 100%;
      max-width: 794px;
      margin: 0 auto;
      background-color: #FFFFFF;
    }
    .gst-page-wrapper {
      page-break-after: always !important;
      break-after: page !important;
      box-shadow: none !important;
    }
    .gst-page-wrapper:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
  </style>
</head>
<body>
  <div class="gst-bill-container">
    ${allPagesHtml}
  </div>
</body>
</html>
  `;
};

export const printGstBillDirectly = (bill: GstBillPrintData, copiesCount: number = 1) => {
  const htmlContent = generateGstBillHtml(bill, copiesCount);
  triggerBrowserPrint(htmlContent);
};

/**
 * =======================================================================
 * MASTER / BULK LIST PRINT GENERATORS (Standard A4 Format)
 * =======================================================================
 */

export const generateCustomerListPrintHtml = (
  customers: any[],
  reportTitle = 'CUSTOMERS MASTER LEDGER & BALANCES REPORT',
  dateRangeText?: string
): string => {
  const storeSettings = getStoredSettings();
  const compName = (storeSettings.companyName || 'THULASI CRACKERS').toUpperCase();
  const compSub = storeSettings.tagline || `Wholesale & Retail Trading • ${storeSettings.city || 'Sivakasi'}`;
  const phoneVal = storeSettings.phone || '';

  const currentDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).replace(/\//g, '-');
  const currentTime = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  let totalDebit = 0;
  let totalCredit = 0;
  let totalPendingDue = 0;
  let totalAdvanceHeld = 0;

  customers.forEach((c) => {
    const deb = c.totalDebit || 0;
    const cred = c.totalCredit || 0;
    const due = c.pendingDue || 0;
    const net = c.netBalance || 0;

    totalDebit += deb;
    totalCredit += cred;
    totalPendingDue += due;
    if (net > 0) totalAdvanceHeld += net;
  });

  const rowsHtml = customers.map((c, idx) => {
    const idDisplay = c.idCode || `#${(idx + 1).toString().padStart(4, '0')}`;
    const deb = (c.totalDebit || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
    const cred = (c.totalCredit || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

    let balanceHtml = '';
    if ((c.pendingDue || 0) > 0) {
      balanceHtml = `<span style="color:#DC2626; font-weight:800;">₹ ${(c.pendingDue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} (Due)</span>`;
    } else if ((c.netBalance || 0) > 0) {
      balanceHtml = `<span style="color:#0284C7; font-weight:800;">+₹ ${(c.netBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} (Adv)</span>`;
    } else {
      balanceHtml = `<span style="color:#16A34A; font-weight:700;">₹ 0.00 (Settled)</span>`;
    }

    return `
      <tr class="list-row">
        <td class="text-center" style="width: 35px;">${idx + 1}</td>
        <td class="text-center" style="width: 60px; font-weight:700; color:#475569;">${idDisplay}</td>
        <td style="font-weight:800; color:#0F172A;">
          ${c.name}
          ${c.gst && c.gst !== 'N/A' ? `<div style="font-size:10.5px; color:#64748B; font-weight:700;">GSTIN: ${c.gst}</div>` : ''}
        </td>
        <td style="font-size:12px; font-weight:700; color:#334155; width:95px;">${c.mobile || '-'}</td>
        <td style="font-size:11.5px; font-weight:700; color:#475569; max-width:180px;">${c.address || '-'}</td>
        <td class="text-right" style="font-weight:700; color:#1E293B; width:105px;">₹ ${deb}</td>
        <td class="text-right" style="font-weight:700; color:#16A34A; width:105px;">₹ ${cred}</td>
        <td class="text-right" style="width:130px;">${balanceHtml}</td>
      </tr>
    `;
  }).join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${reportTitle} - ${compName} - ${currentDate}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm 8mm;
    }
    *, *:before, *:after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      background: #ffffff;
      color: #000000;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-weight: 700;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .report-container {
      width: 100%;
      padding: 6px;
    }
    .company-banner {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #000000;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .comp-name {
      font-size: 25px;
      font-weight: 900;
      letter-spacing: -0.01em;
      color: #0B4DB7;
    }
    .comp-sub {
      font-size: 11.5px;
      font-weight: 700;
      color: #475569;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .report-heading {
      font-size: 15.5px;
      font-weight: 800;
      color: #0F172A;
      margin-top: 3px;
    }
    .date-badge {
      display: inline-block;
      background-color: #EFF6FF;
      color: #0B4DB7;
      border: 1px solid #BFDBFE;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 700;
      margin-top: 4px;
    }
    .meta-box {
      text-align: right;
      font-size: 12px;
      font-weight: 700;
      color: #334155;
      line-height: 1.35;
    }
    .meta-bold {
      font-weight: 800;
      color: #000000;
    }
    .kpi-summary-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 6px;
      margin-bottom: 10px;
    }
    .kpi-card {
      border: 1px solid #CBD5E1;
      border-radius: 5px;
      padding: 6px 8px;
      background-color: #F8FAFC;
    }
    .kpi-title {
      font-size: 10.5px;
      font-weight: 700;
      color: #64748B;
      text-transform: uppercase;
    }
    .kpi-val {
      font-size: 14.5px;
      font-weight: 900;
      color: #0F172A;
      margin-top: 2px;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      font-weight: 700;
      border: 1px solid #000000;
    }
    thead {
      display: table-header-group;
    }
    tfoot {
      display: table-footer-group;
    }
    tr {
      page-break-inside: avoid;
    }
    .data-table th {
      background-color: #F1F5F9;
      color: #0F172A;
      font-weight: 800;
      font-size: 11.5px;
      padding: 6px 5px;
      border: 1px solid #94A3B8;
      text-align: left;
      letter-spacing: 0.02em;
    }
    .data-table td {
      padding: 5px 5px;
      border: 1px solid #CBD5E1;
      vertical-align: middle;
      font-weight: 700;
    }
    .text-center {
      text-align: center !important;
    }
    .text-right {
      text-align: right !important;
    }
    .totals-row td {
      background-color: #F8FAFC;
      border-top: 2px solid #000000 !important;
      border-bottom: 2px solid #000000 !important;
      font-size: 12.5px;
      font-weight: 900;
    }
    .signature-section {
      display: flex;
      justify-content: space-between;
      margin-top: 22px;
      padding: 0 15px;
      page-break-inside: avoid;
    }
    .sig-box {
      text-align: center;
      width: 160px;
    }
    .sig-line {
      border-top: 1px solid #000000;
      margin-bottom: 4px;
    }
    .sig-label {
      font-size: 11.5px;
      font-weight: 700;
      color: #334155;
    }
  </style>
</head>
<body>
  <div class="report-container">
    <!-- Header Banner -->
    <div class="company-banner">
      <div>
        <div class="comp-name">${compName}</div>
        <div class="comp-sub">${compSub}</div>
        <div class="report-heading">${reportTitle}</div>
        ${dateRangeText ? `<div class="date-badge">${dateRangeText}</div>` : ''}
      </div>
      <div class="meta-box">
        <div>Generated: <span class="meta-bold">${currentDate} ${currentTime}</span></div>
        <div>Total Records: <span class="meta-bold">${customers.length} Customers</span></div>
        <div>Phone: ${phoneVal}</div>
      </div>
    </div>

    <!-- Summary Metrics -->
    <div class="kpi-summary-grid">
      <div class="kpi-card">
        <div class="kpi-title">Total Customers</div>
        <div class="kpi-val">${customers.length}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-title">Total Debit (Purchases)</div>
        <div class="kpi-val">₹ ${totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-title">Total Credit (Paid)</div>
        <div class="kpi-val" style="color:#16A34A;">₹ ${totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
      </div>
      <div class="kpi-card" style="background-color:#FEF2F2; border-color:#FECACA;">
        <div class="kpi-title" style="color:#991B1B;">Total Pending Due</div>
        <div class="kpi-val" style="color:#DC2626;">₹ ${totalPendingDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
      </div>
      <div class="kpi-card" style="background-color:#F0F9FF; border-color:#BAE6FD;">
        <div class="kpi-title" style="color:#0369A1;">Total Advance Balances</div>
        <div class="kpi-val" style="color:#0284C7;">₹ ${totalAdvanceHeld.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
      </div>
    </div>

    <!-- Master Customer Table -->
    <table class="data-table">
      <thead>
        <tr>
          <th class="text-center" style="width: 35px;">#</th>
          <th class="text-center" style="width: 60px;">ID</th>
          <th>Customer Name</th>
          <th style="width: 95px;">Mobile</th>
          <th>Address</th>
          <th class="text-right" style="width: 105px;">Debit (Dr)</th>
          <th class="text-right" style="width: 105px;">Credit (Cr)</th>
          <th class="text-right" style="width: 130px;">Net Balance / Status</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml || '<tr><td colspan="8" class="text-center" style="padding: 20px;">No customer records found for the selected range.</td></tr>'}
      </tbody>
      <tfoot>
        <tr class="totals-row">
          <td colspan="5" class="text-right" style="padding-right: 10px;">GRAND TOTALS (${customers.length} Customers):</td>
          <td class="text-right">₹ ${totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="text-right" style="color:#16A34A;">₹ ${totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="text-right">
            ${totalPendingDue > 0
      ? `<span style="color:#DC2626;">Due: ₹ ${totalPendingDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>`
      : `<span style="color:#16A34A;">Settled</span>`
    }
          </td>
        </tr>
      </tfoot>
    </table>

    <!-- Signature Section -->
    <div class="signature-section">
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-label">Prepared By</div>
      </div>
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-label">Checked & Verified By</div>
      </div>
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-label">Authorized Signatory</div>
      </div>
    </div>
  </div>
</body>
</html>
  `;
};

export const printCustomerListDirectly = (customers: any[], reportTitle?: string, dateRangeText?: string) => {
  const htmlContent = generateCustomerListPrintHtml(customers, reportTitle, dateRangeText);
  triggerBrowserPrint(htmlContent);
};

/**
 * Print Customer Account Statement / Ledger History (A4 Standard)
 */
export const generateLedgerStatementHtml = (
  customerName: string,
  ledgerEntries: any[],
  dateRangeText?: string
): string => {
  const storeSettings = getStoredSettings();
  const compName = (storeSettings.companyName || 'THULASI CRACKERS').toUpperCase();
  const compSub = storeSettings.tagline || `Wholesale & Retail Trading • ${storeSettings.city || 'Sivakasi'}`;

  const currentDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
  let totalDeb = 0;
  let totalCred = 0;

  const rowsHtml = ledgerEntries.map((entry, idx) => {
    const deb = parseFloat(String(entry.debit || '0').replace(/,/g, '')) || 0;
    const cred = parseFloat(String(entry.credit || '0').replace(/,/g, '')) || 0;
    totalDeb += deb;
    totalCred += cred;

    return `
      <tr>
        <td class="text-center">${idx + 1}</td>
        <td class="text-center">${entry.date || '-'}</td>
        <td style="font-weight:700;">${entry.billNo ? `Bill #${entry.billNo}` : entry.type || 'PAYMENT'}</td>
        <td>${entry.companyName || '-'}</td>
        <td class="text-right" style="color:#1E293B; font-weight:700;">${deb > 0 ? `₹ ${deb.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-'}</td>
        <td class="text-right" style="color:#16A34A; font-weight:700;">${cred > 0 ? `₹ ${cred.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-'}</td>
        <td class="text-right" style="font-weight:800;">₹ ${entry.balance || '0.00'}</td>
      </tr>
    `;
  }).join('');

  const netBalance = totalCred - totalDeb;

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Account Statement - ${customerName} - ${compName}</title>
  <style>
    @page { size: A4 portrait; margin: 8mm 10mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #000; font-weight: 700; margin:0; padding:10px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 12px; }
    .title { font-size: 25px; font-weight: 900; color: #0B4DB7; }
    .sub { font-size: 12px; color: #64748B; font-weight: 700; text-transform: uppercase; }
    .date-badge { display: inline-block; background: #EFF6FF; color: #0B4DB7; border: 1px solid #BFDBFE; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: 700; margin-top: 4px; }
    .table { width: 100%; border-collapse: collapse; font-size: 12.5px; font-weight: 700; border: 1px solid #000; margin-top: 8px; }
    .table th { background: #F1F5F9; border: 1px solid #94A3B8; padding: 6px; font-weight: 800; font-size: 12px; }
    .table td { border: 1px solid #CBD5E1; padding: 5px 6px; font-weight: 700; }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .totals td { background: #F8FAFC; border-top: 2px solid #000; font-weight: 800; font-size: 13px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">${compName}</div>
      <div class="sub">${compSub}</div>
      <h2 style="font-size:16px; margin-top:4px;">ACCOUNT STATEMENT: ${customerName}</h2>
      ${dateRangeText ? `<div class="date-badge">${dateRangeText}</div>` : ''}
    </div>
    <div style="text-align:right; font-size:12.5px; font-weight:700;">
      <div>Generated: <b>${currentDate}</b></div>
      <div>Total Entries: <b>${ledgerEntries.length}</b></div>
    </div>
  </div>

  <table class="table">
    <thead>
      <tr>
        <th class="text-center" style="width:35px;">#</th>
        <th class="text-center" style="width:85px;">Date</th>
        <th>Particulars / Bill No</th>
        <th>Company</th>
        <th class="text-right" style="width:110px;">Debit (Dr)</th>
        <th class="text-right" style="width:110px;">Credit (Cr)</th>
        <th class="text-right" style="width:120px;">Balance (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="7" class="text-center" style="padding:18px;">No transaction entries found for the selected period.</td></tr>'}
    </tbody>
    <tfoot>
      <tr class="totals">
        <td colspan="4" class="text-right">TOTALS:</td>
        <td class="text-right">₹ ${totalDeb.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td class="text-right" style="color:#16A34A;">₹ ${totalCred.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td class="text-right" style="color:${netBalance < 0 ? '#DC2626' : '#16A34A'};">
          ₹ ${Math.abs(netBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })} ${netBalance < 0 ? 'Dr' : 'Cr'}
        </td>
      </tr>
    </tfoot>
  </table>
</body>
</html>
  `;
};

export const printLedgerStatementDirectly = (customerName: string, ledgerEntries: any[], dateRangeText?: string) => {
  const htmlContent = generateLedgerStatementHtml(customerName, ledgerEntries, dateRangeText);
  triggerBrowserPrint(htmlContent);
};

/**
 * Print Particulars Bills Master List (A4 Standard)
 */
export const generateParticularsListPrintHtml = (
  particulars: any[],
  dateRangeText?: string,
  reportTitle = 'PARTICULARS BILLS MASTER REPORT'
): string => {
  const storeSettings = getStoredSettings();
  const compName = (storeSettings.companyName || 'THULASI CRACKERS').toUpperCase();
  const compSub = storeSettings.tagline || `Wholesale & Retail Trading • ${storeSettings.city || 'Sivakasi'}`;

  const currentDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
  let totalSum = 0;

  const rowsHtml = particulars.map((p, idx) => {
    const amt = parseFloat(String(p.total || p.amount || '0').replace(/,/g, '')) || 0;
    totalSum += amt;
    const countItems = (p.products || []).length;
    const billCompName = (p.companyName && p.companyName.trim() !== '' && p.companyName !== 'General')
      ? p.companyName
      : storeSettings.companyName || '-';

    return `
      <tr>
        <td class="text-center" style="width:35px;">${idx + 1}</td>
        <td class="text-center" style="font-weight:800; color:#0B4DB7; width:75px;">#${p.billNo || '-'}</td>
        <td class="text-center" style="width:85px;">${p.date || '-'}</td>
        <td style="font-weight:700;">${p.customerName || '-'}</td>
        <td>${billCompName}</td>
        <td class="text-center" style="width:60px;">${p.caseCount || '-'}</td>
        <td class="text-center" style="width:75px;">${countItems} items</td>
        <td class="text-right" style="font-weight:800; width:120px;">₹ ${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      </tr>
    `;
  }).join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${reportTitle} - ${compName} - ${currentDate}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm 8mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #000; font-weight: 700; margin:0 auto; max-width:794px; padding:8px; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 10px; }
    .title { font-size: 21px; font-weight: 900; color: #0B4DB7; }
    .date-badge { display: inline-block; background: #EFF6FF; color: #0B4DB7; border: 1px solid #BFDBFE; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; margin-top: 4px; }
    .table { width: 100%; border-collapse: collapse; font-size: 11px; font-weight: 700; border: 1px solid #000; margin-top: 8px; }
    .table th { background: #F1F5F9; border: 1px solid #94A3B8; padding: 5px; font-weight: 800; }
    .table td { border: 1px solid #CBD5E1; padding: 4px 5px; font-weight: 700; word-break: break-word; }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .totals td { background: #F8FAFC; border-top: 2px solid #000; font-weight: 900; font-size: 11.5px; }
    @media print { body { max-width: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">${compName}</div>
      <div style="font-size:12px; font-weight:700; color:#475569; text-transform:uppercase;">${compSub}</div>
      <h2 style="font-size:16px; margin-top:4px;">${reportTitle}</h2>
      ${dateRangeText ? `<div class="date-badge">${dateRangeText}</div>` : ''}
    </div>
    <div style="text-align:right; font-size:12.5px; font-weight:700;">
      <div>Generated: <b>${currentDate}</b></div>
      <div>Total Bills: <b>${particulars.length}</b></div>
    </div>
  </div>

  <table class="table">
    <thead>
      <tr>
        <th class="text-center" style="width:35px;">#</th>
        <th class="text-center" style="width:75px;">Bill No</th>
        <th class="text-center" style="width:85px;">Date</th>
        <th>Customer Name</th>
        <th>Company</th>
        <th class="text-center" style="width:60px;">Cases</th>
        <th class="text-center" style="width:75px;">Products</th>
        <th class="text-right" style="width:120px;">Total Amount</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="8" class="text-center" style="padding:18px;">No bill records found for the selected period.</td></tr>'}
    </tbody>
    <tfoot>
      <tr class="totals">
        <td colspan="7" class="text-right">GRAND TOTAL (${particulars.length} Bills):</td>
        <td class="text-right">₹ ${totalSum.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>
  `;
};

export const printParticularsListDirectly = (
  particulars: any[],
  dateRangeText?: string,
  reportTitle?: string
) => {
  const htmlContent = generateParticularsListPrintHtml(particulars, dateRangeText, reportTitle);
  triggerBrowserPrint(htmlContent);
};

/**
 * Print Companies List (A4 Standard)
 */
export const generateCompaniesListPrintHtml = (companies: any[]): string => {
  const storeSettings = getStoredSettings();
  const compName = (storeSettings.companyName || 'THULASI CRACKERS').toUpperCase();
  const currentDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
  const rowsHtml = companies.map((c, idx) => `
    <tr>
      <td class="text-center" style="width:40px;">${idx + 1}</td>
      <td style="font-weight:700; color:#0F172A;">${c.name}</td>
      <td style="color:#334155;">${c.gstin || '-'}</td>
      <td style="color:#475569;">${c.address || '-'}</td>
    </tr>
  `).join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Companies List - ${compName} - ${currentDate}</title>
  <style>
    @page { size: A4 portrait; margin: 8mm 10mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-weight: 700; margin:0; padding:10px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 12px; }
    .table { width: 100%; border-collapse: collapse; font-size: 12.5px; font-weight: 700; border: 1px solid #000; }
    .table th { background: #F1F5F9; border: 1px solid #94A3B8; padding: 7px; font-weight: 800; }
    .table td { border: 1px solid #CBD5E1; padding: 6px; font-weight: 700; }
    .text-center { text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="font-size:25px; font-weight:900; color:#0B4DB7;">${compName}</div>
      <h2 style="font-size:16px;">COMPANIES DIRECTORY</h2>
    </div>
    <div style="text-align:right; font-size:12.5px; font-weight:700;">
      <div>Date: <b>${currentDate}</b></div>
      <div>Total Companies: <b>${companies.length}</b></div>
    </div>
  </div>
  <table class="table">
    <thead>
      <tr>
        <th class="text-center">#</th>
        <th>Company Name</th>
        <th>GSTIN</th>
        <th>Address</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="4" class="text-center">No companies found.</td></tr>'}
    </tbody>
  </table>
</body>
</html>
  `;
};

export const printCompaniesListDirectly = (companies: any[]) => {
  const htmlContent = generateCompaniesListPrintHtml(companies);
  triggerBrowserPrint(htmlContent);
};

/**
 * Print Products List (A4 Standard)
 */
export const generateProductsListPrintHtml = (products: any[], categoryTitle?: string, typeTitle?: string): string => {
  const storeSettings = getStoredSettings();
  const compName = (storeSettings.companyName || 'THULASI CRACKERS').toUpperCase();
  const currentDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
  const catTitle = categoryTitle && categoryTitle !== 'ALL' ? ` - ${categoryTitle}` : '';
  const modeTitle = typeTitle && typeTitle !== 'ALL' ? ` [${typeTitle.toUpperCase()}]` : '';

  const rowsHtml = products.map((p, idx) => `
    <tr>
      <td class="text-center" style="width:35px;">${typeTitle === 'ALL' ? idx + 1 : (p.slNo || idx + 1)}</td>
      <td style="font-weight:700; color:#0F172A;">${p.name}</td>
      <td style="color:#1E40AF; font-weight:700;">${p.category || 'General'}</td>
      <td class="text-center" style="color:#475569; font-weight:700;">${p.unit || 'Box'}</td>
      <td class="text-center" style="font-weight:700; font-size:11.5px; color:#4338CA;">${p.productType || 'Retail'}</td>
      <td style="text-align:right; font-weight:700; color:#64748B;">${p.mrp ? '₹' + Number(p.mrp).toFixed(2) : '-'}</td>
      <td style="text-align:right; font-weight:700; color:#0F172A;">₹${(parseFloat(p.rate) || 0).toFixed(2)}</td>
    </tr>
  `).join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Products Catalog${modeTitle} - ${compName} - ${currentDate}</title>
  <style>
    @page { size: A4 portrait; margin: 8mm 10mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-weight:700; margin:0; padding:10px; color:#0F172A; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 12px; }
    .table { width: 100%; border-collapse: collapse; font-size: 12px; font-weight:700; border: 1px solid #94A3B8; }
    .table th { background: #F1F5F9; border: 1px solid #94A3B8; padding: 6px; font-weight: 800; font-size:12px; }
    .table td { border: 1px solid #CBD5E1; padding: 5px 6px; font-weight:700; }
    .text-center { text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="font-size:23px; font-weight:900; color:#0B4DB7; letter-spacing:0.02em;">${compName}</div>
      <h2 style="font-size:15px; margin:3px 0 0 0; color:#1E293B;">PRODUCT MASTER CATALOG${modeTitle}${catTitle}</h2>
    </div>
    <div style="text-align:right; font-size:12px; font-weight:700; color:#334155;">
      <div>Date: <b>${currentDate}</b></div>
      <div>Total Products: <b>${products.length}</b></div>
    </div>
  </div>
  <table class="table">
    <thead>
      <tr>
        <th class="text-center" style="width:35px;">S.No</th>
        <th style="text-align:left;">Product Name</th>
        <th style="text-align:left; width:130px;">Category</th>
        <th class="text-center" style="width:60px;">Unit</th>
        <th class="text-center" style="width:75px;">Type</th>
        <th style="text-align:right; width:80px;">MRP</th>
        <th style="text-align:right; width:90px;">Rate</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="7" class="text-center" style="padding:15px; color:#64748B;">No products found.</td></tr>'}
    </tbody>
  </table>
</body>
</html>
  `;
};

export const printProductsListDirectly = (products: any[], categoryTitle?: string, typeTitle?: string) => {
  const htmlContent = generateProductsListPrintHtml(products, categoryTitle, typeTitle);
  triggerBrowserPrint(htmlContent);
};

/**
 * Reusable hidden-iframe print helper with image loading support
 */
let lastTriggerBrowserPrintMs = 0;

export const triggerBrowserPrint = (htmlContent: string) => {
  const now = Date.now();
  if (now - lastTriggerBrowserPrintMs < 400) return;
  lastTriggerBrowserPrintMs = now;

  // Clean up any existing iframe to avoid stale listeners or stacked frames
  const existingIframe = document.getElementById('Thulasi-print-iframe');
  if (existingIframe) {
    existingIframe.remove();
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'Thulasi-print-iframe';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (doc) {
    doc.open();
    doc.write(htmlContent);
    doc.close();

    let hasPrinted = false;
    let safetyTimeout: ReturnType<typeof setTimeout> | null = null;

    const doPrint = () => {
      if (hasPrinted) return;
      hasPrinted = true;

      if (safetyTimeout) {
        clearTimeout(safetyTimeout);
        safetyTimeout = null;
      }

      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch (err) {
          console.warn('Print error:', err);
        }
      }, 150);
    };

    // Wait for all images in the print document to load
    const images = Array.from(doc.images);
    if (images.length === 0) {
      doPrint();
    } else {
      let loaded = 0;
      const total = images.length;
      const checkAllLoaded = () => {
        loaded++;
        if (loaded >= total) {
          doPrint();
        }
      };

      images.forEach((img) => {
        if (img.complete) {
          checkAllLoaded();
        } else {
          img.onload = checkAllLoaded;
          img.onerror = checkAllLoaded;
        }
      });

      // Safety timeout in case any image takes too long or fails
      safetyTimeout = setTimeout(doPrint, 1200);
    }
  }
};
