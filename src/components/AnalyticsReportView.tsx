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
  Divider,
} from '@mui/material';
import AnalyticsRoundedIcon from '@mui/icons-material/AnalyticsRounded';
import FilterAltRoundedIcon from '@mui/icons-material/FilterAltRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import CalendarTodayRoundedIcon from '@mui/icons-material/CalendarTodayRounded';
import DateRangeRoundedIcon from '@mui/icons-material/DateRangeRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import EventNoteRoundedIcon from '@mui/icons-material/EventNoteRounded';
import {
  ParticularsApi,
  InventoryApi,
  TransactionsApi,
  type PurchaseEntryRecord,
  type TransactionRecord,
} from '../services/api';
import {
  getActiveBillingYear,
  getStandardYearOptions,
  YEAR_CHANGE_EVENT,
} from '../utils/yearContext';

export type AnalyticsPeriodMode = 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';

const parseLocalDate = (raw?: string, fallback?: string): Date | null => {
  const tryParse = (val?: string): Date | null => {
    if (!val || typeof val !== 'string') return null;
    const clean = val.trim();
    if (!clean) return null;

    // DD-MM-YYYY or DD/MM/YYYY
    const dmy = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmy) {
      const d = parseInt(dmy[1], 10);
      const m = parseInt(dmy[2], 10) - 1;
      const y = parseInt(dmy[3], 10);
      const dt = new Date(y, m, d);
      return isNaN(dt.getTime()) ? null : dt;
    }

    // YYYY-MM-DD or YYYY/MM/DD
    const ymd = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (ymd) {
      const y = parseInt(ymd[1], 10);
      const m = parseInt(ymd[2], 10) - 1;
      const d = parseInt(ymd[3], 10);
      const dt = new Date(y, m, d);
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

const formatHumanDate = (d: Date): string => {
  const day = String(d.getDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
};

const getWeekBounds = (refIsoDate: string): { start: Date; end: Date } => {
  const base = parseLocalDate(refIsoDate) || new Date();
  const dayOfWeek = base.getDay(); // 0=Sun, 1=Mon...
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diffToMon);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { start, end };
};

const formatInr = (val: number): string =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const AnalyticsReportView: FC = () => {
  const now = new Date();
  const todayIso = toIsoYmd(now);
  const currentMonthIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const yearOptions = useMemo(() => getStandardYearOptions(), []);

  // Pending Filter Controls
  const [draftMode, setDraftMode] = useState<AnalyticsPeriodMode>('MONTH');
  const [draftDay, setDraftDay] = useState<string>(todayIso);
  const [draftWeekDate, setDraftWeekDate] = useState<string>(todayIso);
  const [draftMonth, setDraftMonth] = useState<string>(currentMonthIso);
  const [draftYear, setDraftYear] = useState<number | 'ALL'>(() => getActiveBillingYear());

  // Applied Filter State
  const [appliedFilter, setAppliedFilter] = useState<{
    mode: AnalyticsPeriodMode;
    day: string;
    weekDate: string;
    month: string;
    year: number | 'ALL';
  }>(() => ({
    mode: 'MONTH',
    day: todayIso,
    weekDate: todayIso,
    month: currentMonthIso,
    year: getActiveBillingYear(),
  }));

  const [activitySearch, setActivitySearch] = useState<string>('');
  const [activityModuleFilter, setActivityModuleFilter] = useState<string>('ALL');

  // Raw Dataset
  const [allBills, setAllBills] = useState<any[]>([]);
  const [allPurchases, setAllPurchases] = useState<PurchaseEntryRecord[]>([]);
  const [allTransactions, setAllTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchAllAnalyticsData = async (yearParam?: number | 'ALL') => {
    setLoading(true);
    try {
      const yr = yearParam === 'ALL' ? 'ALL' : yearParam;
      const [billsRes, purchasesRes, txRes] = await Promise.all([
        ParticularsApi.getAll(undefined, 'ALL', yr).catch(() => []),
        InventoryApi.getPurchases(yr).catch(() => []),
        TransactionsApi.getAll(undefined, yr).catch(() => []),
      ]);

      const billsArr = Array.isArray(billsRes) ? billsRes : [];
      // Exclude sample Quotations from sales/revenue analytics
      setAllBills(billsArr.filter((b) => String(b?.billType || '').toUpperCase() !== 'QUOTATION'));
      setAllPurchases(Array.isArray(purchasesRes) ? purchasesRes : []);
      setAllTransactions(Array.isArray(txRes) ? txRes : []);
    } catch (err) {
      console.error('Failed to load analytics data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Load all years once or active year; fetching ALL lets Day/Week/Month/Year switches work seamlessly across dates
    fetchAllAnalyticsData('ALL');

    const onYearChange = (e: any) => {
      if (e?.detail?.year) {
        const y = Number(e.detail.year);
        setDraftYear(y);
        setAppliedFilter((prev) => ({ ...prev, year: y }));
      }
    };
    window.addEventListener(YEAR_CHANGE_EVENT, onYearChange);
    const onBillSaved = () => fetchAllAnalyticsData('ALL');
    window.addEventListener('thulasi_bill_saved', onBillSaved);
    return () => {
      window.removeEventListener(YEAR_CHANGE_EVENT, onYearChange);
      window.removeEventListener('thulasi_bill_saved', onBillSaved);
    };
  }, []);

  const handleModeQuickSwitch = (mode: AnalyticsPeriodMode) => {
    setDraftMode(mode);
    setAppliedFilter({
      mode,
      day: draftDay,
      weekDate: draftWeekDate,
      month: draftMonth,
      year: draftYear,
    });
  };

  const handleApplyFilter = () => {
    setAppliedFilter({
      mode: draftMode,
      day: draftDay,
      weekDate: draftWeekDate,
      month: draftMonth,
      year: draftYear,
    });
  };

  const matchesAppliedPeriod = (d: Date | null): boolean => {
    if (!d) return false;
    const { mode, day, weekDate, month, year } = appliedFilter;

    if (mode === 'DAY') {
      return toIsoYmd(d) === day;
    }
    if (mode === 'WEEK') {
      const { start, end } = getWeekBounds(weekDate);
      const t = d.getTime();
      return t >= start.getTime() && t <= end.getTime();
    }
    if (mode === 'MONTH') {
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return ym === month;
    }
    // YEAR mode
    if (year === 'ALL') return true;
    return d.getFullYear() === Number(year);
  };

  // Filtered datasets
  const filteredBills = useMemo(
    () => allBills.filter((b) => matchesAppliedPeriod(parseLocalDate(b.date, b.createdAt))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allBills, appliedFilter]
  );

  const filteredPurchases = useMemo(
    () => allPurchases.filter((p) => matchesAppliedPeriod(parseLocalDate(p.date, p.createdAt))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allPurchases, appliedFilter]
  );

  const filteredTransactions = useMemo(
    () => allTransactions.filter((t) => matchesAppliedPeriod(parseLocalDate(t.date, t.createdAt))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allTransactions, appliedFilter]
  );

  // Categorized Metrics
  const metrics = useMemo(() => {
    let estimateCount = 0;
    let estimateTotal = 0;
    let wholesaleCount = 0;
    let wholesaleTotal = 0;
    let wholesaleCases = 0;
    let gstCount = 0;
    let gstTotal = 0;
    let gstTaxTotal = 0;
    let totalDiscount = 0;
    let totalPacking = 0;
    let paidTotal = 0;

    for (const b of filteredBills) {
      const amt = parseFloat(String(b.total || b.netAmount || b.amount || '0').replace(/,/g, '')) || 0;
      const disc = parseFloat(String(b.discount || '0').replace(/,/g, '')) || 0;
      const pack = parseFloat(String(b.packing || '0').replace(/,/g, '')) || 0;
      const paid = parseFloat(String(b.paidAmount || '0').replace(/,/g, '')) || 0;
      totalDiscount += disc;
      totalPacking += pack;
      paidTotal += b.paymentStatus === 'PAID' && paid === 0 ? amt : paid;

      const bType = String(b.billType || '').toUpperCase();
      const isGst = bType === 'GST' || String(b.billNo || '').toUpperCase().startsWith('GST');
      const isWholesale = bType === 'WHOLESALE';

      if (isGst) {
        gstCount++;
        gstTotal += amt;
        const taxVal =
          (parseFloat(String(b.cgstTotal || '0')) || 0) +
          (parseFloat(String(b.sgstTotal || '0')) || 0) +
          (parseFloat(String(b.igstTotal || '0')) || 0);
        gstTaxTotal += taxVal;
      } else if (isWholesale) {
        wholesaleCount++;
        wholesaleTotal += amt;
        const cases =
          parseFloat(String(b.caseCount || '0')) ||
          (Array.isArray(b.products)
            ? b.products.reduce((s: number, p: any) => s + (parseFloat(String(p.quantity || '0')) || 0), 0)
            : 0);
        wholesaleCases += cases;
      } else {
        estimateCount++;
        estimateTotal += amt;
      }
    }

    const totalSales = estimateTotal + wholesaleTotal + gstTotal;
    const totalBillsCount = estimateCount + wholesaleCount + gstCount;

    const purchaseCount = filteredPurchases.length;
    const purchaseTotal = filteredPurchases.reduce((s, p) => s + (Number(p.totalAmount) || 0), 0);

    let cashIn = 0;
    let cashInCount = 0;
    let cashOut = 0;
    let cashOutCount = 0;
    let journalTotal = 0;
    let journalCount = 0;

    for (const tx of filteredTransactions) {
      const amt = Number(tx.amount) || 0;
      if (tx.entryType === 'JOURNAL') {
        journalCount++;
        journalTotal += amt;
      } else if (tx.cashType === 'PAYMENT') {
        cashOutCount++;
        cashOut += amt;
      } else {
        cashInCount++;
        cashIn += amt;
      }
    }

    return {
      estimateCount,
      estimateTotal,
      wholesaleCount,
      wholesaleTotal,
      wholesaleCases,
      gstCount,
      gstTotal,
      gstTaxTotal,
      totalSales,
      totalBillsCount,
      totalDiscount,
      totalPacking,
      paidTotal,
      purchaseCount,
      purchaseTotal,
      cashIn,
      cashInCount,
      cashOut,
      cashOutCount,
      netCash: cashIn - cashOut,
      journalTotal,
      journalCount,
      debitBillsTotal: wholesaleTotal + gstTotal,
      creditTotal: estimateTotal + cashIn + journalTotal,
      netDebitMinusCredit: (wholesaleTotal + gstTotal) - (estimateTotal + cashIn + journalTotal),
      netSalesMinusPurchase: totalSales - purchaseTotal,
    };
  }, [filteredBills, filteredPurchases, filteredTransactions]);

  // Period Breakdown Rows (Day / Week / Month / Year)
  const breakdownRows = useMemo(() => {
    interface Bucket {
      key: string;
      label: string;
      sortVal: number;
      estimate: number;
      wholesale: number;
      gst: number;
      totalSales: number;
      billCount: number;
      purchase: number;
      cashIn: number;
      cashOut: number;
      journal: number;
    }

    const map = new Map<string, Bucket>();

    const getBucketMeta = (d: Date): { key: string; label: string; sortVal: number } => {
      if (appliedFilter.mode === 'DAY') {
        const k = toIsoYmd(d);
        return { key: k, label: formatHumanDate(d), sortVal: d.getTime() };
      }
      if (appliedFilter.mode === 'WEEK' || appliedFilter.mode === 'MONTH') {
        const k = toIsoYmd(d);
        const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
        return { key: k, label: `${formatHumanDate(d)} (${weekday})`, sortVal: d.getTime() };
      }
      // YEAR mode
      if (appliedFilter.year === 'ALL') {
        const y = d.getFullYear();
        return { key: String(y), label: `Year ${y}`, sortVal: y };
      }
      const m = d.getMonth();
      const k = `${d.getFullYear()}-${String(m + 1).padStart(2, '0')}`;
      return { key: k, label: `${MONTH_NAMES[m]} ${d.getFullYear()}`, sortVal: m };
    };

    const ensureBucket = (d: Date): Bucket => {
      const meta = getBucketMeta(d);
      let existing = map.get(meta.key);
      if (!existing) {
        existing = {
          key: meta.key,
          label: meta.label,
          sortVal: meta.sortVal,
          estimate: 0,
          wholesale: 0,
          gst: 0,
          totalSales: 0,
          billCount: 0,
          purchase: 0,
          cashIn: 0,
          cashOut: 0,
          journal: 0,
        };
        map.set(meta.key, existing);
      }
      return existing;
    };

    // Pre-seed full 7 days for WEEK or 12 months for specific YEAR
    if (appliedFilter.mode === 'WEEK') {
      const { start } = getWeekBounds(appliedFilter.weekDate);
      for (let i = 0; i < 7; i++) {
        ensureBucket(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      }
    } else if (appliedFilter.mode === 'YEAR' && appliedFilter.year !== 'ALL') {
      const y = Number(appliedFilter.year);
      for (let m = 0; m < 12; m++) {
        ensureBucket(new Date(y, m, 1));
      }
    }

    for (const b of filteredBills) {
      const dt = parseLocalDate(b.date, b.createdAt);
      if (!dt) continue;
      const bucket = ensureBucket(dt);
      const amt = parseFloat(String(b.total || b.netAmount || b.amount || '0').replace(/,/g, '')) || 0;
      const bType = String(b.billType || '').toUpperCase();
      if (bType === 'GST' || String(b.billNo || '').toUpperCase().startsWith('GST')) {
        bucket.gst += amt;
      } else if (bType === 'WHOLESALE') {
        bucket.wholesale += amt;
      } else {
        bucket.estimate += amt;
      }
      bucket.totalSales += amt;
      bucket.billCount += 1;
    }

    for (const p of filteredPurchases) {
      const dt = parseLocalDate(p.date, p.createdAt);
      if (!dt) continue;
      ensureBucket(dt).purchase += Number(p.totalAmount) || 0;
    }

    for (const tx of filteredTransactions) {
      const dt = parseLocalDate(tx.date, tx.createdAt);
      if (!dt) continue;
      const bucket = ensureBucket(dt);
      const amt = Number(tx.amount) || 0;
      if (tx.entryType === 'JOURNAL') bucket.journal += amt;
      else if (tx.cashType === 'PAYMENT') bucket.cashOut += amt;
      else bucket.cashIn += amt;
    }

    return Array.from(map.values()).sort((a, b) => a.sortVal - b.sortVal);
  }, [filteredBills, filteredPurchases, filteredTransactions, appliedFilter]);

  // Top Customers & Top Products for Selected Period
  const topCustomers = useMemo(() => {
    const map = new Map<string, { name: string; bills: number; total: number }>();
    for (const b of filteredBills) {
      const name = String(b.customerName || 'Cash Customer').trim();
      const key = name.toLowerCase();
      const amt = parseFloat(String(b.total || b.netAmount || b.amount || '0').replace(/,/g, '')) || 0;
      const prev = map.get(key) || { name, bills: 0, total: 0 };
      prev.bills += 1;
      prev.total += amt;
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total).slice(0, 10);
  }, [filteredBills]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const b of filteredBills) {
      if (!Array.isArray(b.products)) continue;
      for (const p of b.products) {
        const name = String(p.particular || p.name || '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        const q = parseFloat(String(p.quantity || '0')) || 0;
        const r = parseFloat(String(p.rate || '0')) || 0;
        const amt = parseFloat(String(p.amount || '0').replace(/,/g, '')) || q * r;
        const prev = map.get(key) || { name, qty: 0, revenue: 0 };
        prev.qty += q;
        prev.revenue += amt;
        map.set(key, prev);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  }, [filteredBills]);

  // Unified Whole-Report Activity Feed
  const unifiedActivities = useMemo(() => {
    const rows: Array<{
      id: string;
      module: 'Estimate' | 'Wholesale' | 'Sales Invoice' | 'Purchase Entry' | 'Cash In' | 'Cash Out' | 'Journal Entry';
      refNo: string;
      dateStr: string;
      timestamp: number;
      party: string;
      details: string;
      amount: number;
    }> = [];

    for (const b of filteredBills) {
      const dt = parseLocalDate(b.date, b.createdAt);
      const bType = String(b.billType || '').toUpperCase();
      const module =
        bType === 'GST' || String(b.billNo || '').toUpperCase().startsWith('GST')
          ? 'Sales Invoice'
          : bType === 'WHOLESALE'
          ? 'Wholesale'
          : 'Estimate';
      const amt = parseFloat(String(b.total || b.netAmount || b.amount || '0').replace(/,/g, '')) || 0;
      const itemCount = Array.isArray(b.products) ? b.products.length : 0;
      rows.push({
        id: `bill-${b._id || b.id || b.billNo}`,
        module,
        refNo: `#${b.billNo || '-'}`,
        dateStr: dt ? formatHumanDate(dt) : b.date || '-',
        timestamp: dt ? dt.getTime() : 0,
        party: b.customerName || 'Cash',
        details: `${itemCount} items${b.paymentMode ? ` • ${b.paymentMode}` : ''}`,
        amount: amt,
      });
    }

    for (const p of filteredPurchases) {
      const dt = parseLocalDate(p.date, p.createdAt);
      rows.push({
        id: `pur-${p._id || p.purchaseNo}`,
        module: 'Purchase Entry',
        refNo: p.purchaseNo,
        dateStr: dt ? formatHumanDate(dt) : p.date || '-',
        timestamp: dt ? dt.getTime() : 0,
        party: p.supplierName || '-',
        details: `${p.items?.length || 0} items • ${p.destination}`,
        amount: Number(p.totalAmount) || 0,
      });
    }

    for (const tx of filteredTransactions) {
      const dt = parseLocalDate(tx.date, tx.createdAt);
      const module =
        tx.entryType === 'JOURNAL'
          ? 'Journal Entry'
          : tx.cashType === 'PAYMENT'
          ? 'Cash Out'
          : 'Cash In';
      const party =
        tx.entryType === 'JOURNAL'
          ? `${tx.debitAccount} → ${tx.creditAccount}`
          : tx.partyName || '-';
      rows.push({
        id: `tx-${tx._id || tx.voucherNo}`,
        module,
        refNo: tx.voucherNo,
        dateStr: dt ? formatHumanDate(dt) : tx.date || '-',
        timestamp: dt ? dt.getTime() : 0,
        party,
        details: tx.narration || tx.paymentMode || '-',
        amount: Number(tx.amount) || 0,
      });
    }

    return rows
      .filter((r) => {
        if (activityModuleFilter !== 'ALL' && r.module !== activityModuleFilter) return false;
        if (activitySearch.trim()) {
          const term = activitySearch.toLowerCase().trim();
          return (
            r.refNo.toLowerCase().includes(term) ||
            r.party.toLowerCase().includes(term) ||
            r.module.toLowerCase().includes(term) ||
            r.details.toLowerCase().includes(term)
          );
        }
        return true;
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [filteredBills, filteredPurchases, filteredTransactions, activityModuleFilter, activitySearch]);

  const activePeriodDescription = useMemo(() => {
    const { mode, day, weekDate, month, year } = appliedFilter;
    if (mode === 'DAY') {
      const d = parseLocalDate(day);
      return `Day: ${d ? formatHumanDate(d) : day}`;
    }
    if (mode === 'WEEK') {
      const { start, end } = getWeekBounds(weekDate);
      return `Week: ${formatHumanDate(start)} – ${formatHumanDate(end)}`;
    }
    if (mode === 'MONTH') {
      const [y, m] = month.split('-');
      const mIdx = (parseInt(m, 10) || 1) - 1;
      return `Month: ${MONTH_NAMES[mIdx] || m} ${y}`;
    }
    return year === 'ALL' ? 'Year: All Years' : `Year: ${year}`;
  }, [appliedFilter]);

  const handleExportAnalyticsCsv = () => {
    const lines: string[] = [];
    lines.push([`"THULASI CRACKERS - ANALYTICS REPORT"`, `"${activePeriodDescription}"`].join(','));
    lines.push('');
    lines.push(['"Period"', '"Bills"', '"Estimate (Rs.)"', '"Wholesale (Rs.)"', '"Sales Invoice GST (Rs.)"', '"Total Sales (Rs.)"', '"Purchase (Rs.)"', '"Cash In (Rs.)"', '"Cash Out (Rs.)"', '"Journal (Rs.)"'].join(','));

    breakdownRows.forEach((r) => {
      lines.push(
        [
          `"${r.label}"`,
          r.billCount,
          r.estimate.toFixed(2),
          r.wholesale.toFixed(2),
          r.gst.toFixed(2),
          r.totalSales.toFixed(2),
          r.purchase.toFixed(2),
          r.cashIn.toFixed(2),
          r.cashOut.toFixed(2),
          r.journal.toFixed(2),
        ].join(',')
      );
    });

    lines.push(
      [
        '"TOTAL"',
        metrics.totalBillsCount,
        metrics.estimateTotal.toFixed(2),
        metrics.wholesaleTotal.toFixed(2),
        metrics.gstTotal.toFixed(2),
        metrics.totalSales.toFixed(2),
        metrics.purchaseTotal.toFixed(2),
        metrics.cashIn.toFixed(2),
        metrics.cashOut.toFixed(2),
        metrics.journalTotal.toFixed(2),
      ].join(',')
    );

    const csv = lines.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Thulasi_Analytics_${appliedFilter.mode}_${toIsoYmd(new Date())}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const getModuleChipStyle = (mod: string) => {
    switch (mod) {
      case 'Estimate':
        return { bgcolor: '#DCFCE7', color: '#166534' };
      case 'Wholesale':
        return { bgcolor: '#F3E8FF', color: '#6D28D9' };
      case 'Sales Invoice':
        return { bgcolor: '#E0E7FF', color: '#3730A3' };
      case 'Purchase Entry':
        return { bgcolor: '#FEF3C7', color: '#92400E' };
      case 'Cash In':
        return { bgcolor: '#D1FAE5', color: '#065F46' };
      case 'Cash Out':
        return { bgcolor: '#FEE2E2', color: '#991B1B' };
      case 'Journal Entry':
        return { bgcolor: '#EDE9FE', color: '#5B21B6' };
      default:
        return { bgcolor: '#F1F5F9', color: '#334155' };
    }
  };

  return (
    <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {/* Filter Controls Bar (Day / Week / Month / Year) */}
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #B0C4DE',
          borderRadius: '4px',
          p: 1.2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1.2,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#1E3A8A', display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <AnalyticsRoundedIcon sx={{ fontSize: 17 }} />
            Period Filter:
          </Typography>

          {/* Day / Week / Month / Year Mode Pills */}
          <Box sx={{ display: 'inline-flex', bgcolor: '#EDF4FB', border: '1px solid #B0C4DE', borderRadius: '4px', p: 0.3, gap: 0.3 }}>
            {(
              [
                { id: 'DAY', label: 'Day', icon: <CalendarTodayRoundedIcon sx={{ fontSize: 13 }} /> },
                { id: 'WEEK', label: 'Week', icon: <DateRangeRoundedIcon sx={{ fontSize: 13 }} /> },
                { id: 'MONTH', label: 'Month', icon: <CalendarMonthRoundedIcon sx={{ fontSize: 13 }} /> },
                { id: 'YEAR', label: 'Year', icon: <EventNoteRoundedIcon sx={{ fontSize: 13 }} /> },
              ] as const
            ).map((opt) => {
              const active = draftMode === opt.id;
              return (
                <Button
                  key={opt.id}
                  size="small"
                  startIcon={opt.icon}
                  onClick={() => handleModeQuickSwitch(opt.id)}
                  sx={{
                    height: '26px',
                    px: 1.2,
                    fontSize: '11.5px',
                    fontWeight: active ? 800 : 600,
                    textTransform: 'none',
                    borderRadius: '3px',
                    bgcolor: active ? '#1E40AF' : 'transparent',
                    color: active ? '#FFFFFF' : '#1E293B',
                    '&:hover': { bgcolor: active ? '#1E3A8A' : '#DCEBFA' },
                  }}
                >
                  {opt.label}
                </Button>
              );
            })}
          </Box>

          {/* Dynamic Picker for Selected Period */}
          {draftMode === 'DAY' && (
            <input
              type="date"
              className="erp-input"
              value={draftDay}
              onChange={(e) => setDraftDay(e.target.value)}
              style={{ height: '28px', fontWeight: 700 }}
            />
          )}

          {draftMode === 'WEEK' && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
              <input
                type="date"
                className="erp-input"
                value={draftWeekDate}
                onChange={(e) => setDraftWeekDate(e.target.value)}
                style={{ height: '28px', fontWeight: 700 }}
              />
              <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#475569' }}>
                ({(() => {
                  const { start, end } = getWeekBounds(draftWeekDate);
                  return `${formatHumanDate(start)} – ${formatHumanDate(end)}`;
                })()})
              </Typography>
            </Box>
          )}

          {draftMode === 'MONTH' && (
            <input
              type="month"
              className="erp-input"
              value={draftMonth}
              onChange={(e) => setDraftMonth(e.target.value)}
              style={{ height: '28px', fontWeight: 700 }}
            />
          )}

          {draftMode === 'YEAR' && (
            <select
              className="erp-input"
              value={draftYear}
              onChange={(e) => setDraftYear(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              style={{ height: '28px', fontWeight: 700 }}
            >
              <option value="ALL">All Years</option>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}

          <Button
            size="small"
            variant="contained"
            startIcon={<FilterAltRoundedIcon sx={{ fontSize: 15 }} />}
            onClick={handleApplyFilter}
            sx={{
              height: '28px',
              bgcolor: '#059669',
              fontSize: '11.5px',
              fontWeight: 700,
              textTransform: 'none',
              px: 1.5,
              borderRadius: '3px',
              '&:hover': { bgcolor: '#047857' },
            }}
          >
            Apply Filter
          </Button>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
          <Chip
            size="small"
            label={activePeriodDescription}
            sx={{ bgcolor: '#EFF6FF', color: '#1E40AF', border: '1px solid #93C5FD', fontWeight: 800, fontSize: '11px' }}
          />
          <Button
            size="small"
            startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 14 }} />}
            onClick={handleExportAnalyticsCsv}
            sx={{
              height: '26px',
              bgcolor: '#EDF4FB',
              border: '1px solid #94A3B8',
              color: '#0F172A',
              fontSize: '11.5px',
              fontWeight: 700,
              textTransform: 'none',
            }}
          >
            Export CSV
          </Button>
          <Button
            size="small"
            startIcon={<RefreshRoundedIcon sx={{ fontSize: 14 }} />}
            onClick={() => fetchAllAnalyticsData('ALL')}
            sx={{
              height: '26px',
              bgcolor: '#EDF4FB',
              border: '1px solid #94A3B8',
              color: '#0F172A',
              fontSize: '11.5px',
              fontWeight: 700,
              textTransform: 'none',
            }}
          >
            Refresh
          </Button>
        </Box>
      </Box>

      {loading ? (
        <Box sx={{ py: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
          <CircularProgress size={26} sx={{ color: '#1E40AF' }} />
          <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#475569' }}>
            Loading Whole Analytics Report...
          </Typography>
        </Box>
      ) : (
        <>
          {/* Whole Business Summary KPI Cards */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
              gap: 1.2,
            }}
          >
            {/* Card 1: Bills Debit (Whole Sale + Sales Invoice) */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #93C5FD', borderLeft: '4px solid #1E40AF', borderRadius: '4px', p: 1.3 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Whole Sale / Tax — Debit (Dr)
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#1E3A8A', my: 0.3 }}>
                {formatInr(metrics.debitBillsTotal)}
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                Total Sales: {formatInr(metrics.totalSales)} ({metrics.totalBillsCount} Bills)
              </Typography>
            </Box>

            {/* Card 2: Estimate Sales (Credit) */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #86EFAC', borderLeft: '4px solid #16A34A', borderRadius: '4px', p: 1.3 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Estimate Sales (Credit)
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#166534', my: 0.3 }}>
                {formatInr(metrics.estimateTotal)} Cr
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                {metrics.estimateCount} Estimate Bills
              </Typography>
            </Box>

            {/* Card 3: Wholesale Sales */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #DDD6FE', borderLeft: '4px solid #7C3AED', borderRadius: '4px', p: 1.3 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Wholesale Sales
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#6D28D9', my: 0.3 }}>
                {formatInr(metrics.wholesaleTotal)}
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                {metrics.wholesaleCount} Bills • {metrics.wholesaleCases} Cases
              </Typography>
            </Box>

            {/* Card 4: Sales Invoice (GST) */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #C7D2FE', borderLeft: '4px solid #4338CA', borderRadius: '4px', p: 1.3 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Sales Invoice (GST)
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#3730A3', my: 0.3 }}>
                {formatInr(metrics.gstTotal)}
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                {metrics.gstCount} Invoices • GST Tax: {formatInr(metrics.gstTaxTotal)}
              </Typography>
            </Box>

            {/* Card 5: Purchase Entry */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #FDE68A', borderLeft: '4px solid #D97706', borderRadius: '4px', p: 1.3 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Purchase Entry
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#B45309', my: 0.3 }}>
                {formatInr(metrics.purchaseTotal)}
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                {metrics.purchaseCount} Purchase Entries
              </Typography>
            </Box>

            {/* Card 6: Cash Entry (Credit) */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #A7F3D0', borderLeft: '4px solid #059669', borderRadius: '4px', p: 1.3 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Cash Entry (Cr In / Dr Out)
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#047857', my: 0.3 }}>
                {formatInr(metrics.cashIn)} Cr
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                In: {formatInr(metrics.cashIn)} ({metrics.cashInCount}) • Out: {formatInr(metrics.cashOut)} ({metrics.cashOutCount})
              </Typography>
            </Box>

            {/* Card 7: Journal Entry (Credit) */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #E9D5FF', borderLeft: '4px solid #9333EA', borderRadius: '4px', p: 1.3 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Journal Entry (Credit)
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#7E22CE', my: 0.3 }}>
                {formatInr(metrics.journalTotal)} Cr
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                {metrics.journalCount} Journal Vouchers
              </Typography>
            </Box>

            {/* Card 8: Credit Calculated & Net Balance (Debit - Credit) */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderLeft: '4px solid #0F172A', borderRadius: '4px', p: 1.3 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Balance (Debit − Credit)
              </Typography>
              <Typography
                sx={{
                  fontSize: '19px',
                  fontWeight: 900,
                  color: metrics.netDebitMinusCredit >= 0 ? '#991B1B' : '#047857',
                  my: 0.3,
                }}
              >
                {formatInr(Math.abs(metrics.netDebitMinusCredit))} {metrics.netDebitMinusCredit >= 0 ? 'Dr' : 'Cr'}
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                Total Credit: {formatInr(metrics.creditTotal)} • Net (Sales−Pur): {formatInr(metrics.netSalesMinusPurchase)}
              </Typography>
            </Box>
          </Box>

          {/* Period-wise Breakdown Table */}
          <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #B0C4DE', borderRadius: '4px', overflow: 'hidden' }}>
            <Box sx={{ px: 1.5, py: 0.8, bgcolor: '#EDF4FB', borderBottom: '1px solid #B0C4DE', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#1E3A8A' }}>
                {appliedFilter.mode === 'DAY'
                  ? 'Day Summary Breakdown'
                  : appliedFilter.mode === 'WEEK'
                  ? 'Week Breakdown (Day by Day)'
                  : appliedFilter.mode === 'MONTH'
                  ? 'Month Breakdown (Date by Date)'
                  : appliedFilter.year === 'ALL'
                  ? 'All Years Breakdown'
                  : `Year ${appliedFilter.year} Breakdown (Month by Month)`}
              </Typography>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                {breakdownRows.length} {breakdownRows.length === 1 ? 'period' : 'periods'}
              </Typography>
            </Box>

            <TableContainer sx={{ maxHeight: '340px' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Period</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Bills</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Estimate</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Wholesale</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Sales Invoice</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 800, color: '#1E3A8A' }}>Total Sales</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700, color: '#B45309' }}>Purchase</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700, color: '#047857' }}>Cash In</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700, color: '#DC2626' }}>Cash Out</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700, color: '#6D28D9' }}>Journal</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {breakdownRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} align="center" sx={{ py: 3, color: '#64748B', fontSize: '12.5px' }}>
                        No records found for {activePeriodDescription}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {breakdownRows.map((row) => (
                        <TableRow key={row.key} hover>
                          <TableCell sx={{ fontWeight: 700, fontSize: '12px' }}>{row.label}</TableCell>
                          <TableCell align="center" sx={{ fontSize: '12px' }}>{row.billCount}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '12px' }}>{formatInr(row.estimate)}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '12px' }}>{formatInr(row.wholesale)}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '12px' }}>{formatInr(row.gst)}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, fontSize: '12px', color: '#1E3A8A' }}>
                            {formatInr(row.totalSales)}
                          </TableCell>
                          <TableCell align="right" sx={{ fontSize: '12px', color: '#B45309' }}>{formatInr(row.purchase)}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '12px', color: '#047857' }}>{formatInr(row.cashIn)}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '12px', color: '#DC2626' }}>{formatInr(row.cashOut)}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '12px', color: '#6D28D9' }}>{formatInr(row.journal)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow sx={{ bgcolor: '#EFF6FF' }}>
                        <TableCell sx={{ fontWeight: 900, fontSize: '12px', color: '#0F172A' }}>TOTAL</TableCell>
                        <TableCell align="center" sx={{ fontWeight: 800 }}>{metrics.totalBillsCount}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>{formatInr(metrics.estimateTotal)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>{formatInr(metrics.wholesaleTotal)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>{formatInr(metrics.gstTotal)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 900, color: '#1E3A8A' }}>{formatInr(metrics.totalSales)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#B45309' }}>{formatInr(metrics.purchaseTotal)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#047857' }}>{formatInr(metrics.cashIn)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#DC2626' }}>{formatInr(metrics.cashOut)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#6D28D9' }}>{formatInr(metrics.journalTotal)}</TableCell>
                      </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>

          {/* Top Customers & Top Products */}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1.2 }}>
            {/* Top Customers */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #B0C4DE', borderRadius: '4px', overflow: 'hidden' }}>
              <Box sx={{ px: 1.5, py: 0.7, bgcolor: '#EDF4FB', borderBottom: '1px solid #B0C4DE' }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#1E3A8A' }}>
                  Top Customers ({activePeriodDescription})
                </Typography>
              </Box>
              <TableContainer sx={{ maxHeight: '260px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '40px' }}>#</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Customer Name</TableCell>
                      <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Bills</TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Amount</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {topCustomers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} align="center" sx={{ py: 2.5, color: '#64748B' }}>
                          No customer sales in this period.
                        </TableCell>
                      </TableRow>
                    ) : (
                      topCustomers.map((c, idx) => (
                        <TableRow key={c.name} hover>
                          <TableCell>{idx + 1}</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>{c.name}</TableCell>
                          <TableCell align="center">{c.bills}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: '#1E40AF' }}>{formatInr(c.total)}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {/* Top Products */}
            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #B0C4DE', borderRadius: '4px', overflow: 'hidden' }}>
              <Box sx={{ px: 1.5, py: 0.7, bgcolor: '#EDF4FB', borderBottom: '1px solid #B0C4DE' }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#1E3A8A' }}>
                  Top Selling Products ({activePeriodDescription})
                </Typography>
              </Box>
              <TableContainer sx={{ maxHeight: '260px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '40px' }}>#</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Product Name</TableCell>
                      <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Qty / Case</TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Revenue</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {topProducts.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} align="center" sx={{ py: 2.5, color: '#64748B' }}>
                          No product sales in this period.
                        </TableCell>
                      </TableRow>
                    ) : (
                      topProducts.map((p, idx) => (
                        <TableRow key={p.name} hover>
                          <TableCell>{idx + 1}</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>{p.name}</TableCell>
                          <TableCell align="center">{p.qty}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: '#047857' }}>{formatInr(p.revenue)}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          </Box>

          <Divider />

          {/* Unified Whole-Report Activity Register */}
          <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #B0C4DE', borderRadius: '4px', overflow: 'hidden' }}>
            <Box
              sx={{
                px: 1.5,
                py: 0.8,
                bgcolor: '#EDF4FB',
                borderBottom: '1px solid #B0C4DE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 1,
              }}
            >
              <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#1E3A8A' }}>
                Complete Activity Ledger ({unifiedActivities.length} entries)
              </Typography>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Search bill #, voucher #, party..."
                  value={activitySearch}
                  onChange={(e) => setActivitySearch(e.target.value)}
                  style={{ width: '210px', height: '26px' }}
                />
                <select
                  className="erp-input"
                  value={activityModuleFilter}
                  onChange={(e) => setActivityModuleFilter(e.target.value)}
                  style={{ height: '26px', fontWeight: 600 }}
                >
                  <option value="ALL">All Modules</option>
                  <option value="Estimate">Estimate</option>
                  <option value="Wholesale">Wholesale</option>
                  <option value="Sales Invoice">Sales Invoice</option>
                  <option value="Purchase Entry">Purchase Entry</option>
                  <option value="Cash In">Cash In</option>
                  <option value="Cash Out">Cash Out</option>
                  <option value="Journal Entry">Journal Entry</option>
                </select>
              </Box>
            </Box>

            <TableContainer sx={{ maxHeight: '360px' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Type</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Ref / Bill #</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Date</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Party / Account</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Details</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {unifiedActivities.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} align="center" sx={{ py: 3, color: '#64748B' }}>
                        No transactions or bills match the selected filter.
                      </TableCell>
                    </TableRow>
                  ) : (
                    unifiedActivities.map((item) => {
                      const chipStyle = getModuleChipStyle(item.module);
                      return (
                        <TableRow key={item.id} hover>
                          <TableCell>
                            <Chip
                              size="small"
                              label={item.module}
                              sx={{
                                height: '20px',
                                fontSize: '10.5px',
                                fontWeight: 700,
                                bgcolor: chipStyle.bgcolor,
                                color: chipStyle.color,
                              }}
                            />
                          </TableCell>
                          <TableCell sx={{ fontWeight: 700, color: '#1E40AF' }}>{item.refNo}</TableCell>
                          <TableCell>{item.dateStr}</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>{item.party}</TableCell>
                          <TableCell sx={{ color: '#475569', fontSize: '11.5px' }}>{item.details}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: '#0F172A' }}>
                            {formatInr(item.amount)}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        </>
      )}
    </Box>
  );
};
