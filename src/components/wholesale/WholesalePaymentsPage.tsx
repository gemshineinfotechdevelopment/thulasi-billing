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
  IconButton,
  CircularProgress,
  Autocomplete,
  TextField,
  Chip,
  Snackbar,
  Alert,
} from '@mui/material';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import {
  WholesaleCustomersApi,
  WholesaleLedgerApi,
  type WholesaleCustomerPaymentRecord,
  type WholesaleCustomerRecord,
  type WholesalePaymentMode,
} from '../../services/api';
import { WholesaleSubNavBar, type WholesaleModuleTab } from './WholesaleSubNavBar';
import {
  formatDisplayDate,
  formatInr,
  getBalanceMeta,
  getTodayIsoDate,
} from './wholesaleFormatters';

interface WholesalePaymentsPageProps {
  initialCustomerId?: string;
  onNavigateModule?: (tab: WholesaleModuleTab) => void;
  onViewCustomerLedger?: (customerId: string) => void;
}

const PAYMENT_MODES: WholesalePaymentMode[] = [
  'Cash',
  'Bank Transfer',
  'UPI',
  'Cheque',
  'Other',
];

export const WholesalePaymentsPage: FC<WholesalePaymentsPageProps> = ({
  initialCustomerId,
  onNavigateModule,
  onViewCustomerLedger,
}) => {
  const [customers, setCustomers] = useState<WholesaleCustomerRecord[]>([]);
  const [payments, setPayments] = useState<WholesaleCustomerPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form State
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [paymentNumber, setPaymentNumber] = useState<string>('PAY-001');
  const [selectedCustomer, setSelectedCustomer] = useState<WholesaleCustomerRecord | null>(null);
  const [paymentDate, setPaymentDate] = useState<string>(getTodayIsoDate);
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<WholesalePaymentMode>('Cash');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // History filter
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterCustomerId, setFilterCustomerId] = useState<string>('ALL');

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [custList, payList, nextRes] = await Promise.all([
        WholesaleCustomersApi.getAll().catch(() => []),
        WholesaleLedgerApi.getPayments().catch(() => []),
        WholesaleLedgerApi.getNextPaymentNumber().catch(() => ({ nextPaymentNumber: 'PAY-001' })),
      ]);

      const safeCusts = Array.isArray(custList) ? custList : [];
      setCustomers(safeCusts);
      setPayments(Array.isArray(payList) ? payList : []);
      if (!editingPaymentId) {
        setPaymentNumber(nextRes?.nextPaymentNumber || 'PAY-001');
      }

      if (initialCustomerId) {
        const matched = safeCusts.find((c) => c._id === initialCustomerId);
        if (matched) setSelectedCustomer(matched);
      } else if (selectedCustomer) {
        const refreshed = safeCusts.find((c) => c._id === selectedCustomer._id);
        if (refreshed) setSelectedCustomer(refreshed);
      }
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to load customer payments.',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onRefresh = () => loadData();
    window.addEventListener('thulasi_wholesale_customers_updated', onRefresh);
    window.addEventListener('thulasi_wholesale_ledger_updated', onRefresh);
    return () => {
      window.removeEventListener('thulasi_wholesale_customers_updated', onRefresh);
      window.removeEventListener('thulasi_wholesale_ledger_updated', onRefresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCustomerId]);

  const resetForm = async () => {
    setEditingPaymentId(null);
    setPaymentDate(getTodayIsoDate());
    setPaymentAmount('');
    setPaymentMode('Cash');
    setTransactionRef('');
    setNotes('');
    try {
      const nextRes = await WholesaleLedgerApi.getNextPaymentNumber();
      setPaymentNumber(nextRes?.nextPaymentNumber || 'PAY-001');
    } catch {
      setPaymentNumber('PAY-001');
    }
  };

  const handleSavePayment = async () => {
    if (!selectedCustomer?._id) {
      setToast({ open: true, message: 'Please select a Wholesale Customer.', severity: 'error' });
      return;
    }
    const amt = parseFloat(paymentAmount);
    if (isNaN(amt) || amt <= 0) {
      setToast({ open: true, message: 'Please enter a valid Payment Amount (> 0).', severity: 'error' });
      return;
    }
    if (!paymentDate) {
      setToast({ open: true, message: 'Please select Payment Date.', severity: 'error' });
      return;
    }

    setSaving(true);
    try {
      if (editingPaymentId) {
        await WholesaleLedgerApi.updatePayment(editingPaymentId, {
          customerId: selectedCustomer._id,
          paymentDate,
          paymentAmount: amt,
          paymentMode,
          transactionReferenceNumber: transactionRef.trim(),
          notes: notes.trim(),
        });
        setToast({
          open: true,
          message: `Payment ${paymentNumber} updated & customer ledger recalculated.`,
          severity: 'success',
        });
      } else {
        await WholesaleLedgerApi.createPayment({
          customerId: selectedCustomer._id,
          paymentDate,
          paymentAmount: amt,
          paymentMode,
          transactionReferenceNumber: transactionRef.trim(),
          notes: notes.trim(),
          paymentNumber: paymentNumber.trim(),
        });
        setToast({
          open: true,
          message: `Payment of ${formatInr(amt)} received from ${selectedCustomer.customerName}. Ledger credited!`,
          severity: 'success',
        });
      }

      window.dispatchEvent(new Event('thulasi_wholesale_ledger_updated'));
      await resetForm();
      await loadData();
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to save customer payment.',
        severity: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleEditPayment = (p: WholesaleCustomerPaymentRecord) => {
    const cid = typeof p.customerId === 'object' ? p.customerId?._id : p.customerId;
    const cust = customers.find((c) => c._id === cid) || null;
    setEditingPaymentId(p._id);
    setPaymentNumber(p.paymentNumber);
    setSelectedCustomer(cust);
    setPaymentDate(p.paymentDate);
    setPaymentAmount(String(p.paymentAmount));
    setPaymentMode(p.paymentMode);
    setTransactionRef(p.transactionReferenceNumber || '');
    setNotes(p.notes || '');
  };

  const handleDeletePayment = async (p: WholesaleCustomerPaymentRecord) => {
    if (!window.confirm(`Delete payment ${p.paymentNumber} (${formatInr(p.paymentAmount)}) for ${p.customerName}? Ledger balance will be recalculated.`)) {
      return;
    }
    try {
      await WholesaleLedgerApi.deletePayment(p._id);
      window.dispatchEvent(new Event('thulasi_wholesale_ledger_updated'));
      setToast({
        open: true,
        message: `Deleted payment ${p.paymentNumber} & recalculated ledger.`,
        severity: 'success',
      });
      await loadData();
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to delete payment.',
        severity: 'error',
      });
    }
  };

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      const cid = typeof p.customerId === 'object' ? p.customerId?._id : p.customerId;
      if (filterCustomerId !== 'ALL' && cid !== filterCustomerId) return false;
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const match =
          p.paymentNumber.toLowerCase().includes(term) ||
          p.customerName.toLowerCase().includes(term) ||
          (p.transactionReferenceNumber || '').toLowerCase().includes(term) ||
          (p.notes || '').toLowerCase().includes(term) ||
          p.paymentMode.toLowerCase().includes(term);
        if (!match) return false;
      }
      return true;
    });
  }, [payments, filterCustomerId, searchTerm]);

  const totalFilteredAmount = useMemo(() => {
    return filteredPayments.reduce((sum, p) => sum + (Number(p.paymentAmount) || 0), 0);
  }, [filteredPayments]);

  const prevBalance = Number(selectedCustomer?.outstandingBalance) || 0;
  const enteredAmount = parseFloat(paymentAmount) || 0;
  // When editing an existing payment for the same customer, adjust preview for old payment amount
  const editingOldPayment = editingPaymentId
    ? payments.find((p) => p._id === editingPaymentId)
    : null;
  const editingOldSameCustomer =
    editingOldPayment &&
    (typeof editingOldPayment.customerId === 'object'
      ? editingOldPayment.customerId?._id
      : editingOldPayment.customerId) === selectedCustomer?._id;
  const effectivePrevBalance = editingOldSameCustomer
    ? prevBalance + (Number(editingOldPayment?.paymentAmount) || 0)
    : prevBalance;
  const projectedNewBalance = effectivePrevBalance - enteredAmount;
  const prevMeta = getBalanceMeta(effectivePrevBalance);
  const newMeta = getBalanceMeta(projectedNewBalance);

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      <WholesaleSubNavBar activeModule="Wholesale Payments" onNavigate={onNavigateModule} />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '420px 1fr' }, gap: 1.5, alignItems: 'start' }}>
        {/* Left: Receive Customer Payment Form */}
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
              <PaymentsRoundedIcon sx={{ fontSize: 19, color: '#15803D' }} />
              <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                {editingPaymentId ? `Edit Payment (${paymentNumber})` : 'Customer Payment Entry'}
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
                Wholesale Customer *
              </Typography>
              <Autocomplete
                size="small"
                options={customers}
                value={selectedCustomer}
                onChange={(_, val) => setSelectedCustomer(val)}
                getOptionLabel={(opt) =>
                  `${opt.customerName || opt.companyName || opt.idCode || 'Customer'}${opt.customerName && opt.companyName ? ` (${opt.companyName})` : ''}${opt.mobileNumber ? ` - ${opt.mobileNumber}` : ''}`
                }
                renderOption={(props, opt) => {
                  const meta = getBalanceMeta(opt.outstandingBalance);
                  return (
                    <li {...props} key={opt._id}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: 1 }}>
                        <Box>
                          <Typography sx={{ fontSize: '12px', fontWeight: 700 }}>
                            {opt.customerName || opt.companyName || opt.idCode || 'Customer'}
                          </Typography>
                          <Typography sx={{ fontSize: '10.5px', color: '#64748B' }}>
                            {[opt.companyName, opt.mobileNumber].filter(Boolean).join(' • ')}
                          </Typography>
                        </Box>
                        <Chip
                          size="small"
                          label={meta.label}
                          sx={{
                            bgcolor: meta.bgColor,
                            color: meta.textColor,
                            border: `1px solid ${meta.borderColor}`,
                            fontWeight: 700,
                            fontSize: '10.5px',
                            height: '20px',
                          }}
                        />
                      </Box>
                    </li>
                  );
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Search customer by name, company, mobile..."
                    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#FFFFFF', fontSize: '12px' } }}
                  />
                )}
              />
            </Box>

            {selectedCustomer && (
              <Box
                sx={{
                  p: 1,
                  bgcolor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '3px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.4,
                }}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                    Previous Outstanding:
                  </Typography>
                  <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: prevMeta.textColor }}>
                    {prevMeta.label}
                  </Typography>
                </Box>
                {enteredAmount > 0 && (
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px dashed #CBD5E1', pt: 0.4 }}>
                    <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                      New Outstanding After Payment:
                    </Typography>
                    <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: newMeta.textColor }}>
                      {newMeta.label}
                    </Typography>
                  </Box>
                )}
                {onViewCustomerLedger && (
                  <Button
                    size="small"
                    onClick={() => onViewCustomerLedger(selectedCustomer._id)}
                    startIcon={<ReceiptLongRoundedIcon sx={{ fontSize: 13 }} />}
                    sx={{ alignSelf: 'flex-start', p: 0, mt: 0.3, fontSize: '11px', fontWeight: 700, textTransform: 'none' }}
                  >
                    View Full Customer Ledger
                  </Button>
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
                  onChange={(e) => setPaymentMode(e.target.value as WholesalePaymentMode)}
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
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                  Payment Amount (₹) *
                </Typography>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="0.00"
                  className="erp-input"
                  style={{ width: '100%', fontWeight: 800, fontSize: '13px' }}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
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
                Notes / Remarks
              </Typography>
              <textarea
                rows={2}
                placeholder="Optional payment notes..."
                className="erp-input"
                style={{ width: '100%', resize: 'vertical' }}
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
                startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <SaveRoundedIcon sx={{ fontSize: 16 }} />}
                sx={{
                  bgcolor: '#15803D',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '12px',
                  textTransform: 'none',
                  '&:hover': { bgcolor: '#166534' },
                }}
              >
                {saving ? 'Saving...' : editingPaymentId ? 'Update Payment' : 'Payment Received'}
              </Button>
              {editingPaymentId && (
                <Button
                  variant="outlined"
                  onClick={resetForm}
                  sx={{
                    bgcolor: '#FFFFFF',
                    borderColor: '#94A3B8',
                    color: '#0F172A',
                    fontWeight: 700,
                    fontSize: '12px',
                    textTransform: 'none',
                  }}
                >
                  Cancel
                </Button>
              )}
            </Box>
          </Box>
        </Box>

        {/* Right: Payment History Table */}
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
              <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                Wholesale Payment Receipts
              </Typography>
              <Chip
                size="small"
                label={`Total: ${formatInr(totalFilteredAmount)}`}
                sx={{ bgcolor: '#DCFCE7', color: '#166534', fontWeight: 800, fontSize: '11px', height: '22px' }}
              />
            </Box>

            <Button
              size="small"
              onClick={loadData}
              startIcon={<RefreshRoundedIcon sx={{ fontSize: 15 }} />}
              sx={{
                height: '26px',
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

          <Box
            sx={{
              px: 1.5,
              py: 0.9,
              bgcolor: '#F8FAFC',
              borderBottom: '1px solid #CBD5E1',
              display: 'flex',
              gap: 1,
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                bgcolor: '#FFFFFF',
                border: '1px solid #94A3B8',
                borderRadius: '3px',
                px: 1,
                py: 0.3,
                flex: 1,
                minWidth: '200px',
              }}
            >
              <input
                type="text"
                placeholder="Search payment no, customer, reference, notes..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ border: 'none', outline: 'none', width: '100%', fontSize: '12px' }}
              />
              {searchTerm && (
                <IconButton size="small" onClick={() => setSearchTerm('')} sx={{ p: 0.2 }}>
                  <ClearRoundedIcon sx={{ fontSize: 14 }} />
                </IconButton>
              )}
            </Box>

            <select
              className="erp-input"
              style={{ minWidth: '180px' }}
              value={filterCustomerId}
              onChange={(e) => setFilterCustomerId(e.target.value)}
            >
              <option value="ALL">All Wholesale Customers</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.customerName || c.companyName || c.idCode || 'Customer'}
                </option>
              ))}
            </select>
          </Box>

          <TableContainer sx={{ maxHeight: 'calc(100vh - 280px)' }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Date</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Payment No</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Customer</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Mode</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Ref No</TableCell>
                  <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Amount</TableCell>
                  <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Notes</TableCell>
                  <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                      <CircularProgress size={24} />
                    </TableCell>
                  </TableRow>
                ) : filteredPayments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 4, color: '#64748B', fontSize: '12px' }}>
                      No customer payments recorded yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredPayments.map((p) => (
                    <TableRow key={p._id} hover sx={{ '& td': { fontSize: '12px', py: 0.7 } }}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDisplayDate(p.paymentDate)}</TableCell>
                      <TableCell sx={{ fontWeight: 700, color: '#1E40AF' }}>{p.paymentNumber}</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>{p.customerName}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={p.paymentMode}
                          sx={{ height: '20px', fontSize: '10.5px', fontWeight: 700, bgcolor: '#EFF6FF', color: '#1E40AF' }}
                        />
                      </TableCell>
                      <TableCell>{p.transactionReferenceNumber || '-'}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800, color: '#15803D', whiteSpace: 'nowrap' }}>
                        {formatInr(p.paymentAmount)}
                      </TableCell>
                      <TableCell sx={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.notes || '-'}
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                        <IconButton size="small" onClick={() => handleEditPayment(p)} sx={{ color: '#D97706' }}>
                          <EditRoundedIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                        <IconButton size="small" onClick={() => handleDeletePayment(p)} sx={{ color: '#DC2626' }}>
                          <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      </Box>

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
