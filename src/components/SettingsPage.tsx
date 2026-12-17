import React, { useState } from 'react';
import {
  Box,
  Typography,
  Paper,
  Grid,
  Button,
  Snackbar,
  Alert,
  Switch,
  Chip,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
} from '@mui/material';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import ArrowDropDownRoundedIcon from '@mui/icons-material/ArrowDropDownRounded';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import CircularProgress from '@mui/material/CircularProgress';
import { SettingsApi } from '../services/api';
import {
  getSelectedBillYear,
  setSelectedBillYear,
  getAvailableBillViewYears,
} from '../utils/billYearUtils';
import { triggerYearRestrictionDialog } from './YearRestrictionDialog';

const initNow = new Date();
const initYear = initNow.getFullYear();
const initDay = String(initNow.getDate()).padStart(2, '0');
const initMonth = String(initNow.getMonth() + 1).padStart(2, '0');

export interface CompanySettings {
  companyName: string;
  tagline: string;
  ownerName: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  city: string;
  pincode: string;
  state: string;
  gstin: string;
  licNo?: string;
  pan: string;
  logoUrl?: string;
  enableTax?: boolean;
  defaultTaxRate?: string;
  gstTurnoverBaseline?: string;
  gstTurnoverCurrent?: string;
  systemDate?: string;
  systemYear?: number | string;
  billingYear?: number | string;
  billingStartDate?: string;
  billingEndDate?: string;
  billingStatus?: string;
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: 'Thulasi Crackers',
  tagline: 'Standard Fire Works & Fancy Crackers',
  ownerName: '',
  phone: '9843067073',
  whatsapp: '8778429299',
  email: '',
  address: 'No. 2/A13 & 2/A14, Sivakasi - Virudhunagar Road, Keela Thiruthangal - 626 130. Tamil Nadu',
  city: 'Sivakasi',
  pincode: '626130',
  state: 'Tamil Nadu',
  gstin: '33ADBFS7999E1ZO',
  licNo: 'E/SS/TN/24/83 (E86652)',
  pan: '',
  logoUrl: '',
  enableTax: false,
  defaultTaxRate: '18',
  gstTurnoverBaseline: '726900.00',
  gstTurnoverCurrent: '726900.00',
  systemDate: `${initDay}-${initMonth}-${initYear}`,
  systemYear: initYear,
  billingYear: initYear,
  billingStartDate: `01-01-${initYear}`,
  billingEndDate: `31-12-${initYear}`,
  billingStatus: 'Active',
};

export const formatDisplayDate = (dateVal: string | Date | undefined, style: 'dmy' | 'long' = 'dmy'): string => {
  if (!dateVal) return '-';
  try {
    let d: Date;
    if (typeof dateVal === 'string' && /^\d{2}-\d{2}-\d{4}$/.test(dateVal)) {
      const [dd, mm, yyyy] = dateVal.split('-');
      d = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
    } else {
      d = new Date(dateVal);
    }
    if (isNaN(d.getTime())) return String(dateVal);

    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();

    if (style === 'long') {
      const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December',
      ];
      return `${day} ${monthNames[d.getMonth()]} ${year}`;
    }

    return `${day}-${month}-${year}`;
  } catch {
    return String(dateVal);
  }
};

export const getStoredSettings = (): CompanySettings => {
  try {
    const saved = localStorage.getItem('svm_app_settings') || localStorage.getItem('apsara_app_settings') || localStorage.getItem('varun_app_settings') || localStorage.getItem('dheeksha_app_settings');
    const currentYear = new Date().getFullYear();
    if (saved) {
      const parsed = JSON.parse(saved);
      if (!parsed.companyName || typeof parsed.companyName !== 'string' || parsed.companyName === 'false' || parsed.companyName === 'true' || parsed.companyName.toLowerCase().includes('varun') || parsed.companyName.toLowerCase().includes('dheeksha') || parsed.companyName.toLowerCase().includes('apsara') || parsed.companyName.toLowerCase().includes('manjula') || parsed.companyName.toLowerCase().includes('s.v.m') || parsed.companyName.toLowerCase().includes('svm')) {
        parsed.companyName = 'Thulasi Crackers';
      }
      if (parsed.logoUrl && typeof parsed.logoUrl === 'string' && parsed.logoUrl.includes('varun-traders.png')) {
        parsed.logoUrl = '';
      }
      if (!parsed.phone || typeof parsed.phone !== 'string') {
        parsed.phone = '9843067073';
      }
      if (!parsed.whatsapp || typeof parsed.whatsapp !== 'string') {
        parsed.whatsapp = '8778429299';
      }
      if (!parsed.address || typeof parsed.address !== 'string' || parsed.address === 'false' || parsed.address === 'true' || parsed.address.toLowerCase().includes('tirupur') || parsed.address.toLowerCase().includes('varun') || parsed.address.toLowerCase().includes('rajivgandhi') || parsed.address.toLowerCase().includes('67 - h/e')) {
        parsed.address = 'No. 2/A13 & 2/A14, Sivakasi - Virudhunagar Road, Keela Thiruthangal - 626 130. Tamil Nadu';
      }
      if (!parsed.city || typeof parsed.city !== 'string') {
        parsed.city = 'Sivakasi';
      }
      if (!parsed.state || typeof parsed.state !== 'string') {
        parsed.state = 'Tamil Nadu';
      }
      if (!parsed.gstin || typeof parsed.gstin !== 'string') {
        parsed.gstin = '33ADBFS7999E1ZO';
      }
      if (!parsed.licNo || typeof parsed.licNo !== 'string') {
        parsed.licNo = 'E/SS/TN/24/83 (E86652)';
      }
      return {
        ...DEFAULT_COMPANY_SETTINGS,
        ...parsed,
        billingYear: parsed.billingYear || currentYear,
        billingStartDate: parsed.billingStartDate || `01-01-${currentYear}`,
        billingEndDate: parsed.billingEndDate || `31-12-${currentYear}`,
        billingStatus: parsed.billingStatus || 'Active',
      };
    }
  } catch (err) {
    console.error('Failed to parse settings from localStorage:', err);
  }
  return DEFAULT_COMPANY_SETTINGS;
};

export const SettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<CompanySettings>(getStoredSettings);
  const [isSaving, setIsSaving] = useState(false);

  // Authoritative server-synchronized billing state
  const [serverSystemYear, setServerSystemYear] = useState<number>(() => Number(settings.billingYear) || new Date().getFullYear());
  const [serverSystemDate, setServerSystemDate] = useState<string>(() => settings.systemDate || new Date().toISOString());

  // Bill View Year Selector state & menu anchor
  const [selectedBillYear, setSelectedBillYearState] = useState<string>(() =>
    getSelectedBillYear(settings.systemYear ? String(settings.systemYear) : undefined)
  );
  const [billYearAnchorEl, setBillYearAnchorEl] = useState<null | HTMLElement>(null);

  const handleSelectBillViewYear = (year: string, isFuture: boolean) => {
    setBillYearAnchorEl(null);
    if (isFuture) {
      const sysYear = settings.systemYear ? String(settings.systemYear) : new Date().getFullYear().toString();
      triggerYearRestrictionDialog({ selectedYear: year, currentSystemYear: sysYear, isFutureYear: true });
      return;
    }

    const res = setSelectedBillYear(year, settings.systemYear ? String(settings.systemYear) : undefined);
    if (res.success) {
      setSelectedBillYearState(res.year);
      setToast({
        open: true,
        message: `📅 Bill View Filter set to ${year}. Showing ${year} bills.`,
        severity: 'success',
      });
    } else {
      setToast({
        open: true,
        message: res.message,
        severity: 'error',
      });
    }
  };

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'info' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  React.useEffect(() => {
    const loadSettings = async () => {
      try {
        const res = await SettingsApi.get();
        const data = (res && typeof res === 'object' && 'data' in res && res.data) ? res.data : res;
        if (data && typeof data === 'object') {
          const compName = (!data.companyName || typeof data.companyName !== 'string' || data.companyName === 'false' || data.companyName === 'true' || data.companyName.toLowerCase().includes('varun') || data.companyName.toLowerCase().includes('dheeksha') || data.companyName.toLowerCase().includes('apsara') || data.companyName.toLowerCase().includes('manjula') || data.companyName.toLowerCase().includes('s.v.m') || data.companyName.toLowerCase().includes('svm'))
            ? 'Thulasi Crackers'
            : data.companyName;

          const logo = (data.logoUrl && typeof data.logoUrl === 'string' && !data.logoUrl.includes('varun-traders.png'))
            ? data.logoUrl
            : '';

          const address = (!data.address || typeof data.address !== 'string' || data.address === 'false' || data.address === 'true' || data.address.toLowerCase().includes('tirupur') || data.address.toLowerCase().includes('varun') || data.address.toLowerCase().includes('rajivgandhi') || data.address.toLowerCase().includes('67 - h/e'))
            ? 'No. 2/A13 & 2/A14, Sivakasi - Virudhunagar Road, Keela Thiruthangal - 626 130. Tamil Nadu'
            : data.address;

          const phone = (!data.phone || typeof data.phone !== 'string')
            ? '9843067073'
            : data.phone;

          const whatsapp = (!data.whatsapp || typeof data.whatsapp !== 'string')
            ? '8778429299'
            : data.whatsapp;

          const sysYear = Number(data.systemYear) || (data.systemDate ? new Date(data.systemDate).getFullYear() : new Date().getFullYear());
          const sysDate = data.systemDate || new Date().toISOString();

          setServerSystemYear(sysYear);
          setServerSystemDate(sysDate);

          const remoteSettings: CompanySettings = {
            companyName: compName,
            tagline: data.tagline || DEFAULT_COMPANY_SETTINGS.tagline,
            ownerName: data.ownerName ?? DEFAULT_COMPANY_SETTINGS.ownerName,
            phone: phone,
            whatsapp: whatsapp,
            email: data.email ?? DEFAULT_COMPANY_SETTINGS.email,
            address: address,
            city: data.city || 'Sivakasi',
            pincode: data.pincode || '626130',
            state: data.state || 'Tamil Nadu',
            gstin: data.gstin ?? DEFAULT_COMPANY_SETTINGS.gstin,
            licNo: data.licNo ?? DEFAULT_COMPANY_SETTINGS.licNo,
            pan: data.pan ?? DEFAULT_COMPANY_SETTINGS.pan,
            logoUrl: logo,
            enableTax: Boolean(data.enableTax),
            defaultTaxRate: data.defaultTaxRate || '18',
            billingYear: data.billingYear || sysYear,
            billingStartDate: data.billingStartDate || `01-01-${sysYear}`,
            billingEndDate: data.billingEndDate || `31-12-${sysYear}`,
            billingStatus: data.billingStatus || 'Active',
            systemDate: sysDate,
            systemYear: sysYear,
          };
          setSettings(remoteSettings);
          localStorage.setItem('svm_app_settings', JSON.stringify(remoteSettings));
          window.dispatchEvent(new Event('svm_settings_updated'));
        }
      } catch (err) {
        console.warn('Could not fetch settings from backend, using local storage:', err);
      }
    };
    loadSettings();
  }, []);

  const handleChange = <K extends keyof CompanySettings>(field: K, value: CompanySettings[K]) => {
    setSettings((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);
      const savePayload: CompanySettings = {
        ...settings,
        billingYear: serverSystemYear,
        billingStartDate: `01-01-${serverSystemYear}`,
        billingEndDate: `31-12-${serverSystemYear}`,
        billingStatus: 'Active',
      };

      localStorage.setItem('svm_app_settings', JSON.stringify(savePayload));
      window.dispatchEvent(new Event('svm_settings_updated'));

      const saveRes = await SettingsApi.update(savePayload);
      const data = (saveRes && typeof saveRes === 'object' && 'data' in saveRes && saveRes.data) ? saveRes.data : saveRes;
      if (data && typeof data === 'object' && (data.companyName !== undefined || data._id)) {
        const syncedSysYear = Number(data.systemYear) || serverSystemYear;
        const syncedSysDate = data.systemDate || serverSystemDate;
        setServerSystemYear(syncedSysYear);
        setServerSystemDate(syncedSysDate);

        const syncedSettings: CompanySettings = {
          companyName: data.companyName ?? settings.companyName,
          tagline: data.tagline ?? settings.tagline,
          ownerName: data.ownerName ?? settings.ownerName,
          phone: data.phone ?? settings.phone,
          whatsapp: data.whatsapp ?? settings.whatsapp,
          email: data.email ?? settings.email,
          address: data.address ?? settings.address,
          city: data.city ?? settings.city,
          pincode: data.pincode ?? settings.pincode,
          state: data.state ?? settings.state,
          gstin: data.gstin ?? settings.gstin,
          pan: data.pan ?? settings.pan,
          logoUrl: data.logoUrl ?? settings.logoUrl,
          enableTax: Boolean(data.enableTax ?? settings.enableTax),
          defaultTaxRate: data.defaultTaxRate ?? settings.defaultTaxRate ?? '18',
          billingYear: data.billingYear || syncedSysYear,
          billingStartDate: data.billingStartDate || `01-01-${syncedSysYear}`,
          billingEndDate: data.billingEndDate || `31-12-${syncedSysYear}`,
          billingStatus: data.billingStatus || 'Active',
          systemDate: syncedSysDate,
          systemYear: syncedSysYear,
        };
        setSettings(syncedSettings);
        localStorage.setItem('svm_app_settings', JSON.stringify(syncedSettings));
        window.dispatchEvent(new Event('svm_settings_updated'));
      }

      setToast({
        open: true,
        message: 'Company profile & billing settings saved successfully!',
        severity: 'success',
      });
    } catch (err: any) {
      console.error('Failed to save settings to server:', err);
      setToast({
        open: true,
        message: err?.message || 'Failed to save settings. Please try again.',
        severity: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    if (window.confirm('Reset company profile details to default values?')) {
      const resetSettings: CompanySettings = {
        ...DEFAULT_COMPANY_SETTINGS,
        billingYear: serverSystemYear,
        billingStartDate: `01-01-${serverSystemYear}`,
        billingEndDate: `31-12-${serverSystemYear}`,
        billingStatus: 'Active',
        systemDate: serverSystemDate,
        systemYear: serverSystemYear,
      };
      setSettings(resetSettings);
      localStorage.setItem('svm_app_settings', JSON.stringify(resetSettings));
      window.dispatchEvent(new Event('svm_settings_updated'));
      try {
        await SettingsApi.update(resetSettings);
      } catch (e) {
        console.error(e);
      }
      setToast({
        open: true,
        message: 'Company profile reset to default.',
        severity: 'info',
      });
    }
  };

  return (
    <Box
      sx={{
        width: '100%',
        minHeight: 'calc(100vh - 48px)',
        bgcolor: '#F3F8F1',
        p: { xs: 1, sm: 1.5 },
        boxSizing: 'border-box',
      }}
    >
      {/* Main ERP Window Card */}
      <Paper
        elevation={0}
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #C7DEC0',
          borderRadius: '12px',
          boxShadow: '0 4px 20px rgba(47, 107, 59, 0.06)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Window Title Header Bar */}
        <Box
          sx={{
            background: 'linear-gradient(180deg, #FBFEFA 0%, #E2EFE0 100%)',
            borderBottom: '1px solid #C7DEC0',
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
            <SettingsRoundedIcon sx={{ fontSize: 18, color: '#1F4E29' }} />
            <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', letterSpacing: 0.2 }}>
              System & Company Profile Settings
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            {/* Interactive Bill Year View Switcher Button */}
            <Button
              variant="outlined"
              size="small"
              onClick={(e) => setBillYearAnchorEl(e.currentTarget)}
              startIcon={<CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#2F6B3B' }} />}
              endIcon={<ArrowDropDownRoundedIcon sx={{ fontSize: 18, color: '#2F6B3B' }} />}
              sx={{
                color: '#2F6B3B',
                backgroundColor: '#EBF4E7',
                borderColor: '#A3CFA0',
                borderRadius: '4px',
                fontSize: '11.5px',
                fontWeight: 800,
                textTransform: 'none',
                px: 1.2,
                height: '26px',
                '&:hover': {
                  borderColor: '#2F6B3B',
                  backgroundColor: '#D8ECD2',
                },
              }}
            >
              📅 Bill Year: <span style={{ color: '#2F6B3B', marginLeft: '4px' }}>{selectedBillYear}</span>
            </Button>

            {/* Dropdown Menu for Bill View Year */}
            <Menu
              anchorEl={billYearAnchorEl}
              open={Boolean(billYearAnchorEl)}
              onClose={() => setBillYearAnchorEl(null)}
              slotProps={{
                paper: {
                  elevation: 6,
                  sx: {
                    borderRadius: '10px',
                    minWidth: '210px',
                    mt: 1,
                    border: '1.5px solid #E2E8F0',
                  },
                },
              }}
            >
              <Box sx={{ px: 2, py: 1, borderBottom: '1px solid #F1F5F9', backgroundColor: '#F8FAFC' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
                  Bill View Year
                </Typography>
                <Typography sx={{ fontSize: '11px', color: '#94A3B8' }}>
                  Select year to view/filter bills
                </Typography>
              </Box>

              {getAvailableBillViewYears(settings.systemYear ? String(settings.systemYear) : undefined).map((opt) => (
                <MenuItem
                  key={opt.year}
                  selected={opt.year === selectedBillYear}
                  onClick={() => handleSelectBillViewYear(opt.year, opt.isFuture)}
                  sx={{
                    py: 1,
                    px: 2,
                    opacity: opt.isFuture ? 0.6 : 1,
                    backgroundColor: opt.year === selectedBillYear ? '#EBF4E7' : 'transparent',
                    '&:hover': {
                      backgroundColor: opt.isFuture ? '#FEF2F2' : '#F1F5F9',
                    },
                  }}
                >
                  <ListItemIcon sx={{ minWidth: '30px' }}>
                    {opt.year === selectedBillYear ? (
                      <CheckRoundedIcon sx={{ fontSize: 18, color: '#2F6B3B' }} />
                    ) : opt.isFuture ? (
                      <LockOutlinedIcon sx={{ fontSize: 16, color: '#EF4444' }} />
                    ) : (
                      <HistoryRoundedIcon sx={{ fontSize: 16, color: '#64748B' }} />
                    )}
                  </ListItemIcon>
                  <ListItemText
                    primary={opt.label}
                    slotProps={{
                      primary: {
                        sx: {
                          fontSize: '13px',
                          fontWeight: opt.year === selectedBillYear ? 800 : 600,
                          color: opt.isFuture ? '#94A3B8' : opt.year === selectedBillYear ? '#2F6B3B' : '#1E293B',
                        },
                      },
                    }}
                  />
                </MenuItem>
              ))}
            </Menu>
            <Button
              size="small"
              onClick={handleResetToDefault}
              startIcon={<RestartAltRoundedIcon sx={{ fontSize: 15 }} />}
              sx={{
                bgcolor: '#E6F1E2',
                border: '1px solid #94A3B8',
                color: '#0F172A',
                fontSize: '11.5px',
                fontWeight: 700,
                textTransform: 'none',
                borderRadius: '8px',
                px: 1.2,
                py: 0.3,
                height: '26px',
                '&:hover': { bgcolor: '#E2E8F0' },
              }}
            >
              Reset Default
            </Button>
            <Button
              size="small"
              variant="contained"
              disabled={isSaving}
              onClick={handleSave}
              startIcon={isSaving ? <CircularProgress size={14} color="inherit" /> : <SaveRoundedIcon sx={{ fontSize: 16 }} />}
              sx={{
                bgcolor: '#2F6B3B',
                color: '#FFFFFF',
                fontSize: '12px',
                fontWeight: 700,
                textTransform: 'none',
                borderRadius: '8px',
                px: 1.8,
                py: 0.4,
                height: '26px',
                '&:hover': { bgcolor: '#1F4E29' },
              }}
            >
              {isSaving ? 'Saving...' : 'Save Settings'}
            </Button>
          </Box>
        </Box>

        {/* Content Body: Split Left & Right */}
        <Box
          sx={{
            p: 1.5,
            display: 'flex',
            flexDirection: { xs: 'column', md: 'row' },
            gap: 1.5,
          }}
        >
          {/* Left Panel: Live Invoice Header Preview */}
          <Box
            sx={{
              width: { xs: '100%', md: '300px', lg: '320px' },
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
              flexShrink: 0,
            }}
          >
            {/* Live Invoice Header Preview */}
            <fieldset className="erp-fieldset">
              <legend className="erp-legend">Live Header Preview</legend>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.8 }}>
                <Box
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '6px',
                    bgcolor: '#2F6B3B',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '14px',
                  }}
                >
                  {settings.companyName.charAt(0) || 'T'}
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography noWrap sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', lineHeight: 1.1 }}>
                    {settings.companyName || 'Company Name'}
                  </Typography>
                  <Typography noWrap sx={{ fontSize: '10.5px', color: '#64748B' }}>
                    {settings.city || 'Sivakasi'}{settings.state ? `, ${settings.state}` : ''}
                  </Typography>
                </Box>
              </Box>
              {settings.tagline && (
                <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontStyle: 'italic', mb: 0.4 }}>
                  "{settings.tagline}"
                </Typography>
              )}
              <Typography sx={{ fontSize: '10.5px', color: '#475569', fontWeight: 600 }}>
                Phone: {settings.phone || '-'} • WhatsApp: {settings.whatsapp || '-'}
              </Typography>
            </fieldset>
          </Box>

          {/* Right Panel: Grouped Form Settings */}
          <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {/* Fieldset: Business Identity */}
            <fieldset className="erp-fieldset">
              <legend className="erp-legend">Business Identity</legend>
              <Grid container spacing={1.2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Company / Store Name <span style={{ color: '#DC2626' }}>*</span>
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.companyName}
                    onChange={(e) => handleChange('companyName', e.target.value)}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Tagline / Subtitle
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.tagline}
                    onChange={(e) => handleChange('tagline', e.target.value)}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Contact Person / Owner
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.ownerName}
                    onChange={(e) => handleChange('ownerName', e.target.value)}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Email Address
                  </Typography>
                  <input
                    type="email"
                    className="erp-input"
                    value={settings.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                  />
                </Grid>
              </Grid>
            </fieldset>

            {/* Fieldset: Phone & Communication */}
            <fieldset className="erp-fieldset">
              <legend className="erp-legend">Contact & Communication Numbers</legend>
              <Grid container spacing={1.2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Primary Phone Number <span style={{ color: '#DC2626' }}>*</span>
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.phone}
                    onChange={(e) => handleChange('phone', e.target.value)}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    WhatsApp Phone Number
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.whatsapp}
                    onChange={(e) => handleChange('whatsapp', e.target.value)}
                  />
                </Grid>
              </Grid>
            </fieldset>

            {/* Fieldset: Address & Location */}
            <fieldset className="erp-fieldset">
              <legend className="erp-legend">Store Location & Address</legend>
              <Grid container spacing={1.2}>
                <Grid size={{ xs: 12 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Street Address <span style={{ color: '#DC2626' }}>*</span>
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.address}
                    onChange={(e) => handleChange('address', e.target.value)}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    City <span style={{ color: '#DC2626' }}>*</span>
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.city}
                    onChange={(e) => handleChange('city', e.target.value)}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    State <span style={{ color: '#DC2626' }}>*</span>
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.state}
                    onChange={(e) => handleChange('state', e.target.value)}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Pincode
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    value={settings.pincode}
                    onChange={(e) => handleChange('pincode', e.target.value)}
                  />
                </Grid>
              </Grid>
            </fieldset>

            {/* Fieldset: Tax & Legal */}
            <fieldset className="erp-fieldset">
              <legend className="erp-legend">Tax & Legal Registration</legend>
              <Grid container spacing={1.2}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    GSTIN Number
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. 33ADBFS7999E1ZO"
                    value={settings.gstin}
                    onChange={(e) => handleChange('gstin', e.target.value.toUpperCase())}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    License Number (LIC NO)
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. E/SS/TN/24/83 (E86652)"
                    value={settings.licNo || ''}
                    onChange={(e) => handleChange('licNo', e.target.value)}
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 4 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    PAN Number
                  </Typography>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. AAAAA0000A"
                    value={settings.pan}
                    onChange={(e) => handleChange('pan', e.target.value.toUpperCase())}
                  />
                </Grid>

                <Grid size={{ xs: 12 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#0F172A' }}>
                      Estimate Tax Calculation:
                    </Typography>
                    <Switch
                      size="small"
                      checked={Boolean(settings.enableTax)}
                      onChange={(e) => handleChange('enableTax', e.target.checked)}
                    />
                    <Typography sx={{ fontSize: '11px', color: '#64748B' }}>
                      {settings.enableTax ? 'Tax calculation enabled on Quotation' : 'Tax calculation disabled'}
                    </Typography>
                  </Box>
                </Grid>
              </Grid>
            </fieldset>

            {/* Section 5: Annual Billing Restriction & Billing Period */}
            <Paper
              elevation={0}
              sx={{
                p: 2.5,
                borderRadius: '12px',
                border: '1px solid #E2E8F0',
                backgroundColor: '#FFFFFF',
                transition: 'all 0.2s ease',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, flexWrap: 'wrap', gap: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <CalendarMonthRoundedIcon sx={{ color: '#7C3AED', fontSize: 20 }} />
                  <Typography sx={{ fontSize: '15px', fontWeight: 800, color: '#5B21B6' }}>
                    Annual Billing & Billing Period
                  </Typography>
                </Box>

                <Chip
                  label={`Billing Status: ${settings.billingStatus || 'Active'}`}
                  size="small"
                  sx={{
                    backgroundColor: '#DCFCE7',
                    color: '#15803D',
                    fontWeight: 800,
                    fontSize: '12px',
                    border: '1px solid #86EFAC',
                  }}
                />
              </Box>

              <Typography sx={{ fontSize: '12px', color: '#64748B', mb: 2 }}>
                The billing year and annual billing dates are automatically synchronized with the authoritative system date.
              </Typography>

              <Grid container spacing={1.2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    System Date
                  </Typography>
                  <input
                    type="text"
                    readOnly
                    className="erp-input"
                    value={settings.systemDate || `${String(new Date().getDate()).padStart(2, '0')}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${new Date().getFullYear()}`}
                    style={{ width: '100%', backgroundColor: '#F1F5F9' }}
                  />
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', mt: 0.3 }}>
                    Authoritative server system date
                  </Typography>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Authoritative Billing Year
                  </Typography>
                  <input
                    type="text"
                    readOnly
                    className="erp-input"
                    value={serverSystemYear}
                    style={{ width: '100%', backgroundColor: '#F1F5F9', fontWeight: 700 }}
                  />
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', mt: 0.3 }}>
                    Synchronized with system year ({serverSystemYear})
                  </Typography>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Billing Start Date
                  </Typography>
                  <input
                    type="text"
                    readOnly
                    className="erp-input"
                    value={settings.billingStartDate || `01-01-${serverSystemYear}`}
                    style={{ width: '100%', backgroundColor: '#F1F5F9' }}
                  />
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', mt: 0.3 }}>
                    January 1 of current billing year
                  </Typography>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.2 }}>
                    Billing End Date
                  </Typography>
                  <input
                    type="text"
                    readOnly
                    className="erp-input"
                    value={settings.billingEndDate || `31-12-${serverSystemYear}`}
                    style={{ width: '100%', backgroundColor: '#F1F5F9' }}
                  />
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', mt: 0.3 }}>
                    December 31 of current billing year
                  </Typography>
                </Grid>
              </Grid>

              {/* Bill View Year Switcher Subsection */}
              <Box
                sx={{
                  mt: 2.5,
                  pt: 2,
                  borderTop: '1px dashed #CBD5E1',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <HistoryRoundedIcon sx={{ color: '#2F6B3B', fontSize: 18 }} />
                    <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#2F6B3B' }}>
                      Bill View Year Switcher (Filter)
                    </Typography>
                  </Box>

                  <Chip
                    label={`Viewing: ${selectedBillYear} Bills`}
                    color={selectedBillYear === (settings.systemYear || new Date().getFullYear().toString()) ? 'primary' : 'warning'}
                    size="small"
                    sx={{ fontWeight: 800, fontSize: '11.5px' }}
                  />
                </Box>

                <Typography sx={{ fontSize: '11.5px', color: '#64748B', mb: 1.5 }}>
                  Select a year below to view historical bills. Switching view year filters bill records without altering the system date or existing invoices.
                </Typography>

                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
                  {getAvailableBillViewYears(settings.systemYear ? String(settings.systemYear) : undefined).map((opt) => {
                    const isSelected = opt.year === selectedBillYear;
                    return (
                      <Button
                        key={opt.year}
                        variant={isSelected ? 'contained' : 'outlined'}
                        size="small"
                        onClick={() => handleSelectBillViewYear(opt.year, opt.isFuture)}
                        startIcon={
                          isSelected ? (
                            <CheckRoundedIcon sx={{ fontSize: 16 }} />
                          ) : opt.isFuture ? (
                            <LockOutlinedIcon sx={{ fontSize: 15 }} />
                          ) : (
                            <HistoryRoundedIcon sx={{ fontSize: 15 }} />
                          )
                        }
                        sx={{
                          borderRadius: '8px',
                          textTransform: 'none',
                          fontWeight: isSelected ? 800 : 700,
                          fontSize: '12.5px',
                          px: 1.8,
                          height: '34px',
                          ...(isSelected && {
                            backgroundColor: '#2F6B3B',
                            color: '#FFFFFF',
                          }),
                          ...(!isSelected && !opt.isFuture && {
                            borderColor: '#CBD5E1',
                            color: '#334155',
                            '&:hover': { backgroundColor: '#F1F5F9', borderColor: '#94A3B8' },
                          }),
                          ...(opt.isFuture && {
                            borderColor: '#A3CFA0',
                            color: '#9CA3AF',
                            backgroundColor: '#EBF4E7',
                          }),
                        }}
                      >
                        {opt.year} {opt.year === (settings.systemYear || new Date().getFullYear().toString()) ? '(Current)' : ''}
                      </Button>
                    );
                  })}
                </Box>

                {selectedBillYear !== (settings.systemYear || new Date().getFullYear().toString()) && (
                  <Alert severity="info" sx={{ mt: 1.5, fontSize: '12px', fontWeight: 600, py: 0.5, borderRadius: '8px' }}>
                    ℹ️ You are currently viewing historical bills generated in <strong>{selectedBillYear}</strong>. Authoritative system year remains <strong>{settings.systemYear || new Date().getFullYear()}</strong>.
                  </Alert>
                )}
              </Box>
            </Paper>
          </Box>
        </Box>
      </Paper>

      {/* Floating Feedback Toast */}
      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
          severity={toast.severity}
          sx={{ width: '100%', fontWeight: 600, fontSize: '12px', borderRadius: '8px' }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
