import { useState, useEffect, useRef, type FC } from 'react';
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
  Autocomplete,
  TextField,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Snackbar,
  Alert,
} from '@mui/material';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import PictureAsPdfRoundedIcon from '@mui/icons-material/PictureAsPdfRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import * as XLSX from 'xlsx';
import html2pdf from 'html2pdf.js';
import {
  ParticularsApi,
  WholesaleCustomersApi,
  WholesaleLedgerApi,
  type WholesaleCustomerLedgerResponse,
  type WholesaleCustomerRecord,
  type WholesaleCustomerTransactionRecord,
} from '../../services/api';
import { getStoredSettings } from '../SettingsPage';
import { BillPrintModal } from '../BillPrintModal';
import type { BillPrintData } from '../BillPrintTemplate';
import { WholesaleSubNavBar, type WholesaleModuleTab } from './WholesaleSubNavBar';
import {
  formatDisplayDate,
  formatInr,
  getBalanceMeta,
  getTodayIsoDate,
} from './wholesaleFormatters';

interface WholesaleLedgerPageProps {
  initialCustomerId?: string;
  onNavigateModule?: (tab: WholesaleModuleTab) => void;
  onReceivePayment?: (customerId: string) => void;
}

type DateFilterRange = 'all' | 'today' | 'week' | 'month' | 'custom';

export const WholesaleLedgerPage: FC<WholesaleLedgerPageProps> = ({
  initialCustomerId,
  onNavigateModule,
  onReceivePayment,
}) => {
  const [customers, setCustomers] = useState<WholesaleCustomerRecord[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<WholesaleCustomerRecord | null>(null);
  const [ledgerData, setLedgerData] = useState<WholesaleCustomerLedgerResponse | null>(null);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [loadingLedger, setLoadingLedger] = useState(false);

  // Date Filters
  const [range, setRange] = useState<DateFilterRange>('all');
  const [fromDate, setFromDate] = useState<string>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
  });
  const [toDate, setToDate] = useState<string>(getTodayIsoDate);

  // View Bill Reference Modal
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [loadingBill, setLoadingBill] = useState(false);
  const [referencedBill, setReferencedBill] = useState<any | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [billForPrint, setBillForPrint] = useState<BillPrintData | null>(null);

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const statementRef = useRef<HTMLDivElement>(null);

  const loadCustomers = async () => {
    setLoadingCustomers(true);
    try {
      const list = await WholesaleCustomersApi.getAll();
      const safe = Array.isArray(list) ? list : [];
      setCustomers(safe);

      if (initialCustomerId) {
        const match = safe.find((c) => c._id === initialCustomerId);
        if (match) setSelectedCustomer(match);
      } else if (!selectedCustomer && safe.length > 0) {
        setSelectedCustomer(safe[0]);
      } else if (selectedCustomer) {
        const updated = safe.find((c) => c._id === selectedCustomer._id);
        if (updated) setSelectedCustomer(updated);
      }
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to load wholesale customers.',
        severity: 'error',
      });
    } finally {
      setLoadingCustomers(false);
    }
  };

  const fetchLedger = async (custId: string, activeRange: DateFilterRange = range) => {
    if (!custId) return;
    setLoadingLedger(true);
    try {
      const data = await WholesaleLedgerApi.getLedger({
        customerId: custId,
        range: activeRange,
        fromDate: activeRange === 'custom' ? fromDate : undefined,
        toDate: activeRange === 'custom' ? toDate : undefined,
      });
      setLedgerData(data);
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to fetch customer ledger.',
        severity: 'error',
      });
    } finally {
      setLoadingLedger(false);
    }
  };

  useEffect(() => {
    loadCustomers();
    const onRefresh = () => {
      loadCustomers();
      if (selectedCustomer?._id) {
        fetchLedger(selectedCustomer._id);
      }
    };
    window.addEventListener('thulasi_wholesale_customers_updated', onRefresh);
    window.addEventListener('thulasi_wholesale_ledger_updated', onRefresh);
    return () => {
      window.removeEventListener('thulasi_wholesale_customers_updated', onRefresh);
      window.removeEventListener('thulasi_wholesale_ledger_updated', onRefresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCustomerId]);

  useEffect(() => {
    if (selectedCustomer?._id) {
      fetchLedger(selectedCustomer._id, range);
    } else {
      setLedgerData(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCustomer?._id, range, fromDate, toDate]);

  const handleViewBillReference = async (tx: WholesaleCustomerTransactionRecord) => {
    if (!tx.referenceId && !tx.referenceNumber) return;
    setBillModalOpen(true);
    setLoadingBill(true);
    setReferencedBill(null);
    try {
      let bill: any = null;
      if (tx.referenceId) {
        bill = await ParticularsApi.getById(tx.referenceId).catch(() => null);
      }
      if (!bill && tx.referenceNumber) {
        bill = await ParticularsApi.getByBillNo(tx.referenceNumber, 'WHOLESALE').catch(() => null);
      }
      setReferencedBill(bill);
    } catch (err) {
      console.error('Failed to load bill reference:', err);
    } finally {
      setLoadingBill(false);
    }
  };

  const handlePrintReferencedBill = () => {
    if (!referencedBill) return;
    const settings = getStoredSettings();
    const printData: BillPrintData = {
      billNo: referencedBill.billNo || '',
      date: referencedBill.date || '',
      customerName: referencedBill.customerName || '',
      agent: referencedBill.agent || '',
      customerPhone: referencedBill.customerPhone || '',
      customerAddress: referencedBill.customerAddress || '',
      customerGst: referencedBill.customerGst || '',
      companyName:
        referencedBill.companyName && referencedBill.companyName !== 'General'
          ? referencedBill.companyName
          : settings.companyName || 'THULASI CRACKERS',
      companyAddress: settings.address,
      companyCity: settings.city,
      companyPincode: settings.pincode,
      companyState: settings.state,
      companyPhone: settings.phone,
      companyWhatsapp: settings.whatsapp,
      logoUrl: settings.logoUrl,
      caseCount: String(referencedBill.caseCount || '0'),
      discount: String(referencedBill.discount || '0'),
      packing: String(referencedBill.packing || '0'),
      subtotal: referencedBill.amount,
      total: String(referencedBill.total || '0'),
      isWholesale: true,
      invoiceTitle: 'WHOLESALE ESTIMATE',
      products: (referencedBill.products || []).map((p: any) => ({
        code: p.code || '',
        particular: p.particular || p.name || '',
        quantity: p.quantity || '0',
        rate: p.rate || '0',
        pktUnit: p.pktUnit || '1 Case',
        content: p.pktUnit || '1',
        amount: p.amount || '0',
      })),
    };
    setBillForPrint(printData);
    setPrintModalOpen(true);
  };

  const buildLedgerHtml = (): string => {
    if (!ledgerData) return '';
    const settings = getStoredSettings();
    const cust = ledgerData.customer;
    const sum = ledgerData.summary;
    const rows = ledgerData.transactions || [];
    const esc = (s: any) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const rowsHtml = rows
      .map((tx) => {
        const balMeta = getBalanceMeta(tx.balanceAfterTransaction);
        return `
          <tr>
            <td>${esc(formatDisplayDate(tx.transactionDate))}</td>
            <td style="font-weight:700;">${esc(tx.referenceNumber)}</td>
            <td>${esc(tx.description)}</td>
            <td style="text-align:right; color:${tx.debitAmount > 0 ? '#B91C1C' : '#64748B'}; font-weight:600;">
              ${tx.debitAmount > 0 ? formatInr(tx.debitAmount) : '0'}
            </td>
            <td style="text-align:right; color:${tx.creditAmount > 0 ? '#15803D' : '#64748B'}; font-weight:600;">
              ${tx.creditAmount > 0 ? formatInr(tx.creditAmount) : '0'}
            </td>
            <td style="text-align:right; font-weight:800; color:${balMeta.textColor};">
              ${esc(balMeta.label)}
            </td>
          </tr>
        `;
      })
      .join('');

    const outMeta = getBalanceMeta(sum.currentOutstandingBalance);

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Customer Ledger - ${esc(cust.customerName)}</title>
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
            .header { border-bottom: 2px solid #1E3A8A; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; }
            .title { font-size: 17px; font-weight: 800; color: #1E3A8A; }
            .meta-box { background: #F8FAFC; border: 1px solid #CBD5E1; padding: 8px 10px; border-radius: 4px; margin-bottom: 12px; display: flex; justify-content: space-between; gap: 16px; }
            .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
            .card { border: 1px solid #CBD5E1; border-radius: 4px; padding: 6px 8px; background: #FFFFFF; }
            .card-label { font-size: 9.5px; color: #64748B; text-transform: uppercase; font-weight: 700; }
            .card-val { font-size: 13.5px; font-weight: 800; margin-top: 3px; }
            table { width: 100%; border-collapse: collapse; }
            th { background: #1E3A8A; color: #FFFFFF; padding: 6px; text-align: left; font-size: 10.5px; }
            td { border: 1px solid #CBD5E1; padding: 5px 6px; font-size: 11px; word-break: break-word; }
            tr:nth-child(even) { background: #F8FAFC; }
            @media print { body { max-width: none; padding: 0; } }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="title">${esc(settings.companyName || 'THULASI CRACKERS')}</div>
              <div>${esc(settings.address || '')}</div>
              <div>Phone: ${esc(settings.phone || '')}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:15px; font-weight:800;">WHOLESALE CUSTOMER LEDGER</div>
              <div>Printed: ${esc(formatDisplayDate(getTodayIsoDate()))}</div>
            </div>
          </div>

          <div class="meta-box">
            <div>
              <div><strong>Customer:</strong> ${esc(cust.customerName)} (${esc(cust.idCode || '')})</div>
              ${cust.companyName ? `<div><strong>Company:</strong> ${esc(cust.companyName)}</div>` : ''}
              <div><strong>Address:</strong> ${esc(cust.billingAddress)}, ${esc(cust.city)}, ${esc(cust.state)}</div>
            </div>
            <div style="text-align:right;">
              <div><strong>Mobile:</strong> ${esc(cust.mobileNumber || '-')}</div>
              ${cust.gstNumber ? `<div><strong>GSTIN:</strong> ${esc(cust.gstNumber)}</div>` : ''}
            </div>
          </div>

          <div class="summary-grid">
            <div class="card">
              <div class="card-label">Opening Balance</div>
              <div class="card-val">${formatInr(sum.openingBalance)} ${sum.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}</div>
            </div>
            <div class="card">
              <div class="card-label">Total Wholesale Bills</div>
              <div class="card-val" style="color:#B91C1C;">${formatInr(sum.totalWholesaleBills)}</div>
            </div>
            <div class="card">
              <div class="card-label">Total Payments Received</div>
              <div class="card-val" style="color:#15803D;">${formatInr(sum.totalPaymentsReceived)}</div>
            </div>
            <div class="card">
              <div class="card-label">Outstanding Balance</div>
              <div class="card-val" style="color:${outMeta.textColor};">${esc(outMeta.label)}</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Reference No</th>
                <th>Description</th>
                <th style="text-align:right;">Debit</th>
                <th style="text-align:right;">Credit</th>
                <th style="text-align:right;">Balance</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="6" style="text-align:center;">No transactions in selected date range.</td></tr>'}
            </tbody>
          </table>
        </body>
      </html>
    `;
  };

  const handlePrintLedger = () => {
    if (!ledgerData) return;
    const html = buildLedgerHtml();
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      setToast({ open: true, message: 'Popup blocked! Allow popups to print ledger.', severity: 'error' });
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
  };

  const handleDownloadPdf = async () => {
    if (!ledgerData || !statementRef.current) return;
    const safeName = (ledgerData.customer.customerName || ledgerData.customer.companyName || ledgerData.customer.idCode || 'Customer').replace(/[^a-zA-Z0-9_-]/g, '_');
    try {
      await html2pdf()
        .set({
          margin: 8,
          filename: `Ledger_${safeName}_${getTodayIsoDate()}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        })
        .from(statementRef.current)
        .save();
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'PDF export failed.', severity: 'error' });
    }
  };

  const handleExportExcel = () => {
    if (!ledgerData) return;
    const cust = ledgerData.customer;
    const sum = ledgerData.summary;

    const rows = [
      ['WHOLESALE CUSTOMER LEDGER STATEMENT'],
      ['Customer Name', cust.customerName, 'Company Name', cust.companyName || '-'],
      ['Mobile', cust.mobileNumber, 'GSTIN', cust.gstNumber || '-'],
      ['Address', `${cust.billingAddress}, ${cust.city}, ${cust.state}`],
      [
        'Opening Balance',
        `${sum.openingBalance} (${sum.openingBalanceType})`,
        'Total Wholesale Bills',
        sum.totalWholesaleBills,
      ],
      [
        'Total Payments Received',
        sum.totalPaymentsReceived,
        'Current Outstanding Balance',
        getBalanceMeta(sum.currentOutstandingBalance).label,
      ],
      [],
      ['Date', 'Reference No', 'Description', 'Debit', 'Credit', 'Balance'],
      ...(ledgerData.transactions || []).map((tx) => [
        formatDisplayDate(tx.transactionDate),
        tx.referenceNumber,
        tx.description,
        tx.debitAmount,
        tx.creditAmount,
        tx.balanceAfterTransaction,
      ]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Customer Ledger');
    const safeName = (cust.customerName || cust.companyName || cust.idCode || 'Customer').replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(wb, `Customer_Ledger_${safeName}.xlsx`);
  };

  const summary = ledgerData?.summary;
  const outMeta = getBalanceMeta(summary?.currentOutstandingBalance);

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      <WholesaleSubNavBar activeModule="Wholesale Ledger" onNavigate={onNavigateModule} />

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
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <ReceiptLongRoundedIcon sx={{ fontSize: 20, color: '#1E40AF' }} />
            <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
              Wholesale Customer Ledger / Account Statement
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
            {selectedCustomer && onReceivePayment && (
              <Button
                size="small"
                variant="contained"
                onClick={() => onReceivePayment(selectedCustomer._id)}
                startIcon={<PaymentsRoundedIcon sx={{ fontSize: 15 }} />}
                sx={{
                  height: '28px',
                  bgcolor: '#15803D',
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: '11.5px',
                  textTransform: 'none',
                  '&:hover': { bgcolor: '#166534' },
                }}
              >
                Receive Payment
              </Button>
            )}
            <Button
              size="small"
              onClick={handlePrintLedger}
              disabled={!ledgerData}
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
              Print Ledger
            </Button>
            <Button
              size="small"
              onClick={handleDownloadPdf}
              disabled={!ledgerData}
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
              onClick={handleExportExcel}
              disabled={!ledgerData}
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
              onClick={() => selectedCustomer?._id && fetchLedger(selectedCustomer._id)}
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

        {/* Customer Selector & Date Filters */}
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
            gap: 1.5,
          }}
        >
          <Box sx={{ minWidth: { xs: '100%', sm: '360px' } }}>
            <Autocomplete
              size="small"
              loading={loadingCustomers}
              options={customers}
              value={selectedCustomer}
              onChange={(_, val) => setSelectedCustomer(val)}
              getOptionLabel={(opt) =>
                `${opt.customerName || opt.companyName || opt.idCode || 'Customer'}${opt.customerName && opt.companyName ? ` (${opt.companyName})` : ''}${opt.mobileNumber ? ` - ${opt.mobileNumber}` : ''}`
              }
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Select Wholesale Customer"
                  placeholder="Search customer..."
                  sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#FFFFFF', fontSize: '12px' } }}
                />
              )}
            />
          </Box>

          {/* Date Range Filters */}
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
                  height: '28px',
                  px: 1.2,
                  fontSize: '11.5px',
                  fontWeight: 700,
                  textTransform: 'none',
                  borderRadius: '3px',
                  bgcolor: range === btn.id ? '#1E3A8A' : '#FFFFFF',
                  color: range === btn.id ? '#FFFFFF' : '#334155',
                  border: `1px solid ${range === btn.id ? '#1E3A8A' : '#CBD5E1'}`,
                  '&:hover': { bgcolor: range === btn.id ? '#1E40AF' : '#EFF6FF' },
                }}
              >
                {btn.label}
              </Button>
            ))}

            {range === 'custom' && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, ml: 0.5 }}>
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
        </Box>

        {/* Statement Printable Content */}
        <Box ref={statementRef} sx={{ p: 1.5, bgcolor: '#FFFFFF' }}>
          {loadingLedger ? (
            <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress size={28} />
            </Box>
          ) : !ledgerData ? (
            <Box sx={{ py: 6, textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
              Select a wholesale customer to view their account ledger statement.
            </Box>
          ) : (
            <>
              {/* Customer Details Strip */}
              <Box
                sx={{
                  p: 1.2,
                  mb: 1.5,
                  bgcolor: '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  borderRadius: '4px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 1.5,
                }}
              >
                <Box>
                  <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                    {ledgerData.customer.customerName}{' '}
                    <span style={{ fontSize: '11.5px', color: '#1E40AF' }}>
                      ({ledgerData.customer.idCode || ''})
                    </span>
                  </Typography>
                  {ledgerData.customer.companyName && (
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                      {ledgerData.customer.companyName}
                    </Typography>
                  )}
                  <Typography sx={{ fontSize: '11.5px', color: '#475569' }}>
                    {[ledgerData.customer.billingAddress, ledgerData.customer.city, ledgerData.customer.state]
                      .filter(Boolean)
                      .join(', ') || '-'}
                  </Typography>
                </Box>

                <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>
                    Mobile: {ledgerData.customer.mobileNumber || '-'}
                  </Typography>
                  {ledgerData.customer.gstNumber && (
                    <Typography sx={{ fontSize: '11.5px', color: '#334155' }}>
                      GSTIN: <strong>{ledgerData.customer.gstNumber}</strong>
                    </Typography>
                  )}
                </Box>
              </Box>

              {/* 4 KPI Summary Cards */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' },
                  gap: 1.2,
                  mb: 1.5,
                }}
              >
                <Box sx={{ p: 1.2, border: '1px solid #CBD5E1', borderRadius: '4px', bgcolor: '#F8FAFC' }}>
                  <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
                    Opening Balance
                  </Typography>
                  <Typography sx={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', mt: 0.3 }}>
                    {formatInr(summary?.openingBalance || 0)}{' '}
                    <span style={{ fontSize: '12px', color: summary?.openingBalanceType === 'CREDIT' ? '#1D4ED8' : '#B91C1C' }}>
                      {summary?.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}
                    </span>
                  </Typography>
                </Box>

                <Box sx={{ p: 1.2, border: '1px solid #FECACA', borderRadius: '4px', bgcolor: '#FEF2F2' }}>
                  <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#991B1B', textTransform: 'uppercase' }}>
                    Total Wholesale Bills
                  </Typography>
                  <Typography sx={{ fontSize: '16px', fontWeight: 800, color: '#B91C1C', mt: 0.3 }}>
                    {formatInr(summary?.totalWholesaleBills || 0)}
                  </Typography>
                </Box>

                <Box sx={{ p: 1.2, border: '1px solid #BBF7D0', borderRadius: '4px', bgcolor: '#F0FDF4' }}>
                  <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
                    Total Payments Received
                  </Typography>
                  <Typography sx={{ fontSize: '16px', fontWeight: 800, color: '#15803D', mt: 0.3 }}>
                    {formatInr(summary?.totalPaymentsReceived || 0)}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    p: 1.2,
                    border: `1px solid ${outMeta.borderColor}`,
                    borderRadius: '4px',
                    bgcolor: outMeta.bgColor,
                  }}
                >
                  <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: outMeta.textColor, textTransform: 'uppercase' }}>
                    Current Outstanding Balance
                  </Typography>
                  <Typography sx={{ fontSize: '16px', fontWeight: 900, color: outMeta.textColor, mt: 0.3 }}>
                    {outMeta.label}
                  </Typography>
                </Box>
              </Box>

              {/* Transactions Table */}
              <TableContainer sx={{ border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 800, fontSize: '11.5px' }}>
                        Date
                      </TableCell>
                      <TableCell sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 800, fontSize: '11.5px' }}>
                        Reference No
                      </TableCell>
                      <TableCell sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 800, fontSize: '11.5px' }}>
                        Description
                      </TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 800, fontSize: '11.5px' }}>
                        Debit
                      </TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 800, fontSize: '11.5px' }}>
                        Credit
                      </TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 800, fontSize: '11.5px' }}>
                        Balance
                      </TableCell>
                      <TableCell align="center" sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 800, fontSize: '11.5px' }}>
                        Ref
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {ledgerData.transactions.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} align="center" sx={{ py: 4, color: '#64748B', fontSize: '12px' }}>
                          No transactions found for this period.
                        </TableCell>
                      </TableRow>
                    ) : (
                      ledgerData.transactions.map((tx) => {
                        const rowBalMeta = getBalanceMeta(tx.balanceAfterTransaction);
                        return (
                          <TableRow key={tx._id} hover sx={{ '& td': { fontSize: '12px', py: 0.8 } }}>
                            <TableCell sx={{ whiteSpace: 'nowrap' }}>
                              {formatDisplayDate(tx.transactionDate)}
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#1E40AF', whiteSpace: 'nowrap' }}>
                              {tx.referenceNumber}
                            </TableCell>
                            <TableCell>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                                <Chip
                                  size="small"
                                  label={tx.transactionType}
                                  sx={{
                                    height: '18px',
                                    fontSize: '9.5px',
                                    fontWeight: 800,
                                    bgcolor:
                                      tx.transactionType === 'OPENING'
                                        ? '#F1F5F9'
                                        : tx.transactionType === 'DEBIT'
                                        ? '#FEE2E2'
                                        : '#DCFCE7',
                                    color:
                                      tx.transactionType === 'OPENING'
                                        ? '#334155'
                                        : tx.transactionType === 'DEBIT'
                                        ? '#B91C1C'
                                        : '#15803D',
                                  }}
                                />
                                <span>{tx.description}</span>
                              </Box>
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                fontWeight: tx.debitAmount > 0 ? 700 : 400,
                                color: tx.debitAmount > 0 ? '#B91C1C' : '#94A3B8',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {tx.debitAmount > 0 ? formatInr(tx.debitAmount) : '0'}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                fontWeight: tx.creditAmount > 0 ? 700 : 400,
                                color: tx.creditAmount > 0 ? '#15803D' : '#94A3B8',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {tx.creditAmount > 0 ? formatInr(tx.creditAmount) : '0'}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                fontWeight: 800,
                                color: rowBalMeta.textColor,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {rowBalMeta.label}
                            </TableCell>
                            <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                              {tx.transactionType === 'DEBIT' && (tx.referenceId || tx.referenceNumber) ? (
                                <Button
                                  size="small"
                                  onClick={() => handleViewBillReference(tx)}
                                  startIcon={<VisibilityRoundedIcon sx={{ fontSize: 13 }} />}
                                  sx={{
                                    py: 0.2,
                                    px: 0.8,
                                    fontSize: '10.5px',
                                    fontWeight: 700,
                                    textTransform: 'none',
                                    bgcolor: '#EFF6FF',
                                    border: '1px solid #BFDBFE',
                                    color: '#1E40AF',
                                  }}
                                >
                                  View Bill
                                </Button>
                              ) : (
                                '-'
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          )}
        </Box>
      </Box>

      {/* View Bill Reference Modal */}
      <Dialog
        open={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            py: 1,
          }}
        >
          <Typography sx={{ fontWeight: 800, fontSize: '13.5px' }}>
            Wholesale Bill Reference {referencedBill ? `#${referencedBill.billNo}` : ''}
          </Typography>
          <IconButton size="small" onClick={() => setBillModalOpen(false)}>
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 2 }}>
          {loadingBill ? (
            <Box sx={{ py: 4, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress size={24} />
            </Box>
          ) : !referencedBill ? (
            <Typography sx={{ py: 3, textAlign: 'center', color: '#64748B', fontSize: '12.5px' }}>
              Referenced wholesale bill details could not be found (it may have been deleted).
            </Typography>
          ) : (
            <>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1.5, p: 1, bgcolor: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                <Box>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800 }}>{referencedBill.customerName}</Typography>
                  <Typography sx={{ fontSize: '11.5px', color: '#475569' }}>
                    Date: {referencedBill.date} • Phone: {referencedBill.customerPhone || '-'}
                  </Typography>
                </Box>
                <Box sx={{ textAlign: 'right' }}>
                  <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 700 }}>Net Bill Amount</Typography>
                  <Typography sx={{ fontSize: '15px', fontWeight: 900, color: '#B91C1C' }}>
                    {formatInr(referencedBill.total || referencedBill.amount)}
                  </Typography>
                </Box>
              </Box>
              <TableContainer sx={{ border: '1px solid #CBD5E1' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>#</TableCell>
                      <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Product</TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Case / Qty</TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Rate</TableCell>
                      <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Amount</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(referencedBill.products || []).map((item: any, idx: number) => (
                      <TableRow key={idx}>
                        <TableCell sx={{ fontSize: '12px' }}>{idx + 1}</TableCell>
                        <TableCell sx={{ fontSize: '12px', fontWeight: 600 }}>{item.particular || item.name}</TableCell>
                        <TableCell align="right" sx={{ fontSize: '12px' }}>{item.quantity}</TableCell>
                        <TableCell align="right" sx={{ fontSize: '12px' }}>{formatInr(item.rate)}</TableCell>
                        <TableCell align="right" sx={{ fontSize: '12px', fontWeight: 700 }}>{formatInr(item.amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2, py: 1, bgcolor: '#EDF4FB', borderTop: '1px solid #B0C4DE' }}>
          {referencedBill && (
            <Button
              size="small"
              variant="contained"
              onClick={handlePrintReferencedBill}
              startIcon={<PrintOutlinedIcon sx={{ fontSize: 15 }} />}
              sx={{ bgcolor: '#1E3A8A', textTransform: 'none', fontWeight: 700 }}
            >
              Print Bill
            </Button>
          )}
          <Button
            size="small"
            onClick={() => setBillModalOpen(false)}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <BillPrintModal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        bill={billForPrint}
      />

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
