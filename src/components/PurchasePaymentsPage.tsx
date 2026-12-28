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
  IconButton,
  CircularProgress,
  Autocomplete,
  TextField,
  Chip,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Snackbar,
  Alert,
} from '@mui/material';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import PictureAsPdfRoundedIcon from '@mui/icons-material/PictureAsPdfRounded';
import html2pdf from 'html2pdf.js';
import {
  InventoryApi,
  PurchasePaymentsApi,
  type PurchaseEntryRecord,
  type PurchasePaymentMode,
  type PurchasePaymentRecord,
} from '../services/api';
import { getStoredSettings } from './SettingsPage';
import { triggerBrowserPrint } from '../utils/printUtils';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';
import { formatDisplayDate, formatInr, getTodayIsoDate } from './wholesale/wholesaleFormatters';

const PAYMENT_MODES: PurchasePaymentMode[] = [
  'Cash',
  'Bank Transfer',
  'UPI',
  'Cheque',
  'Other',
];

interface EnrichedPurchase extends PurchaseEntryRecord {
  paidAmount: number;
  balanceAmount: number;
  status: 'PAID' | 'PARTIAL' | 'PENDING';
  linkedPayments: PurchasePaymentRecord[];
}

export const PurchasePaymentsPage: FC = () => {
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);
  const [purchases, setPurchases] = useState<PurchaseEntryRecord[]>([]);
  const [payments, setPayments] = useState<PurchasePaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Payment Form State
  const amountInputRef = useRef<HTMLInputElement>(null);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [paymentNumber, setPaymentNumber] = useState<string>('PPAY-001');
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState<string>(getTodayIsoDate);
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<PurchasePaymentMode>('Cash');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Right panel filters
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNPAID' | 'PAID'>('ALL');
  const [viewPurchase, setViewPurchase] = useState<EnrichedPurchase | null>(null);

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const loadData = async (yearVal: number = selectedYear) => {
    setLoading(true);
    try {
      const [purchList, payList, nextRes] = await Promise.all([
        InventoryApi.getPurchases(yearVal).catch(() => []),
        PurchasePaymentsApi.getAll(yearVal).catch(() => []),
        PurchasePaymentsApi.getNextPaymentNumber().catch(() => ({ nextPaymentNumber: 'PPAY-001' })),
      ]);

      setPurchases(Array.isArray(purchList) ? purchList : []);
      setPayments(Array.isArray(payList) ? payList : []);
      if (!editingPaymentId) {
        setPaymentNumber(nextRes?.nextPaymentNumber || 'PPAY-001');
      }
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to load purchase payments.',
        severity: 'error',
      });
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

  const paymentsByPurchaseId = useMemo(() => {
    const map = new Map<string, PurchasePaymentRecord[]>();
    for (const pay of payments) {
      const pid = String(pay.purchaseId || '');
      if (!pid) continue;
      const arr = map.get(pid) || [];
      arr.push(pay);
      map.set(pid, arr);
    }
    return map;
  }, [payments]);

  const enrichedPurchases = useMemo<EnrichedPurchase[]>(() => {
    return purchases.map((p) => {
      const pid = String(p._id || '');
      const linked = paymentsByPurchaseId.get(pid) || [];
      const total = Math.round((Number(p.totalAmount) || 0) * 100) / 100;
      const paid = Math.round(
        linked.reduce((s, pay) => s + (Number(pay.paymentAmount) || 0), 0) * 100
      ) / 100;
      const balance = Math.round(Math.max(0, total - paid) * 100) / 100;
      const status: EnrichedPurchase['status'] =
        total > 0 && balance <= 0.01 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING';
      return {
        ...p,
        paidAmount: paid,
        balanceAmount: balance,
        status,
        linkedPayments: linked,
      };
    });
  }, [purchases, paymentsByPurchaseId]);

  const selectedPurchase = useMemo(
    () => enrichedPurchases.find((p) => String(p._id) === selectedPurchaseId) || null,
    [enrichedPurchases, selectedPurchaseId]
  );

  const summary = useMemo(() => {
    const totalPurchaseAmt = enrichedPurchases.reduce((s, p) => s + (Number(p.totalAmount) || 0), 0);
    const totalPaidAmt = enrichedPurchases.reduce((s, p) => s + p.paidAmount, 0);
    const totalBalanceAmt = enrichedPurchases.reduce((s, p) => s + p.balanceAmount, 0);
    return {
      count: enrichedPurchases.length,
      totalPurchaseAmt,
      totalPaidAmt,
      totalBalanceAmt,
    };
  }, [enrichedPurchases]);

  const filteredPurchases = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return enrichedPurchases.filter((p) => {
      if (statusFilter === 'UNPAID' && p.status === 'PAID') return false;
      if (statusFilter === 'PAID' && p.status !== 'PAID') return false;
      if (term) {
        const match =
          (p.purchaseNo || '').toLowerCase().includes(term) ||
          (p.supplierName || '').toLowerCase().includes(term) ||
          (p.invoiceNo || '').toLowerCase().includes(term) ||
          (p.items || []).some((it) => (it.productName || '').toLowerCase().includes(term));
        if (!match) return false;
      }
      return true;
    });
  }, [enrichedPurchases, searchTerm, statusFilter]);

  const filteredPayments = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return payments;
    return payments.filter(
      (pay) =>
        (pay.paymentNumber || '').toLowerCase().includes(term) ||
        (pay.purchaseNo || '').toLowerCase().includes(term) ||
        (pay.supplierName || '').toLowerCase().includes(term) ||
        (pay.paymentMode || '').toLowerCase().includes(term) ||
        (pay.transactionReferenceNumber || '').toLowerCase().includes(term) ||
        (pay.notes || '').toLowerCase().includes(term)
    );
  }, [payments, searchTerm]);

  const resetForm = async () => {
    setEditingPaymentId(null);
    setSelectedPurchaseId('');
    setPaymentDate(getTodayIsoDate());
    setPaymentAmount('');
    setPaymentMode('Cash');
    setTransactionRef('');
    setNotes('');
    try {
      const nextRes = await PurchasePaymentsApi.getNextPaymentNumber();
      setPaymentNumber(nextRes?.nextPaymentNumber || 'PPAY-001');
    } catch {
      setPaymentNumber('PPAY-001');
    }
  };

  const handleSavePayment = async () => {
    if (!selectedPurchase?._id) {
      setToast({ open: true, message: 'Please select a Purchase Entry.', severity: 'error' });
      return;
    }
    const amt = parseFloat(paymentAmount);
    if (isNaN(amt) || amt <= 0) {
      setToast({ open: true, message: 'Please enter a valid Paid Amount (> 0).', severity: 'error' });
      return;
    }
    if (!paymentDate) {
      setToast({ open: true, message: 'Please select Payment Date.', severity: 'error' });
      return;
    }

    setSaving(true);
    try {
      if (editingPaymentId) {
        await PurchasePaymentsApi.update(editingPaymentId, {
          purchaseId: selectedPurchase._id,
          paymentDate,
          paymentAmount: amt,
          paymentMode,
          transactionReferenceNumber: transactionRef.trim(),
          notes: notes.trim(),
        });
        setToast({
          open: true,
          message: `Payment ${paymentNumber} updated for ${selectedPurchase.purchaseNo}!`,
          severity: 'success',
        });
      } else {
        await PurchasePaymentsApi.create({
          purchaseId: selectedPurchase._id,
          paymentDate,
          paymentAmount: amt,
          paymentMode,
          transactionReferenceNumber: transactionRef.trim(),
          notes: notes.trim(),
          paymentNumber: paymentNumber.trim(),
        });
        setToast({
          open: true,
          message: `Paid ${formatInr(amt)} for ${selectedPurchase.purchaseNo} (${selectedPurchase.supplierName}).`,
          severity: 'success',
        });
      }

      window.dispatchEvent(new Event('thulasi_purchase_payments_updated'));
      await resetForm();
      await loadData(selectedYear);
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to save purchase payment.',
        severity: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSelectForPayment = (p: EnrichedPurchase) => {
    if (!p._id) return;
    setEditingPaymentId(null);
    setSelectedPurchaseId(p._id);
    setPaymentAmount(p.balanceAmount > 0 ? String(p.balanceAmount) : '');
    setTimeout(() => {
      amountInputRef.current?.focus();
      amountInputRef.current?.select();
    }, 60);
  };

  const handleEditPayment = (pay: PurchasePaymentRecord) => {
    setEditingPaymentId(pay._id);
    setPaymentNumber(pay.paymentNumber);
    setSelectedPurchaseId(String(pay.purchaseId || ''));
    setPaymentDate(pay.paymentDate || getTodayIsoDate());
    setPaymentAmount(String(pay.paymentAmount || ''));
    setPaymentMode(pay.paymentMode || 'Cash');
    setTransactionRef(pay.transactionReferenceNumber || '');
    setNotes(pay.notes || '');
  };

  const handleDeletePayment = async (pay: PurchasePaymentRecord) => {
    if (
      !window.confirm(
        `Delete payment ${pay.paymentNumber} (${formatInr(pay.paymentAmount)}) for ${pay.purchaseNo}?`
      )
    ) {
      return;
    }
    try {
      await PurchasePaymentsApi.delete(pay._id);
      if (editingPaymentId === pay._id) {
        await resetForm();
      }
      window.dispatchEvent(new Event('thulasi_purchase_payments_updated'));
      setToast({
        open: true,
        message: `Deleted payment ${pay.paymentNumber}.`,
        severity: 'success',
      });
      await loadData(selectedYear);
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to delete payment.',
        severity: 'error',
      });
    }
  };

  const editingOldPayment = editingPaymentId
    ? payments.find((p) => p._id === editingPaymentId)
    : null;
  const editingSamePurchase =
    editingOldPayment && String(editingOldPayment.purchaseId) === selectedPurchaseId;
  const currentTotal = Number(selectedPurchase?.totalAmount || 0);
  const effectiveAlreadyPaid = Math.max(
    0,
    (selectedPurchase?.paidAmount || 0) -
      (editingSamePurchase ? Number(editingOldPayment?.paymentAmount || 0) : 0)
  );
  const remainingBeforeThisPay = Math.max(0, currentTotal - effectiveAlreadyPaid);
  const enteredAmt = parseFloat(paymentAmount) || 0;
  const projectedBalanceAfter = Math.max(0, remainingBeforeThisPay - enteredAmt);

  const buildPurchaseStatementHtml = (p: EnrichedPurchase): string => {
    const settings = getStoredSettings();
    const esc = (s: any) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const totalCases = (p.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0);

    const itemRows = (p.items || [])
      .map(
        (it, idx) => `
          <tr>
            <td style="text-align:center;padding:5px;border:1px solid #CBD5E1;">${idx + 1}</td>
            <td style="padding:5px;border:1px solid #CBD5E1;font-weight:600;">${esc(it.productName)}</td>
            <td style="text-align:center;padding:5px;border:1px solid #CBD5E1;">${esc(it.unit || 'Case')}</td>
            <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;">${Number(it.quantity || 0)}</td>
            <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;">₹${Number(it.rate || 0).toFixed(2)}</td>
            <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;font-weight:700;">${esc(formatInr(it.amount || 0))}</td>
          </tr>
        `
      )
      .join('');

    const sortedPays = [...(p.linkedPayments || [])].sort((a, b) => {
      const da = String(a.paymentDate || '');
      const db = String(b.paymentDate || '');
      if (da !== db) return da.localeCompare(db);
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    });

    let runningBal = Number(p.totalAmount) || 0;
    const payRows = sortedPays
      .map((pay, idx) => {
        const amt = Number(pay.paymentAmount) || 0;
        runningBal = Math.max(0, Math.round((runningBal - amt) * 100) / 100);
        return `
          <tr>
            <td style="text-align:center;padding:5px;border:1px solid #CBD5E1;">${idx + 1}</td>
            <td style="padding:5px;border:1px solid #CBD5E1;font-weight:700;color:#1E40AF;">${esc(pay.paymentNumber)}</td>
            <td style="padding:5px;border:1px solid #CBD5E1;font-weight:600;">${esc(formatDisplayDate(pay.paymentDate))}</td>
            <td style="padding:5px;border:1px solid #CBD5E1;">${esc(pay.paymentMode)}</td>
            <td style="padding:5px;border:1px solid #CBD5E1;">${esc([pay.transactionReferenceNumber, pay.notes].filter(Boolean).join(' • ') || '-')}</td>
            <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;font-weight:700;color:#15803D;">${esc(formatInr(amt))}</td>
            <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;font-weight:800;color:${runningBal <= 0.01 ? '#15803D' : '#B91C1C'};">${esc(formatInr(runningBal))}</td>
          </tr>
        `;
      })
      .join('');

    return `
      <div style="font-family:Arial,sans-serif;font-size:11px;color:#0F172A;">
        <div style="border-bottom:2px solid #1E3A8A;padding-bottom:8px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:flex-end;">
          <div>
            <h2 style="margin:0;color:#1E3A8A;font-size:16px;">${esc(settings.companyName || 'THULASI CRACKERS')}</h2>
            <div style="font-size:11px;color:#475569;margin-top:2px;">PURCHASE &amp; PAYMENT STATEMENT</div>
          </div>
          <div style="text-align:right;font-size:11px;">
            <div><strong>Purchase #:</strong> ${esc(p.purchaseNo)}</div>
            <div><strong>Purchase Date:</strong> ${esc(formatDisplayDate(p.date))}</div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:4px;padding:8px 10px;margin-bottom:12px;">
          <div>
            <div><strong>Supplier Name:</strong> ${esc(p.supplierName)}</div>
            <div><strong>Invoice #:</strong> ${esc(p.invoiceNo || '-')} | <strong>Destination:</strong> ${esc(p.destination || 'Godown')}</div>
          </div>
          <div style="text-align:right;">
            <div><strong>Purchase Total:</strong> ${esc(formatInr(p.totalAmount || 0))}</div>
            <div><strong>Paid Amount:</strong> <span style="color:#15803D;font-weight:700;">${esc(formatInr(p.paidAmount))}</span></div>
            <div><strong>Balance Payable:</strong> <span style="color:#B91C1C;font-weight:800;">${esc(formatInr(p.balanceAmount))}</span></div>
          </div>
        </div>

        <div style="font-weight:800;margin-bottom:5px;color:#1E3A8A;">Purchased Product Details</div>
        <table style="width:100%;border-collapse:collapse;font-size:10.5px;margin-bottom:14px;">
          <thead>
            <tr style="background:#1E3A8A;color:#FFFFFF;">
              <th style="padding:5px;border:1px solid #1E3A8A;width:30px;">#</th>
              <th style="padding:5px;border:1px solid #1E3A8A;text-align:left;">Product Name</th>
              <th style="padding:5px;border:1px solid #1E3A8A;">Unit</th>
              <th style="padding:5px;border:1px solid #1E3A8A;text-align:right;">Case</th>
              <th style="padding:5px;border:1px solid #1E3A8A;text-align:right;">Rate (₹)</th>
              <th style="padding:5px;border:1px solid #1E3A8A;text-align:right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${itemRows || '<tr><td colspan="6" style="text-align:center;padding:10px;border:1px solid #CBD5E1;">No products</td></tr>'}
            <tr style="background:#F1F5F9;font-weight:800;">
              <td colspan="3" style="text-align:right;padding:5px;border:1px solid #CBD5E1;">Total:</td>
              <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;">${totalCases}</td>
              <td style="padding:5px;border:1px solid #CBD5E1;"></td>
              <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;">${esc(formatInr(p.totalAmount || 0))}</td>
            </tr>
          </tbody>
        </table>

        <div style="font-weight:800;margin-bottom:5px;color:#15803D;">Payment History (Paid Dates &amp; Balance)</div>
        <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
          <thead>
            <tr style="background:#E2E8F0;color:#0F172A;">
              <th style="padding:5px;border:1px solid #CBD5E1;width:30px;">#</th>
              <th style="padding:5px;border:1px solid #CBD5E1;text-align:left;">Pay #</th>
              <th style="padding:5px;border:1px solid #CBD5E1;text-align:left;">Payment Date</th>
              <th style="padding:5px;border:1px solid #CBD5E1;text-align:left;">Mode</th>
              <th style="padding:5px;border:1px solid #CBD5E1;text-align:left;">Ref / Notes</th>
              <th style="padding:5px;border:1px solid #CBD5E1;text-align:right;">Paid Amount (₹)</th>
              <th style="padding:5px;border:1px solid #CBD5E1;text-align:right;">Balance (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${payRows || '<tr><td colspan="7" style="text-align:center;padding:10px;border:1px solid #CBD5E1;">No payments recorded yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  };

  const handlePrintPurchaseStatement = (p: EnrichedPurchase) => {
    triggerBrowserPrint(`
      <!doctype html>
      <html>
        <head>
          <title>Purchase Payment - ${p.purchaseNo}</title>
          <style>
            @page { size: A4 portrait; margin: 10mm; }
            * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            body { margin: 0; font-family: Arial, sans-serif; color: #0F172A; }
          </style>
        </head>
        <body>${buildPurchaseStatementHtml(p)}</body>
      </html>
    `);
  };

  const handleDownloadPurchaseStatement = async (p: EnrichedPurchase) => {
    try {
      const container = document.createElement('div');
      container.style.width = '680px';
      container.style.maxWidth = '680px';
      container.style.boxSizing = 'border-box';
      container.style.padding = '10px';
      container.style.backgroundColor = '#FFFFFF';
      container.innerHTML = buildPurchaseStatementHtml(p);

      const safeSupplier = (p.supplierName || 'Supplier').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safePurch = (p.purchaseNo || 'PUR').replace(/[^a-zA-Z0-9_-]/g, '_');

      await html2pdf()
        .set({
          margin: [10, 10, 10, 10],
          filename: `Purchase_Payment_${safePurch}_${safeSupplier}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, width: 680, windowWidth: 680, backgroundColor: '#FFFFFF' },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        })
        .from(container)
        .save();

      setToast({ open: true, message: `Downloaded ${p.purchaseNo} statement PDF.`, severity: 'success' });
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to download PDF.', severity: 'error' });
    }
  };

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      {/* Top KPI Summary Bar */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' },
          gap: 1.2,
          mb: 1.2,
        }}
      >
        <Box sx={{ p: 1.1, bgcolor: '#FFFFFF', border: '1px solid #9BB3CC', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
            Total Purchases ({selectedYear})
          </Typography>
          <Typography sx={{ fontSize: '17px', fontWeight: 900, color: '#0F172A', mt: 0.2 }}>
            {summary.count} Bills
          </Typography>
        </Box>
        <Box sx={{ p: 1.1, bgcolor: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#1E40AF', textTransform: 'uppercase' }}>
            Total Purchase Amount
          </Typography>
          <Typography sx={{ fontSize: '17px', fontWeight: 900, color: '#1E3A8A', mt: 0.2 }}>
            {formatInr(summary.totalPurchaseAmt)}
          </Typography>
        </Box>
        <Box sx={{ p: 1.1, bgcolor: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
            Total Paid Amount
          </Typography>
          <Typography sx={{ fontSize: '17px', fontWeight: 900, color: '#15803D', mt: 0.2 }}>
            {formatInr(summary.totalPaidAmt)}
          </Typography>
        </Box>
        <Box sx={{ p: 1.1, bgcolor: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '4px' }}>
          <Typography sx={{ fontSize: '10.5px', fontWeight: 800, color: '#991B1B', textTransform: 'uppercase' }}>
            Balance Payable
          </Typography>
          <Typography sx={{ fontSize: '17px', fontWeight: 900, color: '#B91C1C', mt: 0.2 }}>
            {formatInr(summary.totalBalanceAmt)}
          </Typography>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '420px 1fr' }, gap: 1.5, alignItems: 'start' }}>
        {/* Left: Manual Purchase Payment Entry Form */}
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
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <PaymentsRoundedIcon sx={{ fontSize: 19, color: '#1E40AF' }} />
              <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                {editingPaymentId ? `Edit Payment (${paymentNumber})` : 'Add Purchase Payment'}
              </Typography>
            </Box>
            <Chip
              size="small"
              label={paymentNumber}
              sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 700, fontSize: '11px', height: '22px' }}
            />
          </Box>

          <Box sx={{ p: 1.5, bgcolor: '#F0F5FA', display: 'flex', flexDirection: 'column', gap: 1.1 }}>
            <Box>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                Select Purchase Entry (Supplier / Bill) *
              </Typography>
              <Autocomplete
                size="small"
                openOnFocus
                options={enrichedPurchases}
                value={selectedPurchase}
                onChange={(_, val) => setSelectedPurchaseId(val?._id ? String(val._id) : '')}
                getOptionLabel={(opt) =>
                  `${opt.purchaseNo} — ${opt.supplierName} (${formatDisplayDate(opt.date)}) • Bal: ${formatInr(opt.balanceAmount)}`
                }
                renderOption={(props, opt) => (
                  <li {...props} key={opt._id || opt.purchaseNo}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: 1 }}>
                      <Box>
                        <Typography sx={{ fontSize: '12px', fontWeight: 700 }}>
                          {opt.purchaseNo} — {opt.supplierName}
                        </Typography>
                        <Typography sx={{ fontSize: '10.5px', color: '#64748B' }}>
                          {formatDisplayDate(opt.date)} • {(opt.items || []).length} products • Total {formatInr(opt.totalAmount)}
                        </Typography>
                      </Box>
                      <Chip
                        size="small"
                        label={opt.balanceAmount <= 0.01 ? 'Paid' : `Bal ${formatInr(opt.balanceAmount)}`}
                        sx={{
                          bgcolor: opt.balanceAmount <= 0.01 ? '#DCFCE7' : '#FEE2E2',
                          color: opt.balanceAmount <= 0.01 ? '#15803D' : '#B91C1C',
                          fontWeight: 700,
                          fontSize: '10.5px',
                          height: '20px',
                        }}
                      />
                    </Box>
                  </li>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Click to select purchase entry..."
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#FFFFFF', fontSize: '12px' } }}
                  />
                )}
              />
            </Box>

            {selectedPurchase && (
              <Box
                sx={{
                  p: 1,
                  bgcolor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '3px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.6,
                }}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#1E40AF' }}>
                    {selectedPurchase.supplierName} ({selectedPurchase.purchaseNo})
                  </Typography>
                  <Typography sx={{ fontSize: '11px', color: '#475569', fontWeight: 600 }}>
                    {formatDisplayDate(selectedPurchase.date)}
                  </Typography>
                </Box>

                {/* Purchased Products Breakdown inside Form */}
                <Box sx={{ maxHeight: '140px', overflowY: 'auto', border: '1px solid #E2E8F0', borderRadius: '2px' }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                        <TableCell sx={{ fontSize: '10.5px', fontWeight: 800, py: 0.4 }}>Product</TableCell>
                        <TableCell align="right" sx={{ fontSize: '10.5px', fontWeight: 800, py: 0.4 }}>Case</TableCell>
                        <TableCell align="right" sx={{ fontSize: '10.5px', fontWeight: 800, py: 0.4 }}>Amount</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {(selectedPurchase.items || []).map((it, idx) => (
                        <TableRow key={`${it.productName}-${idx}`}>
                          <TableCell sx={{ fontSize: '11px', py: 0.35, fontWeight: 600 }}>{it.productName}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '11px', py: 0.35 }}>{it.quantity}</TableCell>
                          <TableCell align="right" sx={{ fontSize: '11px', py: 0.35, fontWeight: 700 }}>
                            {formatInr(it.amount || 0)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>

                <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 0.3 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>Total Amount:</Typography>
                  <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                    {formatInr(currentTotal)}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#15803D' }}>Paid So Far:</Typography>
                  <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#15803D' }}>
                    {formatInr(effectiveAlreadyPaid)}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #CBD5E1', pt: 0.4 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#B91C1C' }}>
                    Balance Payable:
                  </Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 900, color: '#B91C1C' }}>
                    {formatInr(remainingBeforeThisPay)}
                  </Typography>
                </Box>
                {enteredAmt > 0 && (
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #CBD5E1', pt: 0.4 }}>
                    <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#1E40AF' }}>
                      New Balance After Payment:
                    </Typography>
                    <Typography sx={{ fontSize: '12.5px', fontWeight: 900, color: projectedBalanceAfter <= 0.01 ? '#15803D' : '#B91C1C' }}>
                      {formatInr(projectedBalanceAfter)}
                    </Typography>
                  </Box>
                )}
              </Box>
            )}

            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                  Payment Date *
                </Typography>
                <input
                  type="date"
                  className="erp-input"
                  style={{ width: '100%' }}
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                  Payment Mode *
                </Typography>
                <select
                  className="erp-input"
                  style={{ width: '100%', fontWeight: 700 }}
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PurchasePaymentMode)}
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </Box>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
              <Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.3 }}>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700 }}>
                    Manual Paid Amount (₹) *
                  </Typography>
                  {selectedPurchase && remainingBeforeThisPay > 0 && (
                    <Typography
                      onClick={() => setPaymentAmount(String(remainingBeforeThisPay))}
                      sx={{
                        fontSize: '10.5px',
                        fontWeight: 800,
                        color: '#1E40AF',
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      Pay Full
                    </Typography>
                  )}
                </Box>
                <input
                  ref={amountInputRef}
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="Enter amount..."
                  className="erp-input"
                  style={{ width: '100%', fontWeight: 800, fontSize: '13px' }}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  onWheel={(e) => (e.target as HTMLElement).blur()}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                  Transaction Ref No
                </Typography>
                <input
                  type="text"
                  placeholder="UTR / Cheque / Ref"
                  className="erp-input"
                  style={{ width: '100%' }}
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                />
              </Box>
            </Box>

            <Box>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                Notes
              </Typography>
              <input
                type="text"
                placeholder="Optional payment remarks..."
                className="erp-input"
                style={{ width: '100%' }}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Box>

            <Box sx={{ display: 'flex', gap: 1, pt: 0.5 }}>
              <Button
                fullWidth
                variant="contained"
                disabled={saving}
                onClick={handleSavePayment}
                startIcon={<SaveRoundedIcon sx={{ fontSize: 16 }} />}
                sx={{
                  bgcolor: '#15803D',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  textTransform: 'none',
                  fontSize: '12.5px',
                  '&:hover': { bgcolor: '#166534' },
                }}
              >
                {saving ? 'Saving...' : editingPaymentId ? 'Update Payment' : 'Save Payment'}
              </Button>
              <Button
                variant="outlined"
                onClick={resetForm}
                startIcon={<ClearRoundedIcon sx={{ fontSize: 16 }} />}
                sx={{
                  borderColor: '#94A3B8',
                  color: '#334155',
                  bgcolor: '#FFFFFF',
                  fontWeight: 700,
                  textTransform: 'none',
                  fontSize: '12px',
                }}
              >
                Clear
              </Button>
            </Box>
          </Box>
        </Box>

        {/* Right: Purchased Items + Paid/Balance Table & Payment History */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* Purchase Entries & Balance Tracker */}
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
                py: 0.85,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 1,
              }}
            >
              <Typography sx={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                Purchased Products & Payment Balance ({filteredPurchases.length})
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, flexWrap: 'wrap' }}>
                {(['ALL', 'UNPAID', 'PAID'] as const).map((st) => (
                  <Button
                    key={st}
                    size="small"
                    onClick={() => setStatusFilter(st)}
                    sx={{
                      height: '26px',
                      px: 1,
                      fontSize: '11px',
                      fontWeight: 700,
                      textTransform: 'none',
                      bgcolor: statusFilter === st ? '#1E3A8A' : '#FFFFFF',
                      color: statusFilter === st ? '#FFFFFF' : '#334155',
                      border: '1px solid #94A3B8',
                    }}
                  >
                    {st === 'ALL' ? 'All' : st === 'UNPAID' ? 'Balance Pending' : 'Paid'}
                  </Button>
                ))}
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Search supplier, product, purchase #..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{ width: '210px' }}
                />
                <Button
                  size="small"
                  onClick={() => loadData(selectedYear)}
                  startIcon={<RefreshRoundedIcon sx={{ fontSize: 14 }} />}
                  sx={{
                    height: '26px',
                    bgcolor: '#EDF4FB',
                    border: '1px solid #94A3B8',
                    color: '#0F172A',
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'none',
                  }}
                >
                  Refresh
                </Button>
              </Box>
            </Box>

            <TableContainer sx={{ maxHeight: '340px' }}>
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Purchase #</TableCell>
                    <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Date</TableCell>
                    <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Supplier</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Total</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Paid</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Balance</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Status</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                        <CircularProgress size={24} />
                      </TableCell>
                    </TableRow>
                  ) : filteredPurchases.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 4, color: '#64748B', fontSize: '12px' }}>
                        No purchase entries found for {selectedYear}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPurchases.map((p) => {
                      const isSelected = String(p._id) === selectedPurchaseId;
                      return (
                        <TableRow
                          key={p._id || p.purchaseNo}
                          hover
                          sx={{
                            bgcolor: isSelected ? '#EFF6FF' : undefined,
                            '& td': { fontSize: '11.5px', py: 0.7 },
                          }}
                        >
                          <TableCell sx={{ fontWeight: 800, color: '#1E40AF', whiteSpace: 'nowrap' }}>
                            {p.purchaseNo}
                          </TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDisplayDate(p.date)}</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>
                            {p.supplierName}
                            {p.invoiceNo && (
                              <Typography sx={{ fontSize: '10px', color: '#64748B' }}>
                                Inv: {p.invoiceNo}
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                            {formatInr(p.totalAmount || 0)}
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: '#15803D', whiteSpace: 'nowrap' }}>
                            {formatInr(p.paidAmount)}
                          </TableCell>
                          <TableCell
                            align="right"
                            sx={{
                              fontWeight: 900,
                              color: p.balanceAmount <= 0.01 ? '#15803D' : '#B91C1C',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {formatInr(p.balanceAmount)}
                          </TableCell>
                          <TableCell align="center">
                            <Chip
                              size="small"
                              label={p.status === 'PAID' ? 'Paid' : p.status === 'PARTIAL' ? 'Partial' : 'Pending'}
                              sx={{
                                height: '20px',
                                fontSize: '10px',
                                fontWeight: 800,
                                bgcolor:
                                  p.status === 'PAID'
                                    ? '#DCFCE7'
                                    : p.status === 'PARTIAL'
                                    ? '#FEF3C7'
                                    : '#FEE2E2',
                                color:
                                  p.status === 'PAID'
                                    ? '#166534'
                                    : p.status === 'PARTIAL'
                                    ? '#92400E'
                                    : '#B91C1C',
                              }}
                            />
                          </TableCell>
                          <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.45 }}>
                              <Tooltip title="View Product & Payment Details" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => setViewPurchase(p)}
                                  sx={{
                                    p: 0.4,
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
                              <Tooltip title="Download PDF" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => handleDownloadPurchaseStatement(p)}
                                  sx={{
                                    p: 0.4,
                                    borderRadius: '3px',
                                    bgcolor: '#F3E8FF',
                                    border: '1px solid #C4B5FD',
                                    color: '#6D28D9',
                                    '&:hover': { bgcolor: '#E9D5FF' },
                                  }}
                                >
                                  <FileDownloadRoundedIcon sx={{ fontSize: 15 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Print Statement" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => handlePrintPurchaseStatement(p)}
                                  sx={{
                                    p: 0.4,
                                    borderRadius: '3px',
                                    bgcolor: '#EFF6FF',
                                    border: '1px solid #BFDBFE',
                                    color: '#1E40AF',
                                    '&:hover': { bgcolor: '#DBEAFE' },
                                  }}
                                >
                                  <PrintOutlinedIcon sx={{ fontSize: 15 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Add Payment Amount" arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => handleSelectForPayment(p)}
                                  sx={{
                                    p: 0.4,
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

          {/* Recorded Purchase Payments History */}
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
                py: 0.85,
              }}
            >
              <Typography sx={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                Recorded Payment Entries ({filteredPayments.length})
              </Typography>
            </Box>

            <TableContainer sx={{ maxHeight: '260px' }}>
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Pay #</TableCell>
                    <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Date</TableCell>
                    <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Purchase #</TableCell>
                    <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Supplier</TableCell>
                    <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Mode / Ref</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Amount Paid</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredPayments.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 3, color: '#64748B', fontSize: '12px' }}>
                        No purchase payments recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPayments.map((pay) => (
                      <TableRow key={pay._id} hover sx={{ '& td': { fontSize: '11.5px', py: 0.7 } }}>
                        <TableCell sx={{ fontWeight: 800, color: '#1E40AF' }}>{pay.paymentNumber}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDisplayDate(pay.paymentDate)}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{pay.purchaseNo}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{pay.supplierName}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={pay.paymentMode}
                            sx={{ height: '18px', fontSize: '10px', fontWeight: 700, bgcolor: '#EFF6FF', color: '#1E40AF' }}
                          />
                          {pay.transactionReferenceNumber && (
                            <Typography sx={{ fontSize: '10px', color: '#64748B', mt: 0.2 }}>
                              Ref: {pay.transactionReferenceNumber}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 900, color: '#15803D', whiteSpace: 'nowrap' }}>
                          {formatInr(pay.paymentAmount)}
                        </TableCell>
                        <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                          <Tooltip title="Edit Payment" arrow>
                            <IconButton size="small" onClick={() => handleEditPayment(pay)} sx={{ color: '#0369A1' }}>
                              <EditRoundedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete Payment" arrow>
                            <IconButton size="small" color="error" onClick={() => handleDeletePayment(pay)}>
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        </Box>
      </Box>

      {/* View Purchase Products & Payment History Modal */}
      <Dialog open={Boolean(viewPurchase)} onClose={() => setViewPurchase(null)} maxWidth="md" fullWidth>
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
            Purchase &amp; Payment Details — {viewPurchase?.purchaseNo} ({viewPurchase?.supplierName})
          </span>
          {viewPurchase && (
            <Chip
              size="small"
              label={viewPurchase.status === 'PAID' ? 'Paid' : viewPurchase.status === 'PARTIAL' ? 'Partial' : 'Pending'}
              sx={{
                fontWeight: 800,
                bgcolor:
                  viewPurchase.status === 'PAID'
                    ? '#DCFCE7'
                    : viewPurchase.status === 'PARTIAL'
                    ? '#FEF3C7'
                    : '#FEE2E2',
                color:
                  viewPurchase.status === 'PAID'
                    ? '#166534'
                    : viewPurchase.status === 'PARTIAL'
                    ? '#92400E'
                    : '#B91C1C',
              }}
            />
          )}
        </DialogTitle>
        <DialogContent sx={{ p: 2, bgcolor: '#F8FAFC' }}>
          {viewPurchase && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(5, 1fr)' },
                  gap: 1,
                  p: 1,
                  bgcolor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '4px',
                }}
              >
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Supplier Name</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>
                    {viewPurchase.supplierName}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Purchase Date</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800 }}>
                    {formatDisplayDate(viewPurchase.date)}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Purchased Total</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#1E40AF' }}>
                    {formatInr(viewPurchase.totalAmount || 0)}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#15803D', fontWeight: 700 }}>Amount Paid</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#15803D' }}>
                    {formatInr(viewPurchase.paidAmount)}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#B91C1C', fontWeight: 700 }}>Balance Due</Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 900, color: '#B91C1C' }}>
                    {formatInr(viewPurchase.balanceAmount)}
                  </Typography>
                </Box>
              </Box>

              <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#1E3A8A' }}>
                Purchased Product Details ({(viewPurchase.items || []).length} items)
              </Typography>
              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                      <TableCell sx={{ fontWeight: 800 }}>#</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Product Name</TableCell>
                      <TableCell align="center" sx={{ fontWeight: 800 }}>Unit</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>Case</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>Rate (₹)</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>Amount (₹)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(viewPurchase.items || []).map((it, idx) => (
                      <TableRow key={`${it.productName}-${idx}`} hover>
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{it.productName}</TableCell>
                        <TableCell align="center">{it.unit || 'Case'}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>{it.quantity}</TableCell>
                        <TableCell align="right">₹{Number(it.rate || 0).toFixed(2)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>{formatInr(it.amount || 0)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                      <TableCell colSpan={3} align="right" sx={{ fontWeight: 800 }}>Total:</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>
                        {(viewPurchase.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0)}
                      </TableCell>
                      <TableCell />
                      <TableCell align="right" sx={{ fontWeight: 900, color: '#0F172A' }}>
                        {formatInr(viewPurchase.totalAmount || 0)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableContainer>

              <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#15803D' }}>
                Payments Made ({viewPurchase.linkedPayments.length})
              </Typography>
              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#E2E8F0' }}>
                      <TableCell sx={{ fontWeight: 800 }}>Pay #</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Paid Date</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Mode</TableCell>
                      <TableCell sx={{ fontWeight: 800 }}>Ref / Notes</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>Paid Amount (₹)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {viewPurchase.linkedPayments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} align="center" sx={{ py: 2, color: '#64748B' }}>
                          No payments recorded yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      viewPurchase.linkedPayments.map((pay) => (
                        <TableRow key={pay._id} hover>
                          <TableCell sx={{ fontWeight: 700, color: '#1E40AF' }}>{pay.paymentNumber}</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>{formatDisplayDate(pay.paymentDate)}</TableCell>
                          <TableCell>{pay.paymentMode}</TableCell>
                          <TableCell>{[pay.transactionReferenceNumber, pay.notes].filter(Boolean).join(' • ') || '-'}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 900, color: '#15803D' }}>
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
          {viewPurchase && (
            <>
              <Button
                size="small"
                variant="outlined"
                startIcon={<PictureAsPdfRoundedIcon sx={{ fontSize: 15 }} />}
                onClick={() => handleDownloadPurchaseStatement(viewPurchase)}
                sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#B91C1C', color: '#B91C1C' }}
              >
                Download PDF
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<PrintOutlinedIcon sx={{ fontSize: 15 }} />}
                onClick={() => handlePrintPurchaseStatement(viewPurchase)}
                sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#1E40AF', color: '#1E40AF' }}
              >
                Print
              </Button>
            </>
          )}
          <Button
            size="small"
            variant="contained"
            onClick={() => setViewPurchase(null)}
            sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#1E40AF' }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={toast.open} autoHideDuration={3500} onClose={() => setToast((p) => ({ ...p, open: false }))}>
        <Alert severity={toast.severity} onClose={() => setToast((p) => ({ ...p, open: false }))}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default PurchasePaymentsPage;
