import { useState, useEffect, useMemo, type FC } from 'react';
import {
  Box,
  Typography,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
  Chip,
  TextField,
  InputAdornment,
} from '@mui/material';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import {
  ParticularsApi,
  InventoryApi,
  TransactionsApi,
  WholesaleLedgerApi,
  type PurchaseEntryRecord,
  type TransactionRecord,
  type WholesaleCustomerPaymentRecord,
} from '../services/api';
import { YEAR_CHANGE_EVENT } from '../utils/yearContext';
import { getStoredSettings } from './SettingsPage';
import { triggerBrowserPrint } from '../utils/printUtils';

type DayBookRangePreset = 'TODAY' | 'YESTERDAY' | 'WEEK' | 'MONTH' | 'ALL' | 'CUSTOM';
type VoucherFilterType =
  | 'ALL'
  | 'SALES_INVOICE'
  | 'WHOLESALE'
  | 'PURCHASE'
  | 'CASH_RECEIPT'
  | 'CASH_PAYMENT'
  | 'JOURNAL';

interface DayBookEntry {
  id: string;
  dateObj: Date | null;
  dateStr: string;
  sortTs: number;
  voucherNo: string;
  particulars: string;
  voucherType: Exclude<VoucherFilterType, 'ALL'>;
  voucherLabel: string;
  modeOrDetails: string;
  debitAmount: number;
  creditAmount: number;
  journalAmount: number;
  paidAmount?: number;
  balanceAmount?: number;
}

const parseLocalDate = (raw?: string, fallback?: string): Date | null => {
  const tryParse = (val?: string): Date | null => {
    if (!val || typeof val !== 'string') return null;
    const clean = val.trim();
    if (!clean) return null;

    const dmy = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmy) {
      const dt = new Date(parseInt(dmy[3], 10), parseInt(dmy[2], 10) - 1, parseInt(dmy[1], 10));
      return isNaN(dt.getTime()) ? null : dt;
    }

    const ymd = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (ymd) {
      const dt = new Date(parseInt(ymd[1], 10), parseInt(ymd[2], 10) - 1, parseInt(ymd[3], 10));
      return isNaN(dt.getTime()) ? null : dt;
    }

    const parsed = new Date(clean);
    if (!isNaN(parsed.getTime())) {
      return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
    }
    return null;
  };

  return tryParse(raw) || tryParse(fallback);
};

const toIsoYmd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatDisplayDate = (d: Date | null, raw?: string): string => {
  if (!d) return raw || '-';
  const day = String(d.getDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day}-${months[d.getMonth()]}-${d.getFullYear()}`;
};

const formatInr = (val: number): string =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const escapeHtml = (str: string): string =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const VOUCHER_BADGE_STYLES: Record<
  Exclude<VoucherFilterType, 'ALL'>,
  { bg: string; headerBg: string; color: string; border: string; label: string; flowLabel: string }
> = {
  SALES_INVOICE: {
    bg: '#EDE9FE',
    headerBg: '#F5F3FF',
    color: '#5B21B6',
    border: '#C4B5FD',
    label: 'Sales Invoice (Debit)',
    flowLabel: 'Debit (₹)',
  },
  WHOLESALE: {
    bg: '#FCE7F3',
    headerBg: '#FDF2F8',
    color: '#9D174D',
    border: '#F9A8D4',
    label: 'Whole Sale (Debit)',
    flowLabel: 'Debit (₹)',
  },
  PURCHASE: {
    bg: '#FEF3C7',
    headerBg: '#FFFBEB',
    color: '#92400E',
    border: '#FCD34D',
    label: 'Purchase Entry',
    flowLabel: 'Purchase / Out (₹)',
  },
  CASH_RECEIPT: {
    bg: '#DCFCE7',
    headerBg: '#F0FDF4',
    color: '#166534',
    border: '#86EFAC',
    label: 'Cash Entry (Credit)',
    flowLabel: 'Credit (₹)',
  },
  CASH_PAYMENT: {
    bg: '#FEE2E2',
    headerBg: '#FEF2F2',
    color: '#991B1B',
    border: '#FCA5A5',
    label: 'Cash Payment (Debit)',
    flowLabel: 'Outflow / Dr (₹)',
  },
  JOURNAL: {
    bg: '#E0F2FE',
    headerBg: '#F0F9FF',
    color: '#0369A1',
    border: '#7DD3FC',
    label: 'Journal Entry (Credit)',
    flowLabel: 'Credit / Journal (₹)',
  },
};

const VOUCHER_SECTION_ORDER: Array<Exclude<VoucherFilterType, 'ALL'>> = [
  'SALES_INVOICE',
  'WHOLESALE',
  'PURCHASE',
  'CASH_RECEIPT',
  'CASH_PAYMENT',
  'JOURNAL',
];

const parseBillAmount = (...vals: any[]): number => {
  for (const v of vals) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      const parsed = parseFloat(String(v).replace(/,/g, ''));
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return 0;
};

export const DayBookView: FC = () => {
  const todayIso = toIsoYmd(new Date());

  const [preset, setPreset] = useState<DayBookRangePreset>('TODAY');
  const [fromDate, setFromDate] = useState<string>(todayIso);
  const [toDate, setToDate] = useState<string>(todayIso);
  const [voucherFilter, setVoucherFilter] = useState<VoucherFilterType>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [allBills, setAllBills] = useState<any[]>([]);
  const [allPurchases, setAllPurchases] = useState<PurchaseEntryRecord[]>([]);
  const [allTransactions, setAllTransactions] = useState<TransactionRecord[]>([]);
  const [allWholesalePayments, setAllWholesalePayments] = useState<WholesaleCustomerPaymentRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchDayBookData = async () => {
    setLoading(true);
    try {
      const [billsRes, purchasesRes, txRes, wholesalePayRes] = await Promise.all([
        ParticularsApi.getAll(undefined, 'ALL', 'ALL').catch(() => []),
        InventoryApi.getPurchases('ALL').catch(() => []),
        TransactionsApi.getAll(undefined, 'ALL').catch(() => []),
        WholesaleLedgerApi.getPayments().catch(() => []),
      ]);
      setAllBills(
        (Array.isArray(billsRes) ? billsRes : []).filter(
          (b) => String(b?.billType || '').toUpperCase() !== 'QUOTATION'
        )
      );
      setAllPurchases(Array.isArray(purchasesRes) ? purchasesRes : []);
      setAllTransactions(Array.isArray(txRes) ? txRes : []);
      setAllWholesalePayments(Array.isArray(wholesalePayRes) ? wholesalePayRes : []);
    } catch (err) {
      console.error('Failed to load Day Book records:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDayBookData();

    const handleRefreshEvent = () => {
      fetchDayBookData();
    };

    window.addEventListener('thulasi_bill_saved', handleRefreshEvent);
    window.addEventListener('thulasi_wholesale_ledger_updated', handleRefreshEvent);
    window.addEventListener(YEAR_CHANGE_EVENT, handleRefreshEvent);
    return () => {
      window.removeEventListener('thulasi_bill_saved', handleRefreshEvent);
      window.removeEventListener('thulasi_wholesale_ledger_updated', handleRefreshEvent);
      window.removeEventListener(YEAR_CHANGE_EVENT, handleRefreshEvent);
    };
  }, []);

  const handlePresetChange = (nextPreset: DayBookRangePreset) => {
    setPreset(nextPreset);
    const now = new Date();
    const today = toIsoYmd(now);

    if (nextPreset === 'TODAY') {
      setFromDate(today);
      setToDate(today);
    } else if (nextPreset === 'YESTERDAY') {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const yIso = toIsoYmd(y);
      setFromDate(yIso);
      setToDate(yIso);
    } else if (nextPreset === 'WEEK') {
      const dayOfWeek = now.getDay();
      const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);
      const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
      setFromDate(toIsoYmd(mon));
      setToDate(toIsoYmd(sun));
    } else if (nextPreset === 'MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setFromDate(toIsoYmd(start));
      setToDate(toIsoYmd(end));
    }
  };

  const unifiedEntries = useMemo<DayBookEntry[]>(() => {
    const rows: DayBookEntry[] = [];

    for (const b of allBills) {
      const dt = parseLocalDate(b.date, b.createdAt);
      const bType = String(b.billType || '').toUpperCase();
      const isGst = bType === 'GST' || String(b.billNo || '').toUpperCase().startsWith('GST');
      const isWholesale = bType === 'WHOLESALE';

      // Day Book shows Sales Invoice and Whole Sale bills only (Estimate excluded)
      if (!isGst && !isWholesale) continue;

      const voucherType: DayBookEntry['voucherType'] = isGst ? 'SALES_INVOICE' : 'WHOLESALE';
      const voucherLabel = isGst ? 'Sales Invoice' : 'Whole Sale';
      const amt = parseBillAmount(b.netAmount, b.total, b.amount);
      const paidAmt = Math.max(0, parseBillAmount(b.paidAmount));
      const balanceAmt = Math.max(0, amt - paidAmt);
      const itemCount = Array.isArray(b.products) ? b.products.length : 0;

      rows.push({
        id: `bill-${b._id || b.id || b.billNo}`,
        dateObj: dt,
        dateStr: formatDisplayDate(dt, b.date),
        sortTs: (dt ? dt.getTime() : 0) + (b.createdAt ? new Date(b.createdAt).getTime() % 86400000 : 0),
        voucherNo: String(b.billNo || '-'),
        particulars: `${b.customerName || 'Walk-in Customer'}${itemCount > 0 ? ` (${itemCount} item${itemCount > 1 ? 's' : ''})` : ''}`,
        voucherType,
        voucherLabel,
        modeOrDetails: isWholesale ? 'DEBIT / Wholesale' : `DEBIT (${b.paymentMode || b.paymentStatus || 'Cash'})`,
        debitAmount: amt,
        creditAmount: 0,
        journalAmount: 0,
        paidAmount: paidAmt,
        balanceAmount: balanceAmt,
      });
    }

    for (const wp of allWholesalePayments) {
      const dt = parseLocalDate(wp.paymentDate, wp.createdAt);
      const amt = Number(wp.paymentAmount) || 0;
      rows.push({
        id: `wpay-${wp._id || wp.paymentNumber}`,
        dateObj: dt,
        dateStr: formatDisplayDate(dt, wp.paymentDate),
        sortTs: (dt ? dt.getTime() : 0) + (wp.createdAt ? new Date(wp.createdAt).getTime() % 86400000 : 0),
        voucherNo: wp.paymentNumber || '-',
        particulars: `${wp.customerName || 'Wholesale Customer'} (Wholesale Payment)${wp.notes ? ` — ${wp.notes}` : ''}`,
        voucherType: 'CASH_RECEIPT',
        voucherLabel: 'Cash Entry (Credit)',
        modeOrDetails: `CREDIT (${wp.paymentMode || 'Cash'})`,
        debitAmount: 0,
        creditAmount: amt,
        journalAmount: 0,
      });
    }

    for (const p of allPurchases) {
      const dt = parseLocalDate(p.date, p.createdAt);
      const amt = Number(p.totalAmount) || 0;
      rows.push({
        id: `pur-${p._id || p.purchaseNo}`,
        dateObj: dt,
        dateStr: formatDisplayDate(dt, p.date),
        sortTs: (dt ? dt.getTime() : 0) + (p.createdAt ? new Date(p.createdAt).getTime() % 86400000 : 0),
        voucherNo: p.purchaseNo || p.invoiceNo || '-',
        particulars: `${p.supplierName || 'Supplier'}${p.invoiceNo ? ` (Inv: ${p.invoiceNo})` : ''}`,
        voucherType: 'PURCHASE',
        voucherLabel: 'Purchase Entry',
        modeOrDetails: `${p.destination || 'Godown'} (${Array.isArray(p.items) ? p.items.length : 0} items)`,
        debitAmount: amt,
        creditAmount: 0,
        journalAmount: 0,
      });
    }

    for (const tx of allTransactions) {
      const dt = parseLocalDate(tx.date, tx.createdAt);
      const amt = Number(tx.amount) || 0;
      const isJournal = tx.entryType === 'JOURNAL';
      const isPayment = !isJournal && tx.cashType === 'PAYMENT';

      const voucherType: DayBookEntry['voucherType'] = isJournal
        ? 'JOURNAL'
        : isPayment
        ? 'CASH_PAYMENT'
        : 'CASH_RECEIPT';
      const voucherLabel = isJournal ? 'Journal Entry (Credit)' : isPayment ? 'Cash Payment (Debit)' : 'Cash Entry (Credit)';

      const particularsText = isJournal
        ? `Dr: ${tx.debitAccount || '-'} / Cr: ${tx.creditAccount || '-'}${tx.narration ? ` — ${tx.narration}` : ''}`
        : `${tx.partyName || 'Cash Account'}${tx.narration ? ` — ${tx.narration}` : ''}`;

      rows.push({
        id: `tx-${tx._id || tx.voucherNo}`,
        dateObj: dt,
        dateStr: formatDisplayDate(dt, tx.date),
        sortTs: (dt ? dt.getTime() : 0) + (tx.createdAt ? new Date(tx.createdAt).getTime() % 86400000 : 0),
        voucherNo: tx.voucherNo || '-',
        particulars: particularsText,
        voucherType,
        voucherLabel,
        modeOrDetails: isJournal ? 'CREDIT (Journal)' : isPayment ? `DEBIT (${tx.paymentMode || 'CASH'})` : `CREDIT (${tx.paymentMode || 'CASH'})`,
        debitAmount: isPayment ? amt : 0,
        creditAmount: !isPayment ? amt : 0,
        journalAmount: isJournal ? amt : 0,
      });
    }

    return rows.sort((a, b) => b.sortTs - a.sortTs);
  }, [allBills, allWholesalePayments, allPurchases, allTransactions]);

  const dateAndSearchFilteredEntries = useMemo(() => {
    const startDt = preset !== 'ALL' && fromDate ? parseLocalDate(fromDate) : null;
    const endDt = preset !== 'ALL' && toDate ? parseLocalDate(toDate) : null;
    const term = searchTerm.trim().toLowerCase();

    return unifiedEntries.filter((entry) => {
      if (preset !== 'ALL') {
        if (!entry.dateObj) return false;
        const ts = entry.dateObj.getTime();
        if (startDt && ts < startDt.getTime()) return false;
        if (endDt && ts > endDt.getTime()) return false;
      }

      if (term) {
        const hay = `${entry.voucherNo} ${entry.particulars} ${entry.voucherLabel} ${entry.modeOrDetails} ${entry.dateStr}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }

      return true;
    });
  }, [unifiedEntries, preset, fromDate, toDate, searchTerm]);

  const filteredEntries = useMemo(() => {
    if (voucherFilter === 'ALL') return dateAndSearchFilteredEntries;
    return dateAndSearchFilteredEntries.filter((entry) => entry.voucherType === voucherFilter);
  }, [dateAndSearchFilteredEntries, voucherFilter]);

  const voucherCountsByType = useMemo(() => {
    const counts: Record<Exclude<VoucherFilterType, 'ALL'>, number> = {
      SALES_INVOICE: 0,
      WHOLESALE: 0,
      PURCHASE: 0,
      CASH_RECEIPT: 0,
      CASH_PAYMENT: 0,
      JOURNAL: 0,
    };
    for (const e of dateAndSearchFilteredEntries) {
      counts[e.voucherType] = (counts[e.voucherType] || 0) + 1;
    }
    return counts;
  }, [dateAndSearchFilteredEntries]);

  const groupedSections = useMemo(() => {
    return VOUCHER_SECTION_ORDER.map((vType) => {
      const items = filteredEntries.filter((e) => e.voucherType === vType);
      const totalDebit = items.reduce((s, e) => s + e.debitAmount, 0);
      const totalCredit = items.reduce((s, e) => s + e.creditAmount, 0);
      const totalJournal = items.reduce((s, e) => s + e.journalAmount, 0);
      const totalPaid = items.reduce((s, e) => s + (e.paidAmount || 0), 0);
      const totalBalance = items.reduce((s, e) => s + (e.balanceAmount || 0), 0);
      const sectionTotal = vType === 'CASH_RECEIPT' || vType === 'JOURNAL' ? totalCredit : totalDebit;

      return {
        voucherType: vType,
        meta: VOUCHER_BADGE_STYLES[vType],
        items,
        totalDebit,
        totalCredit,
        totalJournal,
        totalPaid,
        totalBalance,
        sectionTotal,
      };
    }).filter((sec) => sec.items.length > 0);
  }, [filteredEntries]);

  const summary = useMemo(() => {
    let salesDebitTotal = 0;
    let salesPaidTotal = 0;
    let salesBalanceTotal = 0;
    let purchaseTotal = 0;
    let receiptCreditTotal = 0;
    let paymentDebitTotal = 0;
    let journalCreditTotal = 0;

    for (const e of filteredEntries) {
      if (e.voucherType === 'SALES_INVOICE' || e.voucherType === 'WHOLESALE') {
        salesDebitTotal += e.debitAmount;
        salesPaidTotal += e.paidAmount || 0;
        salesBalanceTotal += e.balanceAmount || 0;
      } else if (e.voucherType === 'CASH_RECEIPT') {
        receiptCreditTotal += e.creditAmount;
      } else if (e.voucherType === 'PURCHASE') {
        purchaseTotal += e.debitAmount;
      } else if (e.voucherType === 'CASH_PAYMENT') {
        paymentDebitTotal += e.debitAmount;
      } else if (e.voucherType === 'JOURNAL') {
        journalCreditTotal += e.creditAmount;
      }
    }

    const totalDebit = salesDebitTotal;
    const totalCredit = receiptCreditTotal + journalCreditTotal;

    return {
      count: filteredEntries.length,
      salesTotal: salesDebitTotal,
      salesPaidTotal,
      salesBalanceTotal,
      purchaseTotal,
      receiptTotal: receiptCreditTotal,
      paymentTotal: paymentDebitTotal,
      journalTotal: journalCreditTotal,
      totalDebit,
      totalCredit,
      netBalance: totalDebit - totalCredit,
    };
  }, [filteredEntries]);

  const handleExportCsv = () => {
    const headers = ['S.No', 'Date', 'Vch / Bill No', 'Particulars', 'Voucher Type', 'Mode / Details', 'Debit / Dr (Rs)', 'Paid (Rs)', 'Balance (Rs)', 'Credit / Cr (Rs)', 'Journal (Rs)'];
    const lines = filteredEntries.map((e, i) => [
      i + 1,
      e.dateStr,
      e.voucherNo,
      `"${String(e.particulars || '').replace(/"/g, '""')}"`,
      e.voucherLabel,
      `"${String(e.modeOrDetails || '').replace(/"/g, '""')}"`,
      e.debitAmount.toFixed(2),
      (e.paidAmount ?? 0).toFixed(2),
      (e.balanceAmount ?? 0).toFixed(2),
      e.creditAmount.toFixed(2),
      e.journalAmount.toFixed(2),
    ].join(','));

    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DayBook_${preset === 'ALL' ? 'All_Dates' : `${fromDate}_to_${toDate}`}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintDayBook = () => {
    const settings = getStoredSettings();
    const companyName = settings.companyName || 'THULASI CRACKERS';
    const rangeLabel = preset === 'ALL' ? 'All Dates' : fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`;

    const sectionsHtml = groupedSections
      .map((sec) => {
        const isCredit = sec.voucherType === 'CASH_RECEIPT' || sec.voucherType === 'JOURNAL';
        const isBillSection = sec.voucherType === 'SALES_INVOICE' || sec.voucherType === 'WHOLESALE';
        const rowsHtml = sec.items
          .map(
            (e, i) => `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td>${escapeHtml(e.dateStr)}</td>
            <td style="font-weight:700;">${escapeHtml(e.voucherNo)}</td>
            <td>${escapeHtml(e.particulars)}</td>
            <td>${escapeHtml(e.modeOrDetails)}</td>
            <td style="text-align:right; font-weight:700; color:${isCredit ? '#166534' : '#991B1B'};">${formatInr(isCredit ? e.creditAmount : e.debitAmount)}</td>
            ${
              isBillSection
                ? `<td style="text-align:right; font-weight:700; color:#15803D;">${formatInr(e.paidAmount || 0)}</td>
                   <td style="text-align:right; font-weight:700; color:${(e.balanceAmount || 0) > 0.01 ? '#DC2626' : '#15803D'};">${formatInr(e.balanceAmount || 0)}</td>`
                : ''
            }
          </tr>`
          )
          .join('');

        return `
          <div style="margin-top: 12px;">
            <div style="background:${sec.meta.bg}; color:${sec.meta.color}; border:1px solid ${sec.meta.border}; border-bottom:none; padding:5px 8px; font-weight:800; font-size:12px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
              <span>${escapeHtml(sec.meta.label)} (${sec.items.length})</span>
              <span>Total: ${escapeHtml(formatInr(sec.sectionTotal))}${isBillSection ? ` | Paid: ${escapeHtml(formatInr(sec.totalPaid))} | Balance: ${escapeHtml(formatInr(sec.totalBalance))}` : ''}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="text-align:center; width:34px;">S.No</th>
                  <th style="width:74px;">Date</th>
                  <th style="width:76px;">Vch / Bill No</th>
                  <th>Particulars (Party / Account)</th>
                  <th style="width:105px;">Mode / Info</th>
                  <th style="text-align:right; width:92px;">${escapeHtml(sec.meta.flowLabel)}</th>
                  ${isBillSection ? '<th style="text-align:right; width:82px;">Paid (₹)</th><th style="text-align:right; width:86px;">Balance (₹)</th>' : ''}
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>`;
      })
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <title>Day Book - ${escapeHtml(companyName)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: Arial, sans-serif;
      padding: 12px;
      margin: 0 auto;
      max-width: 794px;
      color: #0F172A;
      font-size: 10.5px;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    h2 { margin: 0 0 4px 0; text-align: center; font-size: 15px; }
    p.sub { margin: 0 0 10px 0; text-align: center; color: #475569; font-size: 10.5px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #94A3B8; padding: 4px 5px; word-break: break-word; }
    th { background: #E2E8F0; text-align: left; font-size: 10.5px; }
    .grand { margin-top: 12px; border: 1px solid #64748B; background: #F1F5F9; padding: 7px 9px; font-weight: 800; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; font-size:11px; }
    @page { size: A4 portrait; margin: 10mm 8mm; }
    @media print {
      body { padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <h2>${escapeHtml(companyName)} — DAY BOOK (BY VOUCHER TYPE)</h2>
  <p class="sub">Period: ${escapeHtml(rangeLabel)} | Vouchers: ${summary.count} | Bills Debit (Dr): ${escapeHtml(formatInr(summary.totalDebit))} | Credit (Cash/Journal Cr): ${escapeHtml(formatInr(summary.totalCredit))}</p>
  ${sectionsHtml || '<p style="text-align:center; padding:24px;">No entries found for selected period.</p>'}
  <div class="grand">
    <span>Grand Totals (${summary.count} Vouchers)</span>
    <span>Bills Debit (Dr): ${escapeHtml(formatInr(summary.totalDebit))} | Cash &amp; Journal Credit (Cr): ${escapeHtml(formatInr(summary.totalCredit))} | Balance: ${escapeHtml(formatInr(Math.abs(summary.netBalance)))} ${summary.netBalance >= 0 ? 'Dr' : 'Cr'}</span>
  </div>
</body>
</html>`;

    triggerBrowserPrint(html);
  };

  return (
    <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA', minHeight: 'calc(100vh - 165px)' }}>
      {/* Filter & Actions Bar */}
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #B0C4DE',
          borderRadius: '4px',
          p: 1.2,
          mb: 1.2,
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
              <MenuBookRoundedIcon sx={{ fontSize: 18, color: '#1E40AF' }} />
              <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                Day Book
              </Typography>
            </Box>

            {/* Quick Presets */}
            {(
              [
                { key: 'TODAY', label: 'Today' },
                { key: 'YESTERDAY', label: 'Yesterday' },
                { key: 'WEEK', label: 'This Week' },
                { key: 'MONTH', label: 'This Month' },
                { key: 'ALL', label: 'All Dates' },
              ] as Array<{ key: DayBookRangePreset; label: string }>
            ).map((btn) => (
              <Button
                key={btn.key}
                size="small"
                onClick={() => handlePresetChange(btn.key)}
                sx={{
                  height: '25px',
                  px: 1.1,
                  fontSize: '11px',
                  fontWeight: preset === btn.key ? 800 : 600,
                  textTransform: 'none',
                  borderRadius: '3px',
                  bgcolor: preset === btn.key ? '#1E40AF' : '#F8FAFC',
                  color: preset === btn.key ? '#FFFFFF' : '#334155',
                  border: `1px solid ${preset === btn.key ? '#1E40AF' : '#CBD5E1'}`,
                  '&:hover': { bgcolor: preset === btn.key ? '#1E3A8A' : '#E2E8F0' },
                }}
              >
                {btn.label}
              </Button>
            ))}

            {/* Custom Date Inputs */}
            {preset !== 'ALL' && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, flexWrap: 'wrap' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>From:</Typography>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setPreset('CUSTOM');
                      setFromDate(e.target.value);
                    }}
                    style={{
                      height: '25px',
                      fontSize: '11.5px',
                      padding: '0 6px',
                      border: '1px solid #94A3B8',
                      borderRadius: '3px',
                    }}
                  />
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>To:</Typography>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setPreset('CUSTOM');
                      setToDate(e.target.value);
                    }}
                    style={{
                      height: '25px',
                      fontSize: '11.5px',
                      padding: '0 6px',
                      border: '1px solid #94A3B8',
                      borderRadius: '3px',
                    }}
                  />
                </Box>
              </Box>
            )}
          </Box>

          {/* Right Action Buttons */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
            <Button
              size="small"
              startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 14 }} />}
              onClick={handleExportCsv}
              sx={{
                height: '26px',
                bgcolor: '#EDF4FB',
                border: '1px solid #94A3B8',
                color: '#0F172A',
                fontSize: '11.5px',
                fontWeight: 700,
                textTransform: 'none',
                px: 1.1,
              }}
            >
              Export CSV
            </Button>
            <Button
              size="small"
              startIcon={<PrintOutlinedIcon sx={{ fontSize: 14 }} />}
              onClick={handlePrintDayBook}
              sx={{
                height: '26px',
                bgcolor: '#EDF4FB',
                border: '1px solid #94A3B8',
                color: '#0F172A',
                fontSize: '11.5px',
                fontWeight: 700,
                textTransform: 'none',
                px: 1.1,
              }}
            >
              Print Day Book
            </Button>
          </Box>
        </Box>

        {/* Second Row: Voucher Type Filter + Search */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#334155' }}>Voucher Type:</Typography>
            <select
              value={voucherFilter}
              onChange={(e) => setVoucherFilter(e.target.value as VoucherFilterType)}
              style={{
                height: '26px',
                fontSize: '11.5px',
                fontWeight: 700,
                color: '#0F172A',
                padding: '0 8px',
                border: '1px solid #94A3B8',
                borderRadius: '3px',
                backgroundColor: '#FFFFFF',
              }}
            >
              <option value="ALL">All Vouchers ({dateAndSearchFilteredEntries.length})</option>
              <option value="SALES_INVOICE">Sales Invoice ({voucherCountsByType.SALES_INVOICE})</option>
              <option value="WHOLESALE">Whole Sale ({voucherCountsByType.WHOLESALE})</option>
              <option value="PURCHASE">Purchase Entry ({voucherCountsByType.PURCHASE})</option>
              <option value="CASH_RECEIPT">Cash Receipt ({voucherCountsByType.CASH_RECEIPT})</option>
              <option value="CASH_PAYMENT">Cash Payment ({voucherCountsByType.CASH_PAYMENT})</option>
              <option value="JOURNAL">Journal Entry ({voucherCountsByType.JOURNAL})</option>
            </select>
          </Box>

          <TextField
            size="small"
            placeholder="Search party, bill/voucher no, narration..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ fontSize: 15, color: '#64748B' }} />
                  </InputAdornment>
                ),
              },
            }}
            sx={{
              flex: 1,
              minWidth: '220px',
              maxWidth: '400px',
              '& .MuiOutlinedInput-root': { height: '26px', fontSize: '12px', bgcolor: '#FFFFFF' },
            }}
          />
        </Box>
      </Box>

      {/* Summary KPI Cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', md: 'repeat(6, 1fr)' },
          gap: 1,
          mb: 1.2,
        }}
      >
        {[
          { label: 'Total Vouchers', value: String(summary.count), color: '#1E3A8A', bg: '#EFF6FF', border: '#BFDBFE', sub: '' },
          {
            label: 'Whole Sale / Tax (Dr)',
            value: formatInr(summary.totalDebit),
            color: '#991B1B',
            bg: '#FEE2E2',
            border: '#FCA5A5',
            sub: `Paid: ${formatInr(summary.salesPaidTotal)} • Bal: ${formatInr(summary.salesBalanceTotal)}`,
          },
          { label: 'Cash Entry (Cr)', value: formatInr(summary.receiptTotal), color: '#166534', bg: '#DCFCE7', border: '#86EFAC', sub: '' },
          { label: 'Journal Entry (Cr)', value: formatInr(summary.journalTotal), color: '#0369A1', bg: '#E0F2FE', border: '#7DD3FC', sub: '' },
          { label: 'Purchase / Cash Out', value: formatInr(summary.purchaseTotal + summary.paymentTotal), color: '#92400E', bg: '#FEF3C7', border: '#FCD34D', sub: '' },
          {
            label: 'Balance (Debit − Credit)',
            value: `${formatInr(Math.abs(summary.netBalance))} ${summary.netBalance >= 0 ? 'Dr' : 'Cr'}`,
            color: summary.netBalance >= 0 ? '#991B1B' : '#166534',
            bg: '#FFFFFF',
            border: '#94A3B8',
            sub: '',
          },
        ].map((card) => (
          <Box
            key={card.label}
            sx={{
              bgcolor: card.bg,
              border: `1px solid ${card.border}`,
              borderRadius: '4px',
              px: 1.2,
              py: 0.9,
            }}
          >
            <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
              {card.label}
            </Typography>
            <Typography sx={{ fontSize: '14px', fontWeight: 800, color: card.color, mt: 0.2 }}>
              {card.value}
            </Typography>
            {card.sub && (
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#334155', mt: 0.2 }}>
                {card.sub}
              </Typography>
            )}
          </Box>
        ))}
      </Box>

      {/* Voucher Type Separate Sections (Whole Sale, Sales Invoice, Purchase, Cash, Journal) */}
      {loading ? (
        <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #B0C4DE', borderRadius: '4px', py: 5, textAlign: 'center' }}>
          <CircularProgress size={26} />
        </Box>
      ) : groupedSections.length === 0 ? (
        <Box
          sx={{
            bgcolor: '#FFFFFF',
            border: '1px solid #B0C4DE',
            borderRadius: '4px',
            py: 4,
            px: 2,
            textAlign: 'center',
            color: '#64748B',
            fontSize: '12.5px',
          }}
        >
          No Day Book vouchers found for this date range. Try clicking <b>This Month</b> or <b>All Dates</b>.
        </Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.4 }}>
          {groupedSections.map((sec) => {
            const isCredit = sec.voucherType === 'CASH_RECEIPT' || sec.voucherType === 'JOURNAL';
            const isBillSection = sec.voucherType === 'SALES_INVOICE' || sec.voucherType === 'WHOLESALE';
            const amountColor = isCredit ? '#166534' : '#991B1B';
            const headers = isBillSection
              ? ['S.No', 'Date', 'Vch / Bill No', 'Particulars (Party / Account)', 'Mode / Info', sec.meta.flowLabel, 'Paid (₹)', 'Balance (₹)']
              : ['S.No', 'Date', 'Vch / Bill No', 'Particulars (Party / Account)', 'Mode / Info', sec.meta.flowLabel];

            return (
              <Box
                key={sec.voucherType}
                sx={{
                  bgcolor: '#FFFFFF',
                  border: `1px solid ${sec.meta.border}`,
                  borderRadius: '4px',
                  overflow: 'hidden',
                  boxShadow: '0 1px 4px rgba(15, 23, 42, 0.05)',
                }}
              >
                {/* Section Header Strip */}
                <Box
                  sx={{
                    bgcolor: sec.meta.headerBg,
                    borderBottom: `1px solid ${sec.meta.border}`,
                    px: 1.5,
                    py: 0.75,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Chip
                      size="small"
                      label={sec.meta.label}
                      sx={{
                        height: '22px',
                        fontSize: '11.5px',
                        fontWeight: 800,
                        bgcolor: sec.meta.bg,
                        color: sec.meta.color,
                        border: `1px solid ${sec.meta.border}`,
                      }}
                    />
                    <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                      {sec.items.length} {sec.items.length === 1 ? 'Entry' : 'Entries'}
                    </Typography>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                    <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: amountColor }}>
                      Total: {formatInr(sec.sectionTotal)}
                    </Typography>
                    {isBillSection && (
                      <>
                        <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#15803D' }}>
                          Paid: {formatInr(sec.totalPaid)}
                        </Typography>
                        <Typography sx={{ fontSize: '12px', fontWeight: 800, color: sec.totalBalance > 0.01 ? '#DC2626' : '#15803D' }}>
                          Balance: {formatInr(sec.totalBalance)}
                        </Typography>
                      </>
                    )}
                  </Box>
                </Box>

                {/* Section Table */}
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        {headers.map((h, i) => (
                          <TableCell
                            key={h}
                            sx={{
                              bgcolor: '#E8EFF7',
                              color: '#0F172A',
                              fontWeight: 800,
                              fontSize: '11.5px',
                              borderBottom: '1px solid #CBD5E1',
                              py: 0.7,
                              textAlign: i === 0 ? 'center' : i >= 5 ? 'right' : 'left',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {h}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {sec.items.map((row, idx) => {
                        const rowAmt = isCredit ? row.creditAmount : row.debitAmount;
                        return (
                          <TableRow key={row.id} sx={{ '&:hover': { bgcolor: '#F1F7FD' } }}>
                            <TableCell sx={{ textAlign: 'center', fontSize: '11.5px', fontWeight: 600, width: '56px' }}>
                              {idx + 1}
                            </TableCell>
                            <TableCell sx={{ fontSize: '11.5px', whiteSpace: 'nowrap', width: '115px' }}>
                              {row.dateStr}
                            </TableCell>
                            <TableCell sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E3A8A', whiteSpace: 'nowrap', width: '120px' }}>
                              {row.voucherNo}
                            </TableCell>
                            <TableCell sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                              {row.particulars}
                            </TableCell>
                            <TableCell sx={{ fontSize: '11.5px', color: '#475569', width: '160px' }}>
                              {row.modeOrDetails}
                            </TableCell>
                            <TableCell sx={{ textAlign: 'right', fontSize: '12px', fontWeight: 700, color: amountColor, width: '130px', whiteSpace: 'nowrap' }}>
                              {formatInr(rowAmt)}
                            </TableCell>
                            {isBillSection && (
                              <>
                                <TableCell sx={{ textAlign: 'right', fontSize: '12px', fontWeight: 700, color: '#15803D', width: '115px', whiteSpace: 'nowrap' }}>
                                  {formatInr(row.paidAmount || 0)}
                                </TableCell>
                                <TableCell
                                  sx={{
                                    textAlign: 'right',
                                    fontSize: '12px',
                                    fontWeight: 800,
                                    color: (row.balanceAmount || 0) > 0.01 ? '#DC2626' : '#15803D',
                                    width: '120px',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {formatInr(row.balanceAmount || 0)}
                                </TableCell>
                              </>
                            )}
                          </TableRow>
                        );
                      })}
                      <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                        <TableCell colSpan={5} sx={{ textAlign: 'right', fontWeight: 800, fontSize: '11.5px', color: '#334155' }}>
                          {sec.meta.label} Subtotal ({sec.items.length}):
                        </TableCell>
                        <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12px', color: amountColor, whiteSpace: 'nowrap' }}>
                          {formatInr(sec.sectionTotal)}
                        </TableCell>
                        {isBillSection && (
                          <>
                            <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12px', color: '#15803D', whiteSpace: 'nowrap' }}>
                              {formatInr(sec.totalPaid)}
                            </TableCell>
                            <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12px', color: sec.totalBalance > 0.01 ? '#DC2626' : '#15803D', whiteSpace: 'nowrap' }}>
                              {formatInr(sec.totalBalance)}
                            </TableCell>
                          </>
                        )}
                      </TableRow>
                    </TableBody>
                  </Table>
                </TableContainer>
              </Box>
            );
          })}

          {/* Grand Day Book Totals Footer */}
          <Box
            sx={{
              bgcolor: '#E2E8F0',
              border: '1px solid #94A3B8',
              borderRadius: '4px',
              px: 1.5,
              py: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1.5,
            }}
          >
            <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>
              Grand Day Book Totals ({summary.count} Vouchers)
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#991B1B' }}>
                Debit (Dr): {formatInr(summary.totalDebit)}
              </Typography>
              <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#166534' }}>
                Total Credit (Cash + JE Cr): {formatInr(summary.totalCredit)}
              </Typography>
              <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#92400E' }}>
                Purchase / Out: {formatInr(summary.purchaseTotal + summary.paymentTotal)}
              </Typography>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: summary.netBalance >= 0 ? '#991B1B' : '#166534' }}>
                Balance (Dr − Cr): {formatInr(Math.abs(summary.netBalance))} {summary.netBalance >= 0 ? 'Dr' : 'Cr'}
              </Typography>
            </Box>
          </Box>
        </Box>
      )}
    </Box>
  );
};

export default DayBookView;
