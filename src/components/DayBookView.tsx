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
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import {
  ParticularsApi,
  InventoryApi,
  TransactionsApi,
  type PurchaseEntryRecord,
  type TransactionRecord,
} from '../services/api';
import { getStoredSettings } from './SettingsPage';

type DayBookRangePreset = 'TODAY' | 'YESTERDAY' | 'WEEK' | 'MONTH' | 'ALL' | 'CUSTOM';
type VoucherFilterType =
  | 'ALL'
  | 'SALES_INVOICE'
  | 'ESTIMATE'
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
  inflowAmount: number;
  outflowAmount: number;
  journalAmount: number;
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

const VOUCHER_BADGE_STYLES: Record<Exclude<VoucherFilterType, 'ALL'>, { bg: string; color: string; border: string }> = {
  SALES_INVOICE: { bg: '#EDE9FE', color: '#5B21B6', border: '#C4B5FD' },
  ESTIMATE: { bg: '#DBEAFE', color: '#1E40AF', border: '#93C5FD' },
  WHOLESALE: { bg: '#FCE7F3', color: '#9D174D', border: '#F9A8D4' },
  PURCHASE: { bg: '#FEF3C7', color: '#92400E', border: '#FCD34D' },
  CASH_RECEIPT: { bg: '#DCFCE7', color: '#166534', border: '#86EFAC' },
  CASH_PAYMENT: { bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5' },
  JOURNAL: { bg: '#E0F2FE', color: '#0369A1', border: '#7DD3FC' },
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
  const [loading, setLoading] = useState<boolean>(true);

  const fetchDayBookData = async () => {
    setLoading(true);
    try {
      const [billsRes, purchasesRes, txRes] = await Promise.all([
        ParticularsApi.getAll(undefined, 'ALL', 'ALL').catch(() => []),
        InventoryApi.getPurchases('ALL').catch(() => []),
        TransactionsApi.getAll(undefined, 'ALL').catch(() => []),
      ]);
      setAllBills(
        (Array.isArray(billsRes) ? billsRes : []).filter(
          (b) => String(b?.billType || '').toUpperCase() !== 'QUOTATION'
        )
      );
      setAllPurchases(Array.isArray(purchasesRes) ? purchasesRes : []);
      setAllTransactions(Array.isArray(txRes) ? txRes : []);
    } catch (err) {
      console.error('Failed to load Day Book records:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDayBookData();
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

      const voucherType: DayBookEntry['voucherType'] = isGst
        ? 'SALES_INVOICE'
        : isWholesale
        ? 'WHOLESALE'
        : 'ESTIMATE';
      const voucherLabel = isGst ? 'Sales Invoice' : isWholesale ? 'Whole Sale' : 'Estimate';
      const amt = parseFloat(String(b.total || b.netAmount || b.amount || '0').replace(/,/g, '')) || 0;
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
        modeOrDetails: b.paymentMode || b.paymentStatus || 'Cash',
        inflowAmount: amt,
        outflowAmount: 0,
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
        inflowAmount: 0,
        outflowAmount: amt,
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
      const voucherLabel = isJournal ? 'Journal Entry' : isPayment ? 'Cash Payment' : 'Cash Receipt';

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
        modeOrDetails: isJournal ? 'Journal' : tx.paymentMode || 'CASH',
        inflowAmount: !isJournal && !isPayment ? amt : 0,
        outflowAmount: isPayment ? amt : 0,
        journalAmount: isJournal ? amt : 0,
      });
    }

    return rows.sort((a, b) => b.sortTs - a.sortTs);
  }, [allBills, allPurchases, allTransactions]);

  const filteredEntries = useMemo(() => {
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

      if (voucherFilter !== 'ALL' && entry.voucherType !== voucherFilter) {
        return false;
      }

      if (term) {
        const hay = `${entry.voucherNo} ${entry.particulars} ${entry.voucherLabel} ${entry.modeOrDetails} ${entry.dateStr}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }

      return true;
    });
  }, [unifiedEntries, preset, fromDate, toDate, voucherFilter, searchTerm]);

  const summary = useMemo(() => {
    let totalInflow = 0;
    let totalOutflow = 0;
    let totalJournal = 0;
    let salesTotal = 0;
    let purchaseTotal = 0;
    let receiptTotal = 0;
    let paymentTotal = 0;

    for (const e of filteredEntries) {
      totalInflow += e.inflowAmount;
      totalOutflow += e.outflowAmount;
      totalJournal += e.journalAmount;
      if (e.voucherType === 'SALES_INVOICE' || e.voucherType === 'ESTIMATE' || e.voucherType === 'WHOLESALE') {
        salesTotal += e.inflowAmount;
      } else if (e.voucherType === 'CASH_RECEIPT') {
        receiptTotal += e.inflowAmount;
      } else if (e.voucherType === 'PURCHASE') {
        purchaseTotal += e.outflowAmount;
      } else if (e.voucherType === 'CASH_PAYMENT') {
        paymentTotal += e.outflowAmount;
      }
    }

    return {
      count: filteredEntries.length,
      totalInflow,
      totalOutflow,
      totalJournal,
      salesTotal,
      purchaseTotal,
      receiptTotal,
      paymentTotal,
      netBalance: totalInflow - totalOutflow,
    };
  }, [filteredEntries]);

  const handleExportCsv = () => {
    const headers = ['S.No', 'Date', 'Vch / Bill No', 'Particulars', 'Voucher Type', 'Mode / Details', 'Inflow / Cr (Rs)', 'Outflow / Dr (Rs)', 'Journal (Rs)'];
    const lines = filteredEntries.map((e, i) => [
      i + 1,
      e.dateStr,
      e.voucherNo,
      `"${String(e.particulars || '').replace(/"/g, '""')}"`,
      e.voucherLabel,
      `"${String(e.modeOrDetails || '').replace(/"/g, '""')}"`,
      e.inflowAmount.toFixed(2),
      e.outflowAmount.toFixed(2),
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

    const rowsHtml = filteredEntries
      .map(
        (e, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${escapeHtml(e.dateStr)}</td>
        <td style="font-weight:700;">${escapeHtml(e.voucherNo)}</td>
        <td>${escapeHtml(e.particulars)}</td>
        <td>${escapeHtml(e.voucherLabel)}</td>
        <td>${escapeHtml(e.modeOrDetails)}</td>
        <td style="text-align:right; color:#166534;">${e.inflowAmount > 0 ? e.inflowAmount.toFixed(2) : '-'}</td>
        <td style="text-align:right; color:#991B1B;">${e.outflowAmount > 0 ? e.outflowAmount.toFixed(2) : '-'}</td>
        <td style="text-align:right; color:#0369A1;">${e.journalAmount > 0 ? e.journalAmount.toFixed(2) : '-'}</td>
      </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <title>Day Book - ${escapeHtml(companyName)}</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 16px; color: #0F172A; font-size: 11px; }
    h2 { margin: 0 0 4px 0; text-align: center; font-size: 16px; }
    p.sub { margin: 0 0 12px 0; text-align: center; color: #475569; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #94A3B8; padding: 5px 6px; }
    th { background: #E2E8F0; text-align: left; font-size: 11px; }
    tfoot td { font-weight: 800; background: #F1F5F9; }
    @media print { @page { size: A4 landscape; margin: 10mm; } }
  </style>
</head>
<body>
  <h2>${escapeHtml(companyName)} — DAY BOOK</h2>
  <p class="sub">Period: ${escapeHtml(rangeLabel)} | Vouchers: ${summary.count} | Net Cash Flow: ${escapeHtml(formatInr(summary.netBalance))}</p>
  <table>
    <thead>
      <tr>
        <th style="text-align:center; width:36px;">S.No</th>
        <th style="width:90px;">Date</th>
        <th style="width:90px;">Vch / Bill No</th>
        <th>Particulars</th>
        <th style="width:105px;">Voucher Type</th>
        <th style="width:105px;">Mode / Info</th>
        <th style="text-align:right; width:95px;">In / Cr (₹)</th>
        <th style="text-align:right; width:95px;">Out / Dr (₹)</th>
        <th style="text-align:right; width:90px;">Journal (₹)</th>
      </tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="9" style="text-align:center; padding:16px;">No entries found for selected period.</td></tr>'}</tbody>
    <tfoot>
      <tr>
        <td colspan="6" style="text-align:right;">Total</td>
        <td style="text-align:right;">${summary.totalInflow.toFixed(2)}</td>
        <td style="text-align:right;">${summary.totalOutflow.toFixed(2)}</td>
        <td style="text-align:right;">${summary.totalJournal.toFixed(2)}</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=1050,height=700');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 250);
    }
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
            <Button
              size="small"
              startIcon={<RefreshRoundedIcon sx={{ fontSize: 14 }} />}
              onClick={fetchDayBookData}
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
              Refresh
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
              <option value="ALL">All Vouchers ({unifiedEntries.length})</option>
              <option value="SALES_INVOICE">Sales Invoice</option>
              <option value="ESTIMATE">Estimate</option>
              <option value="WHOLESALE">Whole Sale</option>
              <option value="PURCHASE">Purchase Entry</option>
              <option value="CASH_RECEIPT">Cash Receipt</option>
              <option value="CASH_PAYMENT">Cash Payment</option>
              <option value="JOURNAL">Journal Entry</option>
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
          { label: 'Total Vouchers', value: String(summary.count), color: '#1E3A8A', bg: '#EFF6FF', border: '#BFDBFE' },
          { label: 'Total Sales (Bills)', value: formatInr(summary.salesTotal), color: '#1E40AF', bg: '#DBEAFE', border: '#93C5FD' },
          { label: 'Purchase Entries', value: formatInr(summary.purchaseTotal), color: '#92400E', bg: '#FEF3C7', border: '#FCD34D' },
          { label: 'Cash Receipt (In)', value: formatInr(summary.receiptTotal), color: '#166534', bg: '#DCFCE7', border: '#86EFAC' },
          { label: 'Cash Payment (Out)', value: formatInr(summary.paymentTotal), color: '#991B1B', bg: '#FEE2E2', border: '#FCA5A5' },
          {
            label: 'Net Inflow - Outflow',
            value: formatInr(summary.netBalance),
            color: summary.netBalance >= 0 ? '#065F46' : '#991B1B',
            bg: '#FFFFFF',
            border: '#94A3B8',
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
          </Box>
        ))}
      </Box>

      {/* Day Book Table */}
      <TableContainer
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #B0C4DE',
          borderRadius: '4px',
          maxHeight: 'calc(100vh - 340px)',
        }}
      >
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {['S.No', 'Date', 'Vch / Bill No', 'Particulars (Party / Account)', 'Voucher Type', 'Mode / Info', 'Inflow / Cr (₹)', 'Outflow / Dr (₹)', 'Journal (₹)'].map(
                (h, i) => (
                  <TableCell
                    key={h}
                    sx={{
                      bgcolor: '#D6E4F5',
                      color: '#0F172A',
                      fontWeight: 800,
                      fontSize: '11.5px',
                      borderBottom: '1px solid #94A3B8',
                      py: 0.8,
                      textAlign: i === 0 ? 'center' : i >= 6 ? 'right' : 'left',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {h}
                  </TableCell>
                )
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={9} sx={{ textAlign: 'center', py: 5 }}>
                  <CircularProgress size={26} />
                </TableCell>
              </TableRow>
            ) : filteredEntries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} sx={{ textAlign: 'center', py: 4, color: '#64748B', fontSize: '12.5px' }}>
                  No Day Book vouchers found for this date range. Try clicking <b>This Month</b> or <b>All Dates</b>.
                </TableCell>
              </TableRow>
            ) : (
              <>
                {filteredEntries.map((row, idx) => {
                  const badge = VOUCHER_BADGE_STYLES[row.voucherType];
                  return (
                    <TableRow key={row.id} sx={{ '&:hover': { bgcolor: '#F1F7FD' } }}>
                      <TableCell sx={{ textAlign: 'center', fontSize: '11.5px', fontWeight: 600 }}>{idx + 1}</TableCell>
                      <TableCell sx={{ fontSize: '11.5px', whiteSpace: 'nowrap' }}>{row.dateStr}</TableCell>
                      <TableCell sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E3A8A', whiteSpace: 'nowrap' }}>
                        {row.voucherNo}
                      </TableCell>
                      <TableCell sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>{row.particulars}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={row.voucherLabel}
                          sx={{
                            height: '20px',
                            fontSize: '10.5px',
                            fontWeight: 700,
                            bgcolor: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`,
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ fontSize: '11.5px', color: '#475569' }}>{row.modeOrDetails}</TableCell>
                      <TableCell sx={{ textAlign: 'right', fontSize: '12px', fontWeight: 700, color: row.inflowAmount > 0 ? '#166534' : '#94A3B8' }}>
                        {row.inflowAmount > 0 ? formatInr(row.inflowAmount) : '-'}
                      </TableCell>
                      <TableCell sx={{ textAlign: 'right', fontSize: '12px', fontWeight: 700, color: row.outflowAmount > 0 ? '#991B1B' : '#94A3B8' }}>
                        {row.outflowAmount > 0 ? formatInr(row.outflowAmount) : '-'}
                      </TableCell>
                      <TableCell sx={{ textAlign: 'right', fontSize: '12px', fontWeight: 700, color: row.journalAmount > 0 ? '#0369A1' : '#94A3B8' }}>
                        {row.journalAmount > 0 ? formatInr(row.journalAmount) : '-'}
                      </TableCell>
                    </TableRow>
                  );
                })}
                <TableRow sx={{ bgcolor: '#E2E8F0' }}>
                  <TableCell colSpan={6} sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12px' }}>
                    Day Book Totals ({summary.count} Vouchers):
                  </TableCell>
                  <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12px', color: '#166534' }}>
                    {formatInr(summary.totalInflow)}
                  </TableCell>
                  <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12px', color: '#991B1B' }}>
                    {formatInr(summary.totalOutflow)}
                  </TableCell>
                  <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12px', color: '#0369A1' }}>
                    {formatInr(summary.totalJournal)}
                  </TableCell>
                </TableRow>
              </>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};

export default DayBookView;
