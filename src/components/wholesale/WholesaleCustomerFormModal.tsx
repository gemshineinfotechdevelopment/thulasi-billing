import { useState, useEffect, type FC } from 'react';
import {
  Box,
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  IconButton,
  Alert,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import PersonAddAlt1RoundedIcon from '@mui/icons-material/PersonAddAlt1Rounded';
import {
  WholesaleCustomersApi,
  type OpeningBalanceType,
  type WholesaleCustomerRecord,
} from '../../services/api';
import { getTodayIsoDate } from './wholesaleFormatters';

interface WholesaleCustomerFormModalProps {
  open: boolean;
  onClose: () => void;
  editingCustomer?: WholesaleCustomerRecord | null;
  onSaved?: (savedCustomer: WholesaleCustomerRecord) => void;
}

interface FormState {
  customerName: string;
  companyName: string;
  mobileNumber: string;
  billingAddress: string;
  gstNumber: string;
  state: string;
  city: string;
  openingBalance: string;
  openingBalanceType: OpeningBalanceType;
  openingBalanceDate: string;
}

const createInitialState = (customer?: WholesaleCustomerRecord | null): FormState => ({
  customerName: customer?.customerName || '',
  companyName: customer?.companyName || '',
  mobileNumber: customer?.mobileNumber || '',
  billingAddress: customer?.billingAddress || '',
  gstNumber: customer?.gstNumber || '',
  state: customer?.state || '',
  city: customer?.city || '',
  openingBalance:
    customer?.openingBalance !== undefined ? String(customer.openingBalance) : '0',
  openingBalanceType: customer?.openingBalanceType || 'DEBIT',
  openingBalanceDate: customer?.openingBalanceDate || getTodayIsoDate(),
});

export const WholesaleCustomerFormModal: FC<WholesaleCustomerFormModalProps> = ({
  open,
  onClose,
  editingCustomer,
  onSaved,
}) => {
  const [form, setForm] = useState<FormState>(() => createInitialState(editingCustomer));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open) {
      setForm(createInitialState(editingCustomer));
      setErrorMsg('');
    }
  }, [open, editingCustomer]);

  const setField = <K extends keyof FormState>(key: K, val: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleSubmit = async () => {
    setErrorMsg('');

    const cleanMobile = form.mobileNumber.replace(/\D/g, '');
    if (cleanMobile && cleanMobile.length !== 10) {
      setErrorMsg('Mobile Number must be exactly 10 digits.');
      return;
    }

    const cleanGst = form.gstNumber.trim().toUpperCase();
    if (cleanGst && !/^[A-Z0-9]{15}$/.test(cleanGst)) {
      setErrorMsg('GST Number must be exactly 15 alphanumeric characters.');
      return;
    }

    const parsedOpening = form.openingBalance.trim() === '' ? 0 : parseFloat(form.openingBalance);
    if (isNaN(parsedOpening) || parsedOpening < 0) {
      setErrorMsg('Opening Balance must be 0 or greater.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        customerName: form.customerName.trim(),
        companyName: form.companyName.trim(),
        mobileNumber: cleanMobile,
        billingAddress: form.billingAddress.trim(),
        gstNumber: cleanGst,
        state: form.state.trim(),
        city: form.city.trim(),
        openingBalance: parsedOpening,
        openingBalanceType: form.openingBalanceType,
        openingBalanceDate: form.openingBalanceDate || getTodayIsoDate(),
      };

      const saved = editingCustomer?._id
        ? await WholesaleCustomersApi.update(editingCustomer._id, payload)
        : await WholesaleCustomersApi.create(payload);

      window.dispatchEvent(new Event('thulasi_wholesale_customers_updated'));
      window.dispatchEvent(new Event('thulasi_wholesale_ledger_updated'));
      if (onSaved) onSaved(saved);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save wholesale customer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: '4px',
            border: '1px solid #9BB3CC',
            overflow: 'hidden',
          },
        },
      }}
    >
      <DialogTitle
        sx={{
          background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
          borderBottom: '1px solid #A8C2DC',
          px: 2,
          py: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <PersonAddAlt1RoundedIcon sx={{ fontSize: 19, color: '#1E40AF' }} />
          <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
            {editingCustomer ? `Edit Wholesale Customer (${editingCustomer.idCode || ''})` : 'Add New Wholesale Customer'}
          </Typography>
        </Box>
        <IconButton size="small" onClick={onClose} sx={{ p: 0.4 }}>
          <CloseRoundedIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ bgcolor: '#F0F5FA', p: 2 }}>
        {errorMsg && (
          <Alert severity="error" sx={{ mb: 1.5, py: 0.3, fontSize: '12px' }}>
            {errorMsg}
          </Alert>
        )}

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
          {/* Basic & Contact Details */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">Customer & Contact Details</legend>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                  Customer Name
                </Typography>
                <input
                  type="text"
                  className="erp-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. ABC Traders"
                  value={form.customerName}
                  onChange={(e) => setField('customerName', e.target.value)}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                  Company Name (Optional)
                </Typography>
                <input
                  type="text"
                  className="erp-input"
                  style={{ width: '100%' }}
                  placeholder="e.g. ABC Fireworks Pvt Ltd"
                  value={form.companyName}
                  onChange={(e) => setField('companyName', e.target.value)}
                />
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                <Box>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                    Mobile Number
                  </Typography>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    className="erp-input"
                    style={{ width: '100%' }}
                    placeholder="10-digit mobile number"
                    value={form.mobileNumber}
                    onChange={(e) =>
                      setField('mobileNumber', e.target.value.replace(/\D/g, '').slice(0, 10))
                    }
                  />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                    GST Number (15 Chars)
                  </Typography>
                  <input
                    type="text"
                    maxLength={15}
                    className="erp-input"
                    style={{ width: '100%', textTransform: 'uppercase' }}
                    placeholder="15 alphanumeric chars"
                    value={form.gstNumber}
                    onChange={(e) =>
                      setField(
                        'gstNumber',
                        e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15)
                      )
                    }
                  />
                </Box>
              </Box>
            </Box>
          </fieldset>

          {/* Address & Opening Balance */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">Location & Opening Balance</legend>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                  Billing Address
                </Typography>
                <textarea
                  rows={2}
                  className="erp-input"
                  style={{ width: '100%', resize: 'vertical' }}
                  placeholder="Enter complete billing address..."
                  value={form.billingAddress}
                  onChange={(e) => setField('billingAddress', e.target.value)}
                />
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                <Box>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                    City
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    style={{ width: '100%' }}
                    placeholder="e.g. Sivakasi"
                    value={form.city}
                    onChange={(e) => setField('city', e.target.value)}
                  />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                    State
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    style={{ width: '100%' }}
                    placeholder="e.g. Tamil Nadu"
                    value={form.state}
                    onChange={(e) => setField('state', e.target.value)}
                  />
                </Box>
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                <Box>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                    Opening Balance (₹)
                  </Typography>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="erp-input"
                    style={{ width: '100%', fontWeight: 700 }}
                    value={form.openingBalance}
                    onChange={(e) => setField('openingBalance', e.target.value)}
                  />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                    Opening Balance Type
                  </Typography>
                  <select
                    className="erp-input"
                    style={{ width: '100%', fontWeight: 700 }}
                    value={form.openingBalanceType}
                    onChange={(e) =>
                      setField('openingBalanceType', e.target.value as OpeningBalanceType)
                    }
                  >
                    <option value="DEBIT">Debit (Customer Owes Us)</option>
                    <option value="CREDIT">Credit (We Owe Customer)</option>
                  </select>
                </Box>
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, mb: 0.3 }}>
                  Opening Balance Date
                </Typography>
                <input
                  type="date"
                  className="erp-input"
                  style={{ width: '100%' }}
                  value={form.openingBalanceDate}
                  onChange={(e) => setField('openingBalanceDate', e.target.value)}
                />
              </Box>
            </Box>
          </fieldset>
        </Box>

        <Box
          sx={{
            mt: 1.2,
            px: 1.2,
            py: 0.7,
            borderRadius: '3px',
            bgcolor: form.openingBalanceType === 'DEBIT' ? '#FEF2F2' : '#EFF6FF',
            border: `1px solid ${form.openingBalanceType === 'DEBIT' ? '#FECACA' : '#BFDBFE'}`,
          }}
        >
          <Typography
            sx={{
              fontSize: '11.5px',
              fontWeight: 700,
              color: form.openingBalanceType === 'DEBIT' ? '#B91C1C' : '#1D4ED8',
            }}
          >
            {form.openingBalanceType === 'DEBIT'
              ? 'Debit Opening Balance: Customer owes this amount to your business. First ledger entry will start as Debit.'
              : 'Credit Opening Balance: Your business owes/holds advance of this amount for the customer. First ledger entry will start as Credit.'}
          </Typography>
        </Box>
      </DialogContent>

      <DialogActions
        sx={{
          bgcolor: '#EDF4FB',
          borderTop: '1px solid #B0C4DE',
          px: 2,
          py: 1,
          gap: 1,
        }}
      >
        <Button
          onClick={onClose}
          size="small"
          sx={{
            bgcolor: '#FFFFFF',
            border: '1px solid #94A3B8',
            color: '#0F172A',
            fontWeight: 700,
            fontSize: '12px',
            textTransform: 'none',
            px: 2,
          }}
        >
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          disabled={saving}
          size="small"
          variant="contained"
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <SaveRoundedIcon sx={{ fontSize: 15 }} />}
          sx={{
            bgcolor: '#1E3A8A',
            color: '#FFFFFF',
            fontWeight: 700,
            fontSize: '12px',
            textTransform: 'none',
            px: 2.5,
            '&:hover': { bgcolor: '#1E40AF' },
          }}
        >
          {saving ? 'Saving...' : editingCustomer ? 'Update Customer' : 'Save Customer'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
