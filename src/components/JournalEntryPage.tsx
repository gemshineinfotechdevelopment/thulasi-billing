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
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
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

export const JournalEntryPage: FC = () => {
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);
  const [entries, setEntries] = useState<TransactionRecord[]>([]);
  const [accountSuggestions, setAccountSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [voucherNo, setVoucherNo] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayIso);
  const [debitAccount, setDebitAccount] = useState<string>('');
  const [creditAccount, setCreditAccount] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [narration, setNarration] = useState<string>('');

  const [searchTerm, setSearchTerm] = useState<string>('');

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const loadData = async (yearVal: number = selectedYear) => {
    setLoading(true);
    try {
      const [txRes, nextRes, custRes, compRes] = await Promise.all([
        TransactionsApi.getAll('JOURNAL', yearVal).catch(() => []),
        TransactionsApi.getNextVoucherNo('JOURNAL', yearVal).catch(() => ({ nextVoucherNo: 'JE-1001' })),
        CustomersApi.getAll(yearVal).catch(() => []),
        CompaniesApi.getAll().catch(() => []),
      ]);

      setEntries(Array.isArray(txRes) ? txRes : []);
      if (!editingId) {
        setVoucherNo(nextRes?.nextVoucherNo || 'JE-1001');
      }

      const names = new Set<string>(['Cash A/c', 'Bank A/c', 'Sales A/c', 'Purchase A/c', 'Discount A/c', 'Expenses A/c']);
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
      setAccountSuggestions(Array.from(names).sort((a, b) => a.localeCompare(b)));
    } catch (err) {
      console.error('Failed to load journal entries:', err);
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
    setDebitAccount('');
    setCreditAccount('');
    setAmount('');
    setNarration('');
    try {
      const nextRes = await TransactionsApi.getNextVoucherNo('JOURNAL', selectedYear);
      setVoucherNo(nextRes?.nextVoucherNo || 'JE-1001');
    } catch {
      setVoucherNo('JE-1001');
    }
  };

  const handleSave = async () => {
    if (!debitAccount.trim() || !creditAccount.trim()) {
      setToast({ open: true, message: 'Please enter both Debit Account and Credit Account.', severity: 'error' });
      return;
    }
    if (debitAccount.trim().toLowerCase() === creditAccount.trim().toLowerCase()) {
      setToast({ open: true, message: 'Debit Account and Credit Account cannot be the same.', severity: 'error' });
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
        entryType: 'JOURNAL',
        voucherNo: voucherNo.trim(),
        date,
        year: selectedYear,
        debitAccount: debitAccount.trim(),
        creditAccount: creditAccount.trim(),
        amount: parsedAmt,
        narration: narration.trim(),
      };

      if (editingId) {
        await TransactionsApi.update(editingId, payload);
        setToast({ open: true, message: 'Journal Entry updated successfully!', severity: 'success' });
      } else {
        await TransactionsApi.create(payload);
        setToast({ open: true, message: 'Journal Entry saved successfully!', severity: 'success' });
      }

      await resetForm();
      await loadData(selectedYear);
      window.dispatchEvent(new Event('thulasi_bill_saved'));
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to save Journal Entry.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (entry: TransactionRecord) => {
    setEditingId(entry._id || null);
    setVoucherNo(entry.voucherNo || '');
    setDate(entry.date || getTodayIso());
    setDebitAccount(entry.debitAccount || '');
    setCreditAccount(entry.creditAccount || '');
    setAmount(String(entry.amount || ''));
    setNarration(entry.narration || '');
  };

  const handleDelete = async (entry: TransactionRecord) => {
    if (!entry._id) return;
    if (!window.confirm(`Delete Journal Entry ${entry.voucherNo}?`)) return;
    try {
      await TransactionsApi.delete(entry._id);
      if (editingId === entry._id) {
        await resetForm();
      }
      setToast({ open: true, message: 'Journal Entry deleted.', severity: 'success' });
      await loadData(selectedYear);
      window.dispatchEvent(new Event('thulasi_bill_saved'));
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to delete Journal Entry.', severity: 'error' });
    }
  };

  const filteredEntries = useMemo(() => {
    if (!searchTerm.trim()) return entries;
    const term = searchTerm.toLowerCase().trim();
    return entries.filter(
      (e) =>
        e.voucherNo.toLowerCase().includes(term) ||
        (e.debitAccount || '').toLowerCase().includes(term) ||
        (e.creditAccount || '').toLowerCase().includes(term) ||
        (e.narration || '').toLowerCase().includes(term) ||
        (e.date || '').toLowerCase().includes(term)
    );
  }, [entries, searchTerm]);

  const totalJournalAmount = useMemo(
    () => filteredEntries.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [filteredEntries]
  );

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
            <MenuBookRoundedIcon sx={{ fontSize: 18, color: '#7C3AED' }} />
            <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
              Transaction — Journal Entry ({selectedYear})
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Chip
              size="small"
              label={`Total Dr / Cr: ₹${totalJournalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
              sx={{ bgcolor: '#F3E8FF', color: '#6D28D9', fontWeight: 800, fontSize: '11px', border: '1px solid #DDD6FE' }}
            />
          </Box>
        </Box>

        <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* Journal Entry Form */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">
              {editingId ? `Edit Journal Entry (${voucherNo})` : 'New Journal Entry (Dr / Cr)'}
            </legend>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: '130px 145px 1fr 1fr 150px' },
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
                  placeholder="JE-1001"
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
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF', mb: 0.3 }}>
                  Debit Account (Dr) <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <Autocomplete
                  freeSolo
                  size="small"
                  options={accountSuggestions}
                  value={debitAccount}
                  inputValue={debitAccount}
                  onInputChange={(_, val) => setDebitAccount(val)}
                  onChange={(_, val) => setDebitAccount(val || '')}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Select or enter Debit Account..."
                      sx={{
                        bgcolor: '#FFFFFF',
                        '& .MuiOutlinedInput-root': { height: '28px', fontSize: '12px', padding: '0 6px' },
                      }}
                    />
                  )}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#047857', mb: 0.3 }}>
                  Credit Account (Cr) <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <Autocomplete
                  freeSolo
                  size="small"
                  options={accountSuggestions}
                  value={creditAccount}
                  inputValue={creditAccount}
                  onInputChange={(_, val) => setCreditAccount(val)}
                  onChange={(_, val) => setCreditAccount(val || '')}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Select or enter Credit Account..."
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
                placeholder="Narration / Adjustment details..."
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
                  {saving ? 'Saving...' : editingId ? 'Update Journal Entry' : 'Save Journal Entry'}
                </Button>
              </Box>
            </Box>
          </fieldset>

          {/* Journal Entries Register */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">Journal Entry Register ({filteredEntries.length})</legend>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.2, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="erp-input"
                placeholder="Search voucher #, Dr/Cr account, narration..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ width: '280px', maxWidth: '100%' }}
              />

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
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, color: '#1E40AF' }}>Debit Account (Dr)</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, color: '#047857' }}>Credit Account (Cr)</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Narration</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Amount (₹)</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 3 }}>
                        <CircularProgress size={22} sx={{ color: '#1E40AF' }} />
                      </TableCell>
                    </TableRow>
                  ) : filteredEntries.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 3, color: '#64748B' }}>
                        No journal entries recorded for {selectedYear}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredEntries.map((entry) => (
                      <TableRow key={entry._id || entry.voucherNo} hover>
                        <TableCell sx={{ fontWeight: 800, color: '#6D28D9' }}>{entry.voucherNo}</TableCell>
                        <TableCell>{entry.date}</TableCell>
                        <TableCell sx={{ fontWeight: 700, color: '#1E40AF' }}>{entry.debitAccount}</TableCell>
                        <TableCell sx={{ fontWeight: 700, color: '#047857' }}>{entry.creditAccount}</TableCell>
                        <TableCell sx={{ color: '#475569' }}>{entry.narration || '-'}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#0F172A' }}>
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

export default JournalEntryPage;
