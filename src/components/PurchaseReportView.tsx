import { useState, useEffect, useMemo, useRef, type FC } from 'react';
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
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import PictureAsPdfRoundedIcon from '@mui/icons-material/PictureAsPdfRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import * as XLSX from 'xlsx';
import html2pdf from 'html2pdf.js';
import {
  InventoryApi,
  PurchasePaymentsApi,
  type PurchaseEntryRecord,
  type PurchasePaymentRecord,
} from '../services/api';
import { getStoredSettings } from './SettingsPage';
import {
  getActiveBillingYear,
  getStandardYearOptions,
  YEAR_CHANGE_EVENT,
} from '../utils/yearContext';
import {
  formatDisplayDate,
  formatInr,
  getTodayIsoDate,
} from './wholesale/wholesaleFormatters';

const toIsoDate = (rawDate?: string | null): string => {
  if (!rawDate) return '';
  const raw = String(rawDate).trim();
  const ymd = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return raw;
};

type DateRangeFilter = 'all' | 'today' | 'week' | 'month' | 'custom';
type PaymentStatusFilter = 'ALL' | 'PAID' | 'PARTIAL' | 'PENDING';

interface PurchaseReportRow extends PurchaseEntryRecord {
  totalCases: number;
  paidAmount: number;
  balanceAmount: number;
  status: 'PAID' | 'PARTIAL' | 'PENDING';
  linkedPayments: PurchasePaymentRecord[];
}

export const PurchaseReportView: FC = () => {
  const [selectedYear, setSelectedYear] = useState<number | string>(getActiveBillingYear);
  const yearOptions = useMemo(() => getStandardYearOptions(), []);

  const [purchases, setPurchases] = useState<PurchaseEntryRecord[]>([]);
  const [payments, setPayments] = useState<PurchasePaymentRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [range, setRange] = useState<DateRangeFilter>('all');
  const [fromDate, setFromDate] = useState<string>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
  });
  const [toDate, setToDate] = useState<string>(getTodayIsoDate);
  const [selectedSupplier, setSelectedSupplier] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<PaymentStatusFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [detailsRow, setDetailsRow] = useState<PurchaseReportRow | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);

  const loadData = async (yearVal: number | string = selectedYear) => {
    setLoading(true);
    try {
      const [purchList, payList] = await Promise.all([
        InventoryApi.getPurchases(yearVal).catch(() => []),
        PurchasePaymentsApi.getAll(yearVal).catch(() => []),
      ]);
      setPurchases(Array.isArray(purchList) ? purchList : []);
      setPayments(Array.isArray(payList) ? payList : []);
    } catch (err) {
      console.error('Failed to load purchase report:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(selectedYear);
    const onYearChange = (e: any) => {
      if (e?.detail?.year) {
        setSelectedYear(e.detail.year);
        loadData(e.detail.year);
      }
    };
    const onRefresh = () => loadData(selectedYear);
    window.addEventListener(YEAR_CHANGE_EVENT, onYearChange);
    window.addEventListener('thulasi_bill_saved', onRefresh);
    window.addEventListener('thulasi_purchase_payments_updated', onRefresh);
    return () => {
      window.removeEventListener(YEAR_CHANGE_EVENT, onYearChange);
      window.removeEventListener('thulasi_bill_saved', onRefresh);
      window.removeEventListener('thulasi_purchase_payments_updated', onRefresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const supplierOptions = useMemo(() => {
    const names = Array.from(new Set(purchases.map((p) => (p.supplierName || '').trim()).filter(Boolean)));
    return names.sort((a, b) => a.localeCompare(b));
  }, [purchases]);

  const enrichedRows = useMemo<PurchaseReportRow[]>(() => {
    const payMap = new Map<string, PurchasePaymentRecord[]>();
    for (const pay of payments) {
      const pid = String(pay.purchaseId || '');
      if (!pid) continue;
      const arr = payMap.get(pid) || [];
      arr.push(pay);
      payMap.set(pid, arr);
    }

    return purchases.map((p) => {
      const pid = String(p._id || '');
      const linked = payMap.get(pid) || [];
      const totalCases = (p.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0);
      const total = Math.round((Number(p.totalAmount) || 0) * 100) / 100;
      const paid = Math.round(
        linked.reduce((s, pay) => s + (Number(pay.paymentAmount) || 0), 0) * 100
      ) / 100;
      const balance = Math.round(Math.max(0, total - paid) * 100) / 100;
      const status: PurchaseReportRow['status'] =
        total > 0 && balance <= 0.01 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING';
      return {
        ...p,
        totalCases,
        paidAmount: paid,
        balanceAmount: balance,
        status,
        linkedPayments: linked,
      };
    });
  }, [purchases, payments]);

  const filteredRows = useMemo(() => {
    const today = new Date();
    const todayIso = getTodayIsoDate();
    const day = today.getDay();
    const diffToMon = day === 0 ? 6 : day - 1;
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - diffToMon);
    const weekStartIso = weekStart.toISOString().split('T')[0];
    const monthStartIso = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];

    const term = searchTerm.trim().toLowerCase();

    return enrichedRows.filter((row) => {
      const rowIso = toIsoDate(row.date);
      if (range === 'today' && rowIso !== todayIso) return false;
      if (range === 'week' && (rowIso < weekStartIso || rowIso > todayIso)) return false;
      if (range === 'month' && (rowIso < monthStartIso || rowIso > todayIso)) return false;
      if (range === 'custom') {
        if (fromDate && rowIso < fromDate) return false;
        if (toDate && rowIso > toDate) return false;
      }

      if (selectedSupplier !== 'ALL' && (row.supplierName || '').trim() !== selectedSupplier) {
        return false;
      }
      if (statusFilter !== 'ALL' && row.status !== statusFilter) {
        return false;
      }
      if (term) {
        const matches =
          (row.purchaseNo || '').toLowerCase().includes(term) ||
          (row.supplierName || '').toLowerCase().includes(term) ||
          (row.invoiceNo || '').toLowerCase().includes(term) ||
          (row.items || []).some((it) => (it.productName || '').toLowerCase().includes(term));
        if (!matches) return false;
      }
      return true;
    });
  }, [enrichedRows, range, fromDate, toDate, selectedSupplier, statusFilter, searchTerm]);

  const totals = useMemo(() => {
    return filteredRows.reduce(
      (acc, r) => ({
        count: acc.count + 1,
        cases: acc.cases + r.totalCases,
        totalAmount: acc.totalAmount + (Number(r.totalAmount) || 0),
        paidAmount: acc.paidAmount + r.paidAmount,
        balanceAmount: acc.balanceAmount + r.balanceAmount,
      }),
      { count: 0, cases: 0, totalAmount: 0, paidAmount: 0, balanceAmount: 0 }
    );
  }, [filteredRows]);

  const handleExportExcel = () => {
    const rows = [
      [
        'S.No',
        'Purchase #',
        'Date',
        'Supplier Name',
        'Invoice #',
        'Destination',
        'Products & Amounts',
        'Total Cases',
        'Total Amount (Rs.)',
        'Paid Amount (Rs.)',
        'Balance (Rs.)',
        'Status',
      ],
      ...filteredRows.map((r, idx) => [
        idx + 1,
        r.purchaseNo,
        formatDisplayDate(r.date),
        r.supplierName,
        r.invoiceNo || '-',
        r.destination,
        (r.items || [])
          .map((it) => `${it.productName} (${it.quantity} x ${it.rate} = ${it.amount})`)
          .join('; '),
        r.totalCases,
        Number(r.totalAmount || 0),
        r.paidAmount,
        r.balanceAmount,
        r.status,
      ]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Purchase Report');
    XLSX.writeFile(wb, `Purchase_Report_${selectedYear}_${getTodayIsoDate()}.xlsx`);
  };

  const buildPrintableHtml = (rowsToPrint: PurchaseReportRow[], titleSuffix = '') => {
    const settings = getStoredSettings();
    const esc = (s: any) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const bodyRows = rowsToPrint
      .map(
        (r, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td style="font-weight:700;">${esc(r.purchaseNo)}</td>
            <td style="white-space:nowrap;">${esc(formatDisplayDate(r.date))}</td>
            <td style="font-weight:700;">${esc(r.supplierName)}</td>
            <td>${(r.items || [])
              .map(
                (it) =>
                  `<div>${esc(it.productName)} (${it.quantity} × ₹${Number(it.rate || 0).toFixed(2)} = <b>₹${Number(it.amount || 0).toFixed(2)}</b>)</div>`
              )
              .join('')}</td>
            <td style="text-align:center;">${r.totalCases}</td>
            <td style="text-align:right;font-weight:700;">${esc(formatInr(r.totalAmount || 0))}</td>
            <td style="text-align:right;color:#15803D;font-weight:700;">${esc(formatInr(r.paidAmount))}</td>
            <td style="text-align:right;color:#B91C1C;font-weight:700;">${esc(formatInr(r.balanceAmount))}</td>
            <td style="text-align:center;">${esc(r.status)}</td>
          </tr>
        `
      )
      .join('');

    const sumCases = rowsToPrint.reduce((s, r) => s + r.totalCases, 0);
    const sumTotal = rowsToPrint.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);
    const sumPaid = rowsToPrint.reduce((s, r) => s + r.paidAmount, 0);
    const sumBal = rowsToPrint.reduce((s, r) => s + r.balanceAmount, 0);

    return `
      <div style="font-family:Arial,sans-serif;font-size:10.5px;color:#0F172A;">
        <div style="border-bottom:2px solid #1E3A8A;padding-bottom:6px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:flex-end;">
          <div>
            <h2 style="margin:0;color:#1E3A8A;font-size:15px;">${esc(settings.companyName || 'THULASI CRACKERS')} — PURCHASE REPORT${esc(titleSuffix)}</h2>
            <div style="font-size:10px;color:#475569;">Year: ${esc(selectedYear)} | Generated: ${esc(formatDisplayDate(getTodayIsoDate()))}</div>
          </div>
          <div style="font-size:10px;text-align:right;">
            <div><strong>Entries:</strong> ${rowsToPrint.length} | <strong>Cases:</strong> ${sumCases}</div>
            <div><strong>Total:</strong> ${esc(formatInr(sumTotal))} | <strong>Paid:</strong> ${esc(formatInr(sumPaid))} | <strong>Balance:</strong> ${esc(formatInr(sumBal))}</div>
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:10px;">
          <thead>
            <tr style="background:#1E3A8A;color:#FFFFFF;">
              <th style="padding:4px;border:1px solid #1E3A8A;">#</th>
              <th style="padding:4px;border:1px solid #1E3A8A;">Purchase #</th>
              <th style="padding:4px;border:1px solid #1E3A8A;">Date</th>
              <th style="padding:4px;border:1px solid #1E3A8A;">Supplier</th>
              <th style="padding:4px;border:1px solid #1E3A8A;">Products & Amount</th>
              <th style="padding:4px;border:1px solid #1E3A8A;">Cases</th>
              <th style="padding:4px;border:1px solid #1E3A8A;text-align:right;">Total</th>
              <th style="padding:4px;border:1px solid #1E3A8A;text-align:right;">Paid</th>
              <th style="padding:4px;border:1px solid #1E3A8A;text-align:right;">Balance</th>
              <th style="padding:4px;border:1px solid #1E3A8A;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${bodyRows || '<tr><td colspan="10" style="text-align:center;padding:12px;">No purchase entries found.</td></tr>'}
            <tr style="background:#F1F5F9;font-weight:800;">
              <td colspan="5" style="text-align:right;padding:5px;border:1px solid #CBD5E1;">Grand Total:</td>
              <td style="text-align:center;padding:5px;border:1px solid #CBD5E1;">${sumCases}</td>
              <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;">${esc(formatInr(sumTotal))}</td>
              <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;color:#15803D;">${esc(formatInr(sumPaid))}</td>
              <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;color:#B91C1C;">${esc(formatInr(sumBal))}</td>
              <td style="padding:5px;border:1px solid #CBD5E1;"></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  };

  const handlePrintReport = () => {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    win.document.write(`
      <html>
        <head>
          <title>Purchase Report - ${selectedYear}</title>
          <style>
            @page { size: A4 portrait; margin: 10mm; }
            body { margin: 0; font-family: Arial, sans-serif; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #CBD5E1; padding: 4px; vertical-align: top; }
          </style>
        </head>
        <body>${buildPrintableHtml(filteredRows)}</body>
      </html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  const handleDownloadPdf = async (rowsToExport: PurchaseReportRow[] = filteredRows, fileLabel?: string) => {
    const container = document.createElement('div');
    container.style.width = '760px';
    container.style.padding = '12px';
    container.style.backgroundColor = '#FFFFFF';
    container.innerHTML = buildPrintableHtml(rowsToExport, fileLabel ? ` (${fileLabel})` : '');

    await html2pdf()
      .set({
        margin: [8, 8, 8, 8],
        filename: `${fileLabel || `Purchase_Report_${selectedYear}`}_${getTodayIsoDate()}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, backgroundColor: '#FFFFFF' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from(container)
      .save();
  };

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA' }}>
      {/* Summary KPI Cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5, 1fr)' },
          gap: 1.2,
          mb: 1.5,
        }}
      >
        <Box sx={{ p: 1.2, bgcolor: '#FFFFFF', border: '1px solid #9BB3CC', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
            Total Purchases
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#0F172A', mt: 0.2 }}>
            {totals.count}
          </Typography>
        </Box>
        <Box sx={{ p: 1.2, bgcolor: '#FFFFFF', border: '1px solid #9BB3CC', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
            Total Cases
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#1E40AF', mt: 0.2 }}>
            {totals.cases}
          </Typography>
        </Box>
        <Box sx={{ p: 1.2, bgcolor: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#1E40AF', textTransform: 'uppercase' }}>
            Total Purchase Amount
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#1E3A8A', mt: 0.2 }}>
            {formatInr(totals.totalAmount)}
          </Typography>
        </Box>
        <Box sx={{ p: 1.2, bgcolor: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
            Total Paid Amount
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#15803D', mt: 0.2 }}>
            {formatInr(totals.paidAmount)}
          </Typography>
        </Box>
        <Box sx={{ p: 1.2, bgcolor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#991B1B', textTransform: 'uppercase' }}>
            Balance Payable
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#B91C1C', mt: 0.2 }}>
            {formatInr(totals.balanceAmount)}
          </Typography>
        </Box>
      </Box>

      {/* Main Card */}
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #9BB3CC',
          borderRadius: '4px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          overflow: 'hidden',
        }}
      >
        {/* Top Toolbar */}
        <Box
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            px: 1.5,
            py: 0.9,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
            Purchase Report — Products, Paid & Balance Summary ({filteredRows.length})
          </Typography>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.4,
                bgcolor: '#FFFFFF',
                border: '1px solid #94A3B8',
                borderRadius: '3px',
                px: 0.7,
                height: '28px',
              }}
            >
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF' }}>Year:</Typography>
              <select
                value={selectedYear}
                onChange={(e) => {
                  const next = e.target.value === 'ALL' ? 'ALL' : Number(e.target.value);
                  setSelectedYear(next);
                  loadData(next);
                }}
                style={{ fontSize: '11.5px', fontWeight: 800, border: 'none', outline: 'none', background: 'transparent' }}
              >
                <option value="ALL">All Years</option>
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </Box>

            <Button
              size="small"
              onClick={handleExportExcel}
              startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 15 }} />}
              sx={{
                height: '28px',
                bgcolor: '#F0FDF4',
                border: '1px solid #86EFAC',
                color: '#166534',
                fontWeight: 700,
                fontSize: '11.5px',
                textTransform: 'none',
              }}
            >
              Export Excel
            </Button>
            <Button
              size="small"
              onClick={() => handleDownloadPdf()}
              startIcon={<PictureAsPdfRoundedIcon sx={{ fontSize: 15 }} />}
              sx={{
                height: '28px',
                bgcolor: '#FEF2F2',
                border: '1px solid #FCA5A5',
                color: '#B91C1C',
                fontWeight: 700,
                fontSize: '11.5px',
                textTransform: 'none',
              }}
            >
              Download PDF
            </Button>
            <Button
              size="small"
              onClick={handlePrintReport}
              startIcon={<PrintOutlinedIcon sx={{ fontSize: 15 }} />}
              sx={{
                height: '28px',
                bgcolor: '#EDF4FB',
                border: '1px solid #94A3B8',
                color: '#0F172A',
                fontWeight: 700,
                fontSize: '11.5px',
                textTransform: 'none',
              }}
            >
              Print Report
            </Button>
          </Box>
        </Box>

        {/* Filter Bar */}
        <Box
          sx={{
            px: 1.5,
            py: 0.9,
            bgcolor: '#F8FAFC',
            borderBottom: '1px solid #CBD5E1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'all', label: 'All Dates' },
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'This Week' },
                { id: 'month', label: 'This Month' },
                { id: 'custom', label: 'Custom Range' },
              ] as const
            ).map((btn) => (
              <Button
                key={btn.id}
                size="small"
                onClick={() => setRange(btn.id)}
                sx={{
                  height: '26px',
                  px: 1.1,
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'none',
                  bgcolor: range === btn.id ? '#1E3A8A' : '#FFFFFF',
                  color: range === btn.id ? '#FFFFFF' : '#334155',
                  border: '1px solid #CBD5E1',
                }}
              >
                {btn.label}
              </Button>
            ))}

            {range === 'custom' && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <input
                  type="date"
                  className="erp-input"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
                <Typography sx={{ fontSize: '11px', fontWeight: 700 }}>to</Typography>
                <input
                  type="date"
                  className="erp-input"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </Box>
            )}
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
            <select
              className="erp-input"
              value={selectedSupplier}
              onChange={(e) => setSelectedSupplier(e.target.value)}
              style={{ fontWeight: 700, minWidth: '150px' }}
            >
              <option value="ALL">All Suppliers ({supplierOptions.length})</option>
              {supplierOptions.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>

            <select
              className="erp-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PaymentStatusFilter)}
              style={{ fontWeight: 700 }}
            >
              <option value="ALL">All Status</option>
              <option value="PENDING">Pending</option>
              <option value="PARTIAL">Partial</option>
              <option value="PAID">Paid</option>
            </select>

            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                bgcolor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '3px',
                px: 0.8,
                py: 0.25,
                minWidth: '210px',
              }}
            >
              <SearchRoundedIcon sx={{ fontSize: 15, color: '#64748B' }} />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search purchase #, supplier, product..."
                style={{ border: 'none', outline: 'none', width: '100%', fontSize: '11.5px' }}
              />
              {searchTerm && (
                <IconButton size="small" onClick={() => setSearchTerm('')} sx={{ p: 0.2 }}>
                  <ClearRoundedIcon sx={{ fontSize: 14 }} />
                </IconButton>
              )}
            </Box>
          </Box>
        </Box>

        {/* Report Table */}
        <Box ref={reportRef}>
          <TableContainer sx={{ maxHeight: 'calc(100vh - 340px)' }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow>
                  <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>#</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Purchase #</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Date</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Supplier Name</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Products & Amounts</TableCell>
                  <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Cases</TableCell>
                  <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Total (₹)</TableCell>
                  <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Paid (₹)</TableCell>
                  <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Balance (₹)</TableCell>
                  <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Status</TableCell>
                  <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={11} align="center" sx={{ py: 5 }}>
                      <CircularProgress size={26} />
                    </TableCell>
                  </TableRow>
                ) : filteredRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} align="center" sx={{ py: 5, color: '#64748B', fontSize: '12.5px' }}>
                      No purchase records found for selected filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {filteredRows.map((row, idx) => (
                      <TableRow key={row._id || row.purchaseNo} hover sx={{ '& td': { fontSize: '11.5px', py: 0.7, verticalAlign: 'top' } }}>
                        <TableCell align="center">{idx + 1}</TableCell>
                        <TableCell sx={{ fontWeight: 800, color: '#1E40AF', whiteSpace: 'nowrap' }}>
                          {row.purchaseNo}
                        </TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDisplayDate(row.date)}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>
                          {row.supplierName}
                          {row.invoiceNo && (
                            <Typography sx={{ fontSize: '10px', color: '#64748B' }}>
                              Inv: {row.invoiceNo} • {row.destination}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.2 }}>
                            {(row.items || []).map((it, i) => (
                              <Typography key={`${it.productName}-${i}`} sx={{ fontSize: '11px' }}>
                                <b>{it.productName}</b> ({it.quantity} × ₹{Number(it.rate || 0).toFixed(2)}) ={' '}
                                <b style={{ color: '#1E40AF' }}>{formatInr(it.amount || 0)}</b>
                              </Typography>
                            ))}
                          </Box>
                        </TableCell>
                        <TableCell align="center" sx={{ fontWeight: 700 }}>{row.totalCases}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                          {formatInr(row.totalAmount || 0)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#15803D', whiteSpace: 'nowrap' }}>
                          {formatInr(row.paidAmount)}
                        </TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            fontWeight: 900,
                            color: row.balanceAmount <= 0.01 ? '#15803D' : '#B91C1C',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatInr(row.balanceAmount)}
                        </TableCell>
                        <TableCell align="center">
                          <Chip
                            size="small"
                            label={row.status === 'PAID' ? 'Paid' : row.status === 'PARTIAL' ? 'Partial' : 'Pending'}
                            sx={{
                              height: '20px',
                              fontSize: '10.5px',
                              fontWeight: 800,
                              bgcolor:
                                row.status === 'PAID'
                                  ? '#DCFCE7'
                                  : row.status === 'PARTIAL'
                                  ? '#FEF3C7'
                                  : '#FEE2E2',
                              color:
                                row.status === 'PAID'
                                  ? '#166534'
                                  : row.status === 'PARTIAL'
                                  ? '#92400E'
                                  : '#B91C1C',
                            }}
                          />
                        </TableCell>
                        <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                            <Tooltip title="View Details" arrow>
                              <IconButton
                                size="small"
                                onClick={() => setDetailsRow(row)}
                                sx={{
                                  p: 0.4,
                                  borderRadius: '3px',
                                  bgcolor: '#FEF3C7',
                                  border: '1px solid #F59E0B',
                                  color: '#92400E',
                                }}
                              >
                                <VisibilityRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Download PDF" arrow>
                              <IconButton
                                size="small"
                                onClick={() => handleDownloadPdf([row], row.purchaseNo)}
                                sx={{
                                  p: 0.4,
                                  borderRadius: '3px',
                                  bgcolor: '#F3E8FF',
                                  border: '1px solid #C4B5FD',
                                  color: '#6D28D9',
                                }}
                              >
                                <FileDownloadRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow sx={{ bgcolor: '#EFF6FF' }}>
                      <TableCell colSpan={5} align="right" sx={{ fontWeight: 900, fontSize: '12px' }}>
                        Grand Total ({totals.count} Entries):
                      </TableCell>
                      <TableCell align="center" sx={{ fontWeight: 900, fontSize: '12px' }}>
                        {totals.cases}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 900, fontSize: '12px', color: '#0F172A' }}>
                        {formatInr(totals.totalAmount)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 900, fontSize: '12px', color: '#15803D' }}>
                        {formatInr(totals.paidAmount)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 900, fontSize: '12px', color: '#B91C1C' }}>
                        {formatInr(totals.balanceAmount)}
                      </TableCell>
                      <TableCell colSpan={2} />
                    </TableRow>
                  </>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      </Box>

      {/* Details Modal */}
      <Dialog open={Boolean(detailsRow)} onClose={() => setDetailsRow(null)} maxWidth="md" fullWidth>
        <DialogTitle
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            py: 1,
            fontSize: '13.5px',
            fontWeight: 800,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>
            Purchase & Payment Details — {detailsRow?.purchaseNo} ({detailsRow?.supplierName})
          </span>
          {detailsRow && (
            <Chip
              size="small"
              label={detailsRow.status}
              sx={{
                fontWeight: 800,
                bgcolor: detailsRow.status === 'PAID' ? '#DCFCE7' : '#FEE2E2',
                color: detailsRow.status === 'PAID' ? '#166534' : '#B91C1C',
              }}
            />
          )}
        </DialogTitle>
        <DialogContent sx={{ p: 2, bgcolor: '#F8FAFC' }}>
          {detailsRow && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: 1,
                  p: 1,
                  bgcolor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '4px',
                }}
              >
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Date</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800 }}>{formatDisplayDate(detailsRow.date)}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Total Amount</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800 }}>{formatInr(detailsRow.totalAmount || 0)}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#15803D', fontWeight: 700 }}>Paid Amount</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#15803D' }}>{formatInr(detailsRow.paidAmount)}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#B91C1C', fontWeight: 700 }}>Balance Due</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 900, color: '#B91C1C' }}>{formatInr(detailsRow.balanceAmount)}</Typography>
                </Box>
              </Box>

              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                      <TableCell sx={{ fontWeight: 800 }}>#</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Product Name</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>Case</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>Rate (₹)</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>Amount (₹)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(detailsRow.items || []).map((it, idx) => (
                      <TableRow key={`${it.productName}-${idx}`}>
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{it.productName}</TableCell>
                        <TableCell align="right">{it.quantity}</TableCell>
                        <TableCell align="right">₹{Number(it.rate || 0).toFixed(2)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>{formatInr(it.amount || 0)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                Payments Recorded ({detailsRow.linkedPayments.length})
              </Typography>
              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#E2E8F0' }}>
                      <TableCell sx={{ fontWeight: 800 }}>Pay #</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Date</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Mode</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Ref / Notes</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>Paid (₹)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {detailsRow.linkedPayments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} align="center" sx={{ py: 2, color: '#64748B' }}>
                          No payments recorded for this purchase yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      detailsRow.linkedPayments.map((pay) => (
                        <TableRow key={pay._id}>
                          <TableCell sx={{ fontWeight: 700, color: '#1E40AF' }}>{pay.paymentNumber}</TableCell>
                          <TableCell>{formatDisplayDate(pay.paymentDate)}</TableCell>
                          <TableCell>{pay.paymentMode}</TableCell>
                          <TableCell>{[pay.transactionReferenceNumber, pay.notes].filter(Boolean).join(' • ') || '-'}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: '#15803D' }}>
                            {formatInr(pay.paymentAmount)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2, py: 1, bgcolor: '#EDF2F7', borderTop: '1px solid #CBD5E1' }}>
          {detailsRow && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<PictureAsPdfRoundedIcon sx={{ fontSize: 15 }} />}
              onClick={() => handleDownloadPdf([detailsRow], detailsRow.purchaseNo)}
              sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#B91C1C', color: '#B91C1C' }}
            >
              Download PDF
            </Button>
          )}
          <Button
            size="small"
            variant="contained"
            onClick={() => setDetailsRow(null)}
            sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#1E40AF' }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default PurchaseReportView;
