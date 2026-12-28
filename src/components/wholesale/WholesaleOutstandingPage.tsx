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
  IconButton,
  Tooltip,
  Snackbar,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import * as XLSX from 'xlsx';
// @ts-ignore
import html2pdf from 'html2pdf.js';
import {
  WholesaleCustomersApi,
  WholesaleLedgerApi,
  type WholesaleCustomerLedgerResponse,
  type WholesaleCustomerRecord,
  type WholesaleOutstandingSummaryResponse,
} from '../../services/api';
import { type WholesaleModuleTab } from './WholesaleSubNavBar';
import {
  formatDisplayDate,
  formatInr,
  getBalanceMeta,
  getTodayIsoDate,
} from './wholesaleFormatters';
import { getStoredSettings } from '../SettingsPage';

interface WholesaleOutstandingPageProps {
  onNavigateModule?: (tab: WholesaleModuleTab) => void;
  onViewCustomerLedger?: (customerId: string) => void;
  onReceivePayment?: (customerId: string) => void;
}

export const WholesaleOutstandingPage: FC<WholesaleOutstandingPageProps> = ({
  onViewCustomerLedger,
  onReceivePayment,
}) => {
  const [data, setData] = useState<WholesaleOutstandingSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DEBIT' | 'SETTLED' | 'CREDIT'>('ALL');
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  // View Modal & Direct Download State
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [loadingView, setLoadingView] = useState(false);
  const [viewLedgerData, setViewLedgerData] = useState<WholesaleCustomerLedgerResponse | null>(null);
  const [selectedViewCustomer, setSelectedViewCustomer] = useState<WholesaleCustomerRecord | null>(null);
  const [downloadingCustomerId, setDownloadingCustomerId] = useState<string | null>(null);

  const loadSummary = async () => {
    setLoading(true);
    try {
      const res = await WholesaleCustomersApi.getOutstandingSummary();
      setData(res);
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to load wholesale outstanding summary.',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
    const onRefresh = () => loadSummary();
    window.addEventListener('thulasi_wholesale_customers_updated', onRefresh);
    window.addEventListener('thulasi_wholesale_ledger_updated', onRefresh);
    return () => {
      window.removeEventListener('thulasi_wholesale_customers_updated', onRefresh);
      window.removeEventListener('thulasi_wholesale_ledger_updated', onRefresh);
    };
  }, []);

  const filteredCustomers = useMemo(() => {
    const list: WholesaleCustomerRecord[] = data?.customers || [];
    return list.filter((c) => {
      if (statusFilter !== 'ALL' && c.balanceStatus !== statusFilter) return false;
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const match =
          (c.customerName || '').toLowerCase().includes(term) ||
          (c.companyName || '').toLowerCase().includes(term) ||
          (c.mobileNumber || '').toLowerCase().includes(term) ||
          (c.city || '').toLowerCase().includes(term);
        if (!match) return false;
      }
      return true;
    });
  }, [data, statusFilter, searchTerm]);

  const handleExportExcel = () => {
    if (!filteredCustomers.length) return;
    const rows = [
      ['WHOLESALE CUSTOMER OUTSTANDING REPORT', `Date: ${formatDisplayDate(getTodayIsoDate())}`],
      [],
      [
        'Code',
        'Customer Name',
        'Company Name',
        'Mobile',
        'City',
        'Opening Balance',
        'Opening Type',
        'Total Wholesale Bills',
        'Total Payments',
        'Outstanding Balance',
        'Balance Status',
      ],
      ...filteredCustomers.map((c) => [
        c.idCode || '',
        c.customerName,
        c.companyName || '',
        c.mobileNumber,
        c.city,
        c.openingBalance,
        c.openingBalanceType,
        c.totalBills || 0,
        c.totalPayments || 0,
        c.outstandingBalance || 0,
        c.balanceStatus === 'DEBIT'
          ? 'Pending (Debit)'
          : c.balanceStatus === 'CREDIT'
          ? 'Credit Balance'
          : 'Fully Settled',
      ]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Wholesale Outstanding');
    XLSX.writeFile(wb, `Wholesale_Outstanding_${getTodayIsoDate()}.xlsx`);
  };

  const handlePrint = () => {
    if (!data) return;
    const settings = getStoredSettings();
    const sum = data.summary;
    const esc = (s: any) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const rowsHtml = filteredCustomers
      .map((c) => {
        const meta = getBalanceMeta(c.outstandingBalance);
        return `
          <tr>
            <td>${esc(c.idCode || '')}</td>
            <td><strong>${esc(c.customerName)}</strong>${c.companyName ? `<br/><small>${esc(c.companyName)}</small>` : ''}</td>
            <td>${esc(c.mobileNumber)}</td>
            <td>${esc(c.city)}</td>
            <td style="text-align:right;">${formatInr(c.openingBalance)} ${c.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}</td>
            <td style="text-align:right;">${formatInr(c.totalBills || 0)}</td>
            <td style="text-align:right; color:#15803D;">${formatInr(c.totalPayments || 0)}</td>
            <td style="text-align:right; font-weight:800; color:${meta.textColor};">${esc(meta.label)}</td>
          </tr>
        `;
      })
      .join('');

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Wholesale Outstanding Report</title>
          <style>
            @page { size: A4 portrait; margin: 10mm 8mm; }
            * { box-sizing: border-box; }
            body {
              font-family: Arial, sans-serif;
              color: #0F172A;
              margin: 0 auto;
              max-width: 794px;
              padding: 12px;
              font-size: 11px;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            h2 { margin: 0 0 4px 0; color: #1E3A8A; font-size: 16px; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0; }
            .card { border: 1px solid #CBD5E1; padding: 6px 8px; border-radius: 4px; font-size: 11px; }
            table { width: 100%; border-collapse: collapse; margin-top: 8px; }
            th { background: #1E3A8A; color: #FFFFFF; padding: 5px; text-align: left; font-size: 10.5px; }
            td { border: 1px solid #CBD5E1; padding: 5px; font-size: 11px; word-break: break-word; }
            @media print { body { max-width: none; padding: 0; } }
          </style>
        </head>
        <body>
          <h2>${esc(settings.companyName || 'THULASI CRACKERS')} – WHOLESALE OUTSTANDING REPORT</h2>
          <div>Generated on: ${esc(formatDisplayDate(getTodayIsoDate()))}</div>
          <div class="grid">
            <div class="card"><strong>Total Customers:</strong> ${sum.totalCustomers}</div>
            <div class="card"><strong>Total Outstanding (Pending):</strong> ${formatInr(sum.totalOutstandingAmount)}</div>
            <div class="card"><strong>Total Payments Received:</strong> ${formatInr(sum.totalPaymentsReceived)}</div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Customer</th>
                <th>Mobile</th>
                <th>City</th>
                <th style="text-align:right;">Opening</th>
                <th style="text-align:right;">Wholesale Bills</th>
                <th style="text-align:right;">Payments</th>
                <th style="text-align:right;">Balance</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </body>
      </html>
    `;

    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  };

  const handleViewCustomerDetails = async (customer: WholesaleCustomerRecord) => {
    setSelectedViewCustomer(customer);
    setViewLedgerData(null);
    setViewModalOpen(true);
    setLoadingView(true);
    try {
      const ledger = await WholesaleLedgerApi.getLedger({ customerId: customer._id, range: 'all' });
      setViewLedgerData(ledger);
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to load customer outstanding details.',
        severity: 'error',
      });
    } finally {
      setLoadingView(false);
    }
  };

  const handleDownloadCustomerStatement = async (
    customer: WholesaleCustomerRecord,
    preloadedLedger?: WholesaleCustomerLedgerResponse | null
  ) => {
    setDownloadingCustomerId(customer._id);
    try {
      const ledger =
        preloadedLedger ||
        (await WholesaleLedgerApi.getLedger({ customerId: customer._id, range: 'all' }));
      const settings = getStoredSettings();
      const esc = (s: any) =>
        String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      const custName = customer.customerName || customer.companyName || customer.idCode || 'Customer';
      const meta = getBalanceMeta(ledger?.summary?.currentOutstandingBalance ?? customer.outstandingBalance);

      const txRows = (ledger?.transactions || [])
        .map(
          (tx, idx) => `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td>${esc(formatDisplayDate(tx.transactionDate))}</td>
              <td>${esc(tx.referenceNumber || '-')}</td>
              <td>${esc(tx.transactionType)}</td>
              <td>${esc(tx.description || '-')}</td>
              <td style="text-align:right; color:#B91C1C;">${tx.debitAmount > 0 ? esc(formatInr(tx.debitAmount)) : '-'}</td>
              <td style="text-align:right; color:#15803D;">${tx.creditAmount > 0 ? esc(formatInr(tx.creditAmount)) : '-'}</td>
              <td style="text-align:right; font-weight:700;">${esc(getBalanceMeta(tx.balanceAfterTransaction).label)}</td>
            </tr>
          `
        )
        .join('');

      const container = document.createElement('div');
      container.style.width = '760px';
      container.style.padding = '14px';
      container.style.backgroundColor = '#FFFFFF';
      container.style.fontFamily = 'Arial, sans-serif';
      container.style.fontSize = '11px';
      container.style.color = '#0F172A';
      container.innerHTML = `
        <div style="border-bottom:2px solid #1E3A8A;padding-bottom:8px;margin-bottom:10px;">
          <h2 style="margin:0;color:#1E3A8A;font-size:16px;">${esc(settings.companyName || 'THULASI CRACKERS')} – WHOLESALE OUTSTANDING STATEMENT</h2>
          <div style="margin-top:4px;font-size:11px;color:#475569;">Generated on ${esc(formatDisplayDate(getTodayIsoDate()))}</div>
        </div>
        <div style="display:flex;justify-content:space-between;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:4px;padding:8px 10px;margin-bottom:10px;">
          <div>
            <div><strong>Customer:</strong> ${esc(custName)} ${customer.idCode ? `(${esc(customer.idCode)})` : ''}</div>
            ${customer.companyName ? `<div><strong>Company:</strong> ${esc(customer.companyName)}</div>` : ''}
            <div><strong>Mobile:</strong> ${esc(customer.mobileNumber || '-')} | <strong>City:</strong> ${esc([customer.city, customer.state].filter(Boolean).join(', ') || '-')}</div>
          </div>
          <div style="text-align:right;">
            <div><strong>Total Bills:</strong> ${esc(formatInr(ledger?.summary?.totalWholesaleBills ?? customer.totalBills ?? 0))}</div>
            <div><strong>Total Paid:</strong> <span style="color:#15803D;">${esc(formatInr(ledger?.summary?.totalPaymentsReceived ?? customer.totalPayments ?? 0))}</span></div>
            <div style="font-size:12px;margin-top:2px;"><strong>Outstanding:</strong> <span style="color:${meta.textColor};font-weight:800;">${esc(meta.label)}</span></div>
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
          <thead>
            <tr style="background:#1E3A8A;color:#FFFFFF;">
              <th style="padding:5px;border:1px solid #1E3A8A;width:30px;">#</th>
              <th style="padding:5px;border:1px solid #1E3A8A;">Date</th>
              <th style="padding:5px;border:1px solid #1E3A8A;">Ref No</th>
              <th style="padding:5px;border:1px solid #1E3A8A;">Type</th>
              <th style="padding:5px;border:1px solid #1E3A8A;">Description</th>
              <th style="padding:5px;border:1px solid #1E3A8A;text-align:right;">Debit</th>
              <th style="padding:5px;border:1px solid #1E3A8A;text-align:right;">Credit</th>
              <th style="padding:5px;border:1px solid #1E3A8A;text-align:right;">Balance</th>
            </tr>
          </thead>
          <tbody>
            ${txRows || '<tr><td colspan="8" style="text-align:center;padding:12px;border:1px solid #CBD5E1;">No transactions recorded</td></tr>'}
          </tbody>
        </table>
      `;

      const safeFileName = `Wholesale_Outstanding_${custName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${getTodayIsoDate()}.pdf`;
      await html2pdf()
        .set({
          margin: [6, 6, 6, 6],
          filename: safeFileName,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, backgroundColor: '#FFFFFF' },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        })
        .from(container)
        .save();

      setToast({
        open: true,
        message: `Downloaded outstanding statement for "${custName}".`,
        severity: 'success',
      });
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to download customer statement.',
        severity: 'error',
      });
    } finally {
      setDownloadingCustomerId(null);
    }
  };

  const summary = data?.summary;

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA' }}>
      {/* 6 Summary Cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' },
          gap: 1.2,
          mb: 1.5,
        }}
      >
        <Box sx={{ p: 1.2, bgcolor: '#FFFFFF', border: '1px solid #9BB3CC', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
            Total Customers
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#0F172A', mt: 0.3 }}>
            {summary?.totalCustomers ?? 0}
          </Typography>
        </Box>

        <Box sx={{ p: 1.2, bgcolor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#991B1B', textTransform: 'uppercase' }}>
            Total Outstanding
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#B91C1C', mt: 0.3 }}>
            {formatInr(summary?.totalOutstandingAmount ?? 0)}
          </Typography>
        </Box>

        <Box sx={{ p: 1.2, bgcolor: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
            Payments Received
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#15803D', mt: 0.3 }}>
            {formatInr(summary?.totalPaymentsReceived ?? 0)}
          </Typography>
        </Box>

        <Box sx={{ p: 1.2, bgcolor: '#FFF1F2', border: '1px solid #FDA4AF', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#9F1239', textTransform: 'uppercase' }}>
            Pending Payments
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#BE123C', mt: 0.3 }}>
            {summary?.pendingPaymentsCount ?? 0}
          </Typography>
        </Box>

        <Box sx={{ p: 1.2, bgcolor: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase' }}>
            Zero Balance
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#047857', mt: 0.3 }}>
            {summary?.zeroBalanceCount ?? 0}
          </Typography>
        </Box>

        <Box sx={{ p: 1.2, bgcolor: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#1E40AF', textTransform: 'uppercase' }}>
            Credit Balance
          </Typography>
          <Typography sx={{ fontSize: '18px', fontWeight: 900, color: '#1D4ED8', mt: 0.3 }}>
            {summary?.creditBalanceCount ?? 0}
          </Typography>
        </Box>
      </Box>

      {/* Customer-wise Outstanding Report Table */}
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #9BB3CC',
          borderRadius: '4px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          overflow: 'hidden',
        }}
      >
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
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AccountBalanceRoundedIcon sx={{ fontSize: 20, color: '#1E40AF' }} />
            <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
              Customer-wise Wholesale Outstanding Summary
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
            <Button
              size="small"
              onClick={handlePrint}
              disabled={!data}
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
            <Button
              size="small"
              onClick={handleExportExcel}
              disabled={!filteredCustomers.length}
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
              onClick={loadSummary}
              startIcon={<RefreshRoundedIcon sx={{ fontSize: 15 }} />}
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
              Refresh
            </Button>
          </Box>
        </Box>

        {/* Filter Bar */}
        <Box
          sx={{
            px: 1.5,
            py: 1,
            bgcolor: '#F8FAFC',
            borderBottom: '1px solid #CBD5E1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.6,
              bgcolor: '#FFFFFF',
              border: '1px solid #94A3B8',
              borderRadius: '3px',
              px: 1,
              py: 0.35,
              minWidth: { xs: '100%', sm: '300px' },
            }}
          >
            <SearchRoundedIcon sx={{ fontSize: 16, color: '#64748B' }} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer, company, mobile, city..."
              style={{ border: 'none', outline: 'none', width: '100%', fontSize: '12px' }}
            />
            {searchTerm && (
              <IconButton size="small" onClick={() => setSearchTerm('')} sx={{ p: 0.2 }}>
                <ClearRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
            )}
          </Box>

          <Box sx={{ display: 'flex', gap: 0.6, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'ALL', label: 'All Customers', color: '#1E3A8A' },
                { id: 'DEBIT', label: 'Pending (Debit)', color: '#B91C1C' },
                { id: 'SETTLED', label: 'Fully Settled', color: '#15803D' },
                { id: 'CREDIT', label: 'Credit Balance', color: '#1D4ED8' },
              ] as const
            ).map((pill) => (
              <Button
                key={pill.id}
                size="small"
                onClick={() => setStatusFilter(pill.id)}
                sx={{
                  height: '26px',
                  px: 1.2,
                  fontSize: '11.5px',
                  fontWeight: 700,
                  textTransform: 'none',
                  bgcolor: statusFilter === pill.id ? pill.color : '#FFFFFF',
                  color: statusFilter === pill.id ? '#FFFFFF' : pill.color,
                  border: `1px solid ${pill.color}`,
                }}
              >
                {pill.label}
              </Button>
            ))}
          </Box>
        </Box>

        <TableContainer sx={{ maxHeight: 'calc(100vh - 340px)' }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Code</TableCell>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Customer / Company</TableCell>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Mobile</TableCell>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>City / State</TableCell>
                <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Opening</TableCell>
                <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Wholesale Bills</TableCell>
                <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Payments</TableCell>
                <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Balance</TableCell>
                <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Indicator</TableCell>
                <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 5 }}>
                    <CircularProgress size={26} />
                  </TableCell>
                </TableRow>
              ) : filteredCustomers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 5, color: '#64748B', fontSize: '12.5px' }}>
                    No wholesale customers match this filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredCustomers.map((c) => {
                  const meta = getBalanceMeta(c.outstandingBalance);
                  const indicatorLabel =
                    meta.status === 'DEBIT'
                      ? 'Pending (Debit)'
                      : meta.status === 'CREDIT'
                      ? 'Credit Balance'
                      : 'Fully Settled';

                  return (
                    <TableRow key={c._id} hover sx={{ '& td': { fontSize: '12px', py: 0.8 } }}>
                      <TableCell sx={{ fontWeight: 700, color: '#1E40AF' }}>{c.idCode || '-'}</TableCell>
                      <TableCell>
                        <Typography sx={{ fontSize: '12.5px', fontWeight: 700 }}>
                          {c.customerName || c.companyName || c.idCode || '-'}
                        </Typography>
                        {c.customerName && c.companyName && (
                          <Typography sx={{ fontSize: '11px', color: '#475569' }}>{c.companyName}</Typography>
                        )}
                      </TableCell>
                      <TableCell>{c.mobileNumber || '-'}</TableCell>
                      <TableCell>{[c.city, c.state].filter(Boolean).join(', ') || '-'}</TableCell>
                      <TableCell align="right">
                        {formatInr(c.openingBalance)}{' '}
                        <span style={{ fontSize: '10.5px', color: c.openingBalanceType === 'CREDIT' ? '#1D4ED8' : '#B91C1C' }}>
                          {c.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}
                        </span>
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>{formatInr(c.totalBills || 0)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, color: '#15803D' }}>{formatInr(c.totalPayments || 0)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: meta.textColor }}>
                        {meta.label}
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          size="small"
                          label={indicatorLabel}
                          sx={{
                            height: '22px',
                            fontSize: '11px',
                            fontWeight: 800,
                            bgcolor: meta.bgColor,
                            color: meta.textColor,
                            border: `1px solid ${meta.borderColor}`,
                          }}
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                          <Tooltip title="View Details" arrow>
                            <IconButton
                              size="small"
                              onClick={() => handleViewCustomerDetails(c)}
                              sx={{
                                p: 0.45,
                                borderRadius: '3px',
                                bgcolor: '#FEF3C7',
                                border: '1px solid #F59E0B',
                                color: '#92400E',
                                '&:hover': { bgcolor: '#FDE68A' },
                              }}
                            >
                              <VisibilityRoundedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Download Statement PDF" arrow>
                            <span>
                              <IconButton
                                size="small"
                                disabled={downloadingCustomerId === c._id}
                                onClick={() => handleDownloadCustomerStatement(c)}
                                sx={{
                                  p: 0.45,
                                  borderRadius: '3px',
                                  bgcolor: '#F3E8FF',
                                  border: '1px solid #C4B5FD',
                                  color: '#6D28D9',
                                  '&:hover': { bgcolor: '#E9D5FF' },
                                }}
                              >
                                {downloadingCustomerId === c._id ? (
                                  <CircularProgress size={14} color="inherit" />
                                ) : (
                                  <FileDownloadRoundedIcon sx={{ fontSize: 15 }} />
                                )}
                              </IconButton>
                            </span>
                          </Tooltip>
                          {onViewCustomerLedger && (
                            <Tooltip title="Customer Ledger" arrow>
                              <IconButton
                                size="small"
                                onClick={() => onViewCustomerLedger(c._id)}
                                sx={{
                                  p: 0.45,
                                  borderRadius: '3px',
                                  bgcolor: '#EFF6FF',
                                  border: '1px solid #BFDBFE',
                                  color: '#1E40AF',
                                  '&:hover': { bgcolor: '#DBEAFE' },
                                }}
                              >
                                <ReceiptLongRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>
                          )}
                          {onReceivePayment && (
                            <Tooltip title="Receive Payment" arrow>
                              <IconButton
                                size="small"
                                onClick={() => onReceivePayment(c._id)}
                                sx={{
                                  p: 0.45,
                                  borderRadius: '3px',
                                  bgcolor: '#F0FDF4',
                                  border: '1px solid #BBF7D0',
                                  color: '#15803D',
                                  '&:hover': { bgcolor: '#DCFCE7' },
                                }}
                              >
                                <PaymentsRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>
                          )}
                        </Box>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      {/* View Customer Outstanding Details Modal */}
      <Dialog
        open={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: { borderRadius: '6px', border: '1px solid #9BB3CC' },
          },
        }}
      >
        <DialogTitle
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            py: 1,
            px: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <VisibilityRoundedIcon sx={{ fontSize: 18, color: '#1E40AF' }} />
            <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
              Wholesale Outstanding Details –{' '}
              {selectedViewCustomer?.customerName || selectedViewCustomer?.companyName || selectedViewCustomer?.idCode}
            </Typography>
          </Box>
          <IconButton size="small" onClick={() => setViewModalOpen(false)}>
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 2, bgcolor: '#F8FAFC' }}>
          {loadingView ? (
            <Box sx={{ py: 5, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress size={28} />
            </Box>
          ) : selectedViewCustomer ? (
            <>
              {/* Customer Meta & Totals */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' },
                  gap: 1,
                  mb: 1.5,
                }}
              >
                <Box sx={{ p: 1, bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Opening Balance</Typography>
                  <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                    {formatInr(viewLedgerData?.summary?.openingBalance ?? selectedViewCustomer.openingBalance)}
                  </Typography>
                </Box>
                <Box sx={{ p: 1, bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Wholesale Bills</Typography>
                  <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#1E40AF' }}>
                    {formatInr(viewLedgerData?.summary?.totalWholesaleBills ?? selectedViewCustomer.totalBills ?? 0)}
                  </Typography>
                </Box>
                <Box sx={{ p: 1, bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Total Payments</Typography>
                  <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#15803D' }}>
                    {formatInr(viewLedgerData?.summary?.totalPaymentsReceived ?? selectedViewCustomer.totalPayments ?? 0)}
                  </Typography>
                </Box>
                <Box sx={{ p: 1, bgcolor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '4px' }}>
                  <Typography sx={{ fontSize: '10.5px', color: '#991B1B', fontWeight: 700 }}>Outstanding</Typography>
                  <Typography sx={{ fontSize: '14px', fontWeight: 900, color: '#B91C1C' }}>
                    {getBalanceMeta(viewLedgerData?.summary?.currentOutstandingBalance ?? selectedViewCustomer.outstandingBalance).label}
                  </Typography>
                </Box>
              </Box>

              {/* Transactions History Table */}
              <TableContainer sx={{ maxHeight: '320px', bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Date</TableCell>
                      <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Ref No</TableCell>
                      <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Type</TableCell>
                      <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Description</TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Debit</TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Credit</TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Balance</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(viewLedgerData?.transactions || []).length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} align="center" sx={{ py: 3, color: '#64748B', fontSize: '12px' }}>
                          No transactions found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      (viewLedgerData?.transactions || []).map((tx) => (
                        <TableRow key={tx._id} hover sx={{ '& td': { fontSize: '11.5px' } }}>
                          <TableCell>{formatDisplayDate(tx.transactionDate)}</TableCell>
                          <TableCell sx={{ fontWeight: 700, color: '#1E40AF' }}>{tx.referenceNumber || '-'}</TableCell>
                          <TableCell>{tx.transactionType}</TableCell>
                          <TableCell>{tx.description || '-'}</TableCell>
                          <TableCell align="right" sx={{ color: '#B91C1C', fontWeight: 600 }}>
                            {tx.debitAmount > 0 ? formatInr(tx.debitAmount) : '-'}
                          </TableCell>
                          <TableCell align="right" sx={{ color: '#15803D', fontWeight: 600 }}>
                            {tx.creditAmount > 0 ? formatInr(tx.creditAmount) : '-'}
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 700 }}>
                            {getBalanceMeta(tx.balanceAfterTransaction).label}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          ) : null}
        </DialogContent>

        <DialogActions sx={{ px: 2, py: 1.2, borderTop: '1px solid #E2E8F0', bgcolor: '#FFFFFF' }}>
          {selectedViewCustomer && (
            <Button
              size="small"
              variant="contained"
              disabled={downloadingCustomerId === selectedViewCustomer._id}
              onClick={() => handleDownloadCustomerStatement(selectedViewCustomer, viewLedgerData)}
              startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 15 }} />}
              sx={{
                bgcolor: '#6D28D9',
                textTransform: 'none',
                fontWeight: 700,
                fontSize: '12px',
                '&:hover': { bgcolor: '#5B21B6' },
              }}
            >
              Download PDF
            </Button>
          )}
          <Button
            size="small"
            onClick={() => setViewModalOpen(false)}
            sx={{ textTransform: 'none', fontWeight: 700, color: '#475569' }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast((p) => ({ ...p, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={toast.severity} onClose={() => setToast((p) => ({ ...p, open: false }))}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
