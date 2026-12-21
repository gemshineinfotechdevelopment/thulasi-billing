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
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import {
  CustomersApi,
  CompaniesApi,
  TransactionsApi,
  type TransactionRecord,
} from '../services/api';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';

const getTodayIso = () => new Date().toISOString().split('T')[0];

export const CashEntryPage: FC = () => {
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);
  const [entries, setEntries] = useState<TransactionRecord[]>([]);
  const [partySuggestions, setPartySuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [voucherNo, setVoucherNo] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayIso);
  const [cashType, setCashType] = useState<'RECEIPT' | 'PAYMENT'>('RECEIPT');
  const [partyName, setPartyName] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'BANK'>('CASH');
  const [amount, setAmount] = useState<string>('');
  const [narration, setNarration] = useState<string>('');

  // Filter / Search State
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterType, setFilterType] = useState<'ALL' | 'RECEIPT' | 'PAYMENT'>('ALL');

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const loadData = async (yearVal: number = selectedYear) => {
    setLoading(true);
    try {
      const [txRes, nextRes, custRes, compRes] = await Promise.all([
        TransactionsApi.getAll('CASH', yearVal).catch(() => []),
        TransactionsApi.getNextVoucherNo('CASH', yearVal).catch(() => ({ nextVoucherNo: 'CE-1001' })),
        CustomersApi.getAll(yearVal).catch(() => []),
        CompaniesApi.getAll().catch(() => []),
      ]);

      setEntries(Array.isArray(txRes) ? txRes : []);
      if (!editingId) {
        setVoucherNo(nextRes?.nextVoucherNo || 'CE-1001');
      }

      const names = new Set<string>();
      if (Array.isArray(custRes)) {
        custRes.forEach((c: any) => {
          if (c?.name?.trim()) names.add(c.name.trim());
        });
      }
      if (Array.isArray(compRes)) {
        compRes.forEach((c: any) => {
          if (c?.name?.trim()) names.add(c.name.trim());
        });
      }
      setPartySuggestions(Array.from(names).sort((a, b) => a.localeCompare(b)));
    } catch (err) {
      console.error('Failed to load cash entries:', err);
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
    window.addEventListener(YEAR_CHANGE_EVENT, onYearChange);
    return () => window.removeEventListener(YEAR_CHANGE_EVENT, onYearChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetForm = async () => {
    setEditingId(null);
    setDate(getTodayIso());
    setCashType('RECEIPT');
    setPartyName('');
    setPaymentMode('CASH');
    setAmount('');
    setNarration('');
    try {
      const nextRes = await TransactionsApi.getNextVoucherNo('CASH', selectedYear);
      setVoucherNo(nextRes?.nextVoucherNo || 'CE-1001');
    } catch {
      setVoucherNo('CE-1001');
    }
  };

  const handleSave = async () => {
    if (!partyName.trim()) {
      setToast({ open: true, message: 'Please enter Party / Account Name.', severity: 'error' });
      return;
    }
    const parsedAmt = parseFloat(amount);
    if (isNaN(parsedAmt) || parsedAmt <= 0) {
      setToast({ open: true, message: 'Please enter a valid Amount greater than 0.', severity: 'error' });
      return;
    }

    setSaving(true);
    try {
      const payload: Partial<TransactionRecord> = {
        entryType: 'CASH',
        voucherNo: voucherNo.trim(),
        date,
        year: selectedYear,
        cashType,
        partyName: partyName.trim(),
        paymentMode,
        amount: parsedAmt,
        narration: narration.trim(),
      };

      if (editingId) {
        await TransactionsApi.update(editingId, payload);
        setToast({ open: true, message: 'Cash Entry updated successfully!', severity: 'success' });
      } else {
        await TransactionsApi.create(payload);
        setToast({ open: true, message: 'Cash Entry saved successfully!', severity: 'success' });
      }

      await resetForm();
      await loadData(selectedYear);
      window.dispatchEvent(new Event('thulasi_bill_saved'));
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to save Cash Entry.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (entry: TransactionRecord) => {
    setEditingId(entry._id || null);
    setVoucherNo(entry.voucherNo || '');
    setDate(entry.date || getTodayIso());
    setCashType(entry.cashType === 'PAYMENT' ? 'PAYMENT' : 'RECEIPT');
    setPartyName(entry.partyName || '');
    setPaymentMode(entry.paymentMode || 'CASH');
    setAmount(String(entry.amount || ''));
    setNarration(entry.narration || '');
  };

  const handleDelete = async (entry: TransactionRecord) => {
    if (!entry._id) return;
    if (!window.confirm(`Delete Cash Entry ${entry.voucherNo} (${entry.partyName})?`)) return;
    try {
      await TransactionsApi.delete(entry._id);
      if (editingId === entry._id) {
        await resetForm();
      }
      setToast({ open: true, message: 'Cash Entry deleted.', severity: 'success' });
      await loadData(selectedYear);
      window.dispatchEvent(new Event('thulasi_bill_saved'));
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to delete Cash Entry.', severity: 'error' });
    }
  };

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (filterType !== 'ALL' && e.cashType !== filterType) return false;
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        return (
          e.voucherNo.toLowerCase().includes(term) ||
          (e.partyName || '').toLowerCase().includes(term) ||
          (e.narration || '').toLowerCase().includes(term) ||
          (e.date || '').toLowerCase().includes(term)
        );
      }
      return true;
    });
  }, [entries, filterType, searchTerm]);

  const totalReceipt = useMemo(
    () => entries.filter((e) => e.cashType !== 'PAYMENT').reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [entries]
  );

  const totalPayment = useMemo(
    () => entries.filter((e) => e.cashType === 'PAYMENT').reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [entries]
  );

  const netCash = totalReceipt - totalPayment;

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #9BB3CC',
          borderRadius: '4px',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)',
          overflow: 'hidden',
        }}
      >
        {/* Header Bar */}
        <Box
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            px: 1.5,
            py: 0.8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AccountBalanceWalletRoundedIcon sx={{ fontSize: 18, color: '#047857' }} />
            <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
              Transaction — Cash Entry ({selectedYear})
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Chip
              size="small"
              label={`Cash In: ₹${totalReceipt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
              sx={{ bgcolor: '#DCFCE7', color: '#166534', fontWeight: 700, fontSize: '11px', border: '1px solid #86EFAC' }}
            />
            <Chip
              size="small"
              label={`Cash Out: ₹${totalPayment.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
              sx={{ bgcolor: '#FEE2E2', color: '#991B1B', fontWeight: 700, fontSize: '11px', border: '1px solid #FCA5A5' }}
            />
            <Chip
              size="small"
              label={`Net Cash: ₹${netCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
              sx={{ bgcolor: '#EFF6FF', color: '#1E40AF', fontWeight: 800, fontSize: '11px', border: '1px solid #BFDBFE' }}
            />
          </Box>
        </Box>

        <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* Cash Entry Form */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">
              {editingId ? `Edit Cash Entry (${voucherNo})` : 'New Cash Entry (Receipt / Payment)'}
            </legend>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: '130px 145px 175px 1fr 130px 145px' },
                gap: 1.2,
                mb: 1.2,
              }}
            >
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Voucher No
                </Typography>
                <input
                  type="text"
                  className="erp-input"
                  value={voucherNo}
                  onChange={(e) => setVoucherNo(e.target.value)}
                  placeholder="CE-1001"
                  style={{ width: '100%', fontWeight: 700 }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Date <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <input
                  type="date"
                  className="erp-input"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Entry Type
                </Typography>
                <select
                  className="erp-input"
                  value={cashType}
                  onChange={(e) => setCashType(e.target.value as 'RECEIPT' | 'PAYMENT')}
                  style={{
                    width: '100%',
                    fontWeight: 700,
                    color: cashType === 'RECEIPT' ? '#166534' : '#991B1B',
                    backgroundColor: cashType === 'RECEIPT' ? '#F0FDF4' : '#FEF2F2',
                  }}
                >
                  <option value="RECEIPT">Receipt (Credit / Cash In)</option>
                  <option value="PAYMENT">Payment (Debit / Cash Out)</option>
                </select>
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Party / Account Name <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <Autocomplete
                  freeSolo
                  size="small"
                  options={partySuggestions}
                  value={partyName}
                  inputValue={partyName}
                  onInputChange={(_, val) => setPartyName(val)}
                  onChange={(_, val) => setPartyName(val || '')}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Select customer or type account name..."
                      sx={{
                        bgcolor: '#FFFFFF',
                        '& .MuiOutlinedInput-root': { height: '28px', fontSize: '12px', padding: '0 6px' },
                      }}
                    />
                  )}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Mode
                </Typography>
                <select
                  className="erp-input"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as 'CASH' | 'UPI' | 'BANK')}
                  style={{ width: '100%', fontWeight: 600 }}
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK">Bank</option>
                </select>
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Amount (₹) <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <input
                  type="number"
                  className="erp-input"
                  min={0}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  style={{ width: '100%', textAlign: 'right', fontWeight: 800, color: '#0F172A' }}
                />
              </Box>
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <input
                type="text"
                className="erp-input"
                placeholder="Narration / Particulars / Remarks..."
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                style={{ flex: 1, minWidth: '240px' }}
              />
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                {editingId && (
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<ClearRoundedIcon />}
                    onClick={resetForm}
                    sx={{ textTransform: 'none', fontWeight: 700, fontSize: '12px', borderColor: '#94A3B8', color: '#334155' }}
                  >
                    Cancel Edit
                  </Button>
                )}
                <Button
                  variant="contained"
                  size="small"
                  startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <SaveRoundedIcon />}
                  disabled={saving}
                  onClick={handleSave}
                  sx={{
                    bgcolor: '#741748',
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '12px',
                    px: 2,
                    '&:hover': { bgcolor: '#580e34' },
                  }}
                >
                  {saving ? 'Saving...' : editingId ? 'Update Cash Entry' : 'Save Cash Entry'}
                </Button>
              </Box>
            </Box>
          </fieldset>

          {/* Cash Entries Register */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">Cash Entry Register ({filteredEntries.length})</legend>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.2, flexWrap: 'wrap' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Search voucher #, party, narration..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{ width: '250px', maxWidth: '100%' }}
                />
                <select
                  className="erp-input"
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value as 'ALL' | 'RECEIPT' | 'PAYMENT')}
                  style={{ fontWeight: 600 }}
                >
                  <option value="ALL">All Types</option>
                  <option value="RECEIPT">Receipt (Credit / Cash In)</option>
                  <option value="PAYMENT">Payment (Debit / Cash Out)</option>
                </select>
              </Box>

              <Button
                size="small"
                startIcon={<RefreshRoundedIcon />}
                onClick={() => loadData(selectedYear)}
                sx={{ bgcolor: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E40AF', textTransform: 'none', fontWeight: 700 }}
              >
                Refresh
              </Button>
            </Box>

            <TableContainer sx={{ border: '1px solid #B0C4DE', borderRadius: '3px', bgcolor: '#FFFFFF', maxHeight: '420px' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Voucher #</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Date</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Type</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Party / Account</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Mode</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Narration</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Amount (₹)</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 3 }}>
                        <CircularProgress size={22} sx={{ color: '#1E40AF' }} />
                      </TableCell>
                    </TableRow>
                  ) : filteredEntries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 3, color: '#64748B' }}>
                        No cash entries recorded for {selectedYear}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredEntries.map((entry) => (
                      <TableRow key={entry._id || entry.voucherNo} hover>
                        <TableCell sx={{ fontWeight: 800, color: '#1E40AF' }}>{entry.voucherNo}</TableCell>
                        <TableCell>{entry.date}</TableCell>
                        <TableCell align="center">
                          <Chip
                            size="small"
                            label={entry.cashType === 'PAYMENT' ? 'Payment' : 'Receipt'}
                            sx={{
                              height: '20px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                              bgcolor: entry.cashType === 'PAYMENT' ? '#FEE2E2' : '#DCFCE7',
                              color: entry.cashType === 'PAYMENT' ? '#991B1B' : '#166534',
                            }}
                          />
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{entry.partyName}</TableCell>
                        <TableCell align="center">{entry.paymentMode || 'CASH'}</TableCell>
                        <TableCell sx={{ color: '#475569' }}>{entry.narration || '-'}</TableCell>
                        <TableCell
                          align="right"
                          sx={{
                            fontWeight: 800,
                            color: entry.cashType === 'PAYMENT' ? '#DC2626' : '#047857',
                          }}
                        >
                          ₹{Number(entry.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="center">
                          <Box sx={{ display: 'inline-flex', gap: 0.3 }}>
                            <IconButton size="small" color="primary" onClick={() => handleEdit(entry)}>
                              <EditRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                            <IconButton size="small" color="error" onClick={() => handleDelete(entry)}>
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </fieldset>
        </Box>
      </Box>

      <Snackbar open={toast.open} autoHideDuration={3500} onClose={() => setToast((p) => ({ ...p, open: false }))}>
        <Alert severity={toast.severity} onClose={() => setToast((p) => ({ ...p, open: false }))}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default CashEntryPage;
