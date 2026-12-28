import { useEffect, useState, type FC } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  TextField,
} from '@mui/material';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import { SettingsApi } from '../services/api';
import {
  type BillModuleKey,
  type ModulePrintSettings,
  getModulePrintSettings,
  saveModulePrintSettings,
  buildModuleSettingsApiPayload,
} from '../utils/modulePrintSettings';

interface ModulePrintSettingsDialogProps {
  open: boolean;
  onClose: () => void;
  moduleKey: BillModuleKey;
  onSaved?: (settings: ModulePrintSettings) => void;
}

const MODULE_META: Record<
  BillModuleKey,
  { title: string; subtitle: string; accent: string; hoverAccent: string; showDespatch: boolean; showLic: boolean }
> = {
  salesInvoice: {
    title: 'Sales Invoice Print Settings',
    subtitle: 'Details entered here will appear on Sales Invoice bills (GST details fill automatically when GST is applied).',
    accent: '#0284C7',
    hoverAccent: '#0369A1',
    showDespatch: true,
    showLic: true,
  },
  estimate: {
    title: 'Estimate Bill Print Settings',
    subtitle: 'Details entered here will appear on Estimate bills (GST details fill automatically when GST is applied).',
    accent: '#047857',
    hoverAccent: '#065F46',
    showDespatch: false,
    showLic: false,
  },
  wholesale: {
    title: 'Wholesale Bill Print Settings',
    subtitle: 'Details entered here will appear on Wholesale bills (GST details fill automatically when GST is applied).',
    accent: '#6D28D9',
    hoverAccent: '#5B21B6',
    showDespatch: true,
    showLic: false,
  },
};

export const ModulePrintSettingsDialog: FC<ModulePrintSettingsDialogProps> = ({
  open,
  onClose,
  moduleKey,
  onSaved,
}) => {
  const meta = MODULE_META[moduleKey];
  const [form, setForm] = useState<ModulePrintSettings>(() => getModulePrintSettings(moduleKey));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(getModulePrintSettings(moduleKey));
    }
  }, [open, moduleKey]);

  const handleSave = async () => {
    const cleaned: ModulePrintSettings = {
      companyName: form.companyName.trim(),
      tagline: form.tagline.trim(),
      address: form.address.trim(),
      gstin: form.gstin.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      despatchFrom: form.despatchFrom.trim(),
      hsnCode: form.hsnCode.trim(),
      licNo: form.licNo.trim(),
    };
    setSaving(true);
    try {
      saveModulePrintSettings(moduleKey, cleaned);
      await SettingsApi.update(buildModuleSettingsApiPayload(moduleKey, cleaned)).catch(() => {});
      onSaved?.(cleaned);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: '4px',
            border: '1px solid #9BB3CC',
          },
        },
      }}
    >
      <DialogTitle
        sx={{
          background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
          borderBottom: '1px solid #A8C2DC',
          py: 1,
          px: 2,
          fontSize: '13.5px',
          fontWeight: 800,
          color: '#0F172A',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
        }}
      >
        <SettingsRoundedIcon sx={{ fontSize: 18, color: meta.accent }} />
        <span>{meta.title}</span>
      </DialogTitle>

      <DialogContent sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1.3, bgcolor: '#F8FAFC' }}>
        <Typography sx={{ fontSize: '11.5px', color: '#475569' }}>{meta.subtitle}</Typography>

        <Box>
          <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
            Company / Shop Name
          </Typography>
          <TextField
            fullWidth
            size="small"
            placeholder="e.g. THULASI CRACKERS"
            value={form.companyName}
            onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
            sx={{ bgcolor: '#FFFFFF' }}
          />
        </Box>

        <Box>
          <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
            Tagline / Subtitle (Optional)
          </Typography>
          <TextField
            fullWidth
            size="small"
            placeholder="e.g. Fireworks Whole Sale & Retail"
            value={form.tagline}
            onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
            sx={{ bgcolor: '#FFFFFF' }}
          />
        </Box>

        <Box>
          <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
            Address
          </Typography>
          <TextField
            fullWidth
            size="small"
            multiline
            rows={2}
            placeholder="Enter address for bill header..."
            value={form.address}
            onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
            sx={{ bgcolor: '#FFFFFF' }}
          />
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.2 }}>
          <Box>
            <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
              GST Number (GSTIN)
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="e.g. 33BGUPM7062H1ZZ"
              value={form.gstin}
              onChange={(e) => setForm((p) => ({ ...p, gstin: e.target.value }))}
              sx={{ bgcolor: '#FFFFFF' }}
            />
          </Box>

          <Box>
            <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
              Mobile Number
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="e.g. 9876543210"
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              sx={{ bgcolor: '#FFFFFF' }}
            />
          </Box>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.2 }}>
          <Box>
            <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
              Email (Optional)
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="e.g. shop@example.com"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              sx={{ bgcolor: '#FFFFFF' }}
            />
          </Box>

          <Box>
            <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
              HSN Code
            </Typography>
            <TextField
              fullWidth
              size="small"
              placeholder="e.g. 3604"
              value={form.hsnCode}
              onChange={(e) => setForm((p) => ({ ...p, hsnCode: e.target.value }))}
              sx={{ bgcolor: '#FFFFFF' }}
            />
          </Box>
        </Box>

        {(meta.showDespatch || meta.showLic) && (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.2 }}>
            {meta.showDespatch && (
              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
                  Despatch From (Optional)
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="e.g. THIRUTHANGAL"
                  value={form.despatchFrom}
                  onChange={(e) => setForm((p) => ({ ...p, despatchFrom: e.target.value }))}
                  sx={{ bgcolor: '#FFFFFF' }}
                />
              </Box>
            )}
            {meta.showLic && (
              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E293B', mb: 0.4 }}>
                  Licence No (Optional)
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="e.g. LIC-12345"
                  value={form.licNo}
                  onChange={(e) => setForm((p) => ({ ...p, licNo: e.target.value }))}
                  sx={{ bgcolor: '#FFFFFF' }}
                />
              </Box>
            )}
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 2, py: 1.2, borderTop: '1px solid #E2E8F0', bgcolor: '#FFFFFF' }}>
        <Button
          size="small"
          onClick={onClose}
          sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}
        >
          Cancel
        </Button>
        <Button
          size="small"
          variant="contained"
          disabled={saving}
          onClick={handleSave}
          sx={{
            bgcolor: meta.accent,
            textTransform: 'none',
            fontWeight: 700,
            px: 2.5,
            '&:hover': { bgcolor: meta.hoverAccent },
          }}
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
