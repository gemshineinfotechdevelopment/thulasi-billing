import { useState, useEffect, type FC, type FormEvent } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  IconButton,
  CircularProgress,
  Alert,
} from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import GetAppRoundedIcon from '@mui/icons-material/GetAppRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { AuthApi, SettingsApi } from '../services/api';
import { getStoredSettings, DEFAULT_COMPANY_SETTINGS, type CompanySettings } from './SettingsPage';
import { checkIsStandalone, canInstallPwa, promptPwaInstall, getDevicePlatform } from '../utils/pwaInstall';
import { InstallAppModal } from './InstallAppModal';

interface LoginPageProps {
  onLoginSuccess: (user: { username: string; role: string }) => void;
}

export const LoginPage: FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [settings, setSettings] = useState<CompanySettings>(() => getStoredSettings());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [installPromptReady, setInstallPromptReady] = useState<boolean>(() => canInstallPwa());
  const [installModalOpen, setInstallModalOpen] = useState<boolean>(false);

  // Clear inputs and purge session on mount so no credentials or session persist
  useEffect(() => {
    setUsername('');
    setPassword('');
    setErrorMsg('');
    try {
      sessionStorage.removeItem('svm_auth_token');
      sessionStorage.removeItem('svm_auth_user');
      localStorage.removeItem('svm_auth_token');
      localStorage.removeItem('svm_auth_user');
    } catch {}
  }, []);

  useEffect(() => {
    const onPromptReady = () => setInstallPromptReady(true);
    const onInstalled = () => {
      setIsInstalled(true);
      setInstallPromptReady(false);
    };
    window.addEventListener('pwa_prompt_ready', onPromptReady);
    window.addEventListener('pwa_installed', onInstalled);
    window.addEventListener('pwa_prompt_used', () => setInstallPromptReady(canInstallPwa()));

    return () => {
      window.removeEventListener('pwa_prompt_ready', onPromptReady);
      window.removeEventListener('pwa_installed', onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (canInstallPwa()) {
      const outcome = await promptPwaInstall();
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return;
      }
    }
    setInstallModalOpen(true);
  };

  useEffect(() => {
    SettingsApi.get()
      .then((res) => {
        const data = (res && typeof res === 'object' && 'data' in res && res.data) ? res.data : res;
        if (data && typeof data === 'object') {
          const compName = (!data.companyName || data.companyName.toLowerCase().includes('varun') || data.companyName.toLowerCase().includes('dheeksha') || data.companyName.toLowerCase().includes('apsara') || data.companyName.toLowerCase().includes('manjula') || data.companyName.toLowerCase().includes('s.v.m') || data.companyName.toLowerCase().includes('svm'))
            ? 'Thulasi Crackers'
            : (data.companyName ?? DEFAULT_COMPANY_SETTINGS.companyName);

          const compAddr = (!data.address || data.address.toLowerCase().includes('tirupur') || data.address.toLowerCase().includes('varun') || data.address.toLowerCase().includes('rajivgandhi') || data.address.toLowerCase().includes('67 - h/e'))
            ? DEFAULT_COMPANY_SETTINGS.address
            : data.address;

          const remoteSettings = {
            ...DEFAULT_COMPANY_SETTINGS,
            ...data,
            companyName: compName,
            address: compAddr,
            phone: data.phone || DEFAULT_COMPANY_SETTINGS.phone,
            whatsapp: data.whatsapp || DEFAULT_COMPANY_SETTINGS.whatsapp,
            gstin: data.gstin || DEFAULT_COMPANY_SETTINGS.gstin,
            licNo: data.licNo || DEFAULT_COMPANY_SETTINGS.licNo,
          };
          setSettings(remoteSettings);
          localStorage.setItem('svm_app_settings', JSON.stringify(remoteSettings));
        }
      })
      .catch((err) => {
        console.warn('Could not fetch settings on login screen:', err);
      });

    const handleUpdate = () => {
      setSettings(getStoredSettings());
    };
    window.addEventListener('svm_settings_updated', handleUpdate);
    return () => {
      window.removeEventListener('svm_settings_updated', handleUpdate);
    };
  }, []);

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg('');

    if (!username.trim() || !password.trim()) {
      setErrorMsg('Please enter both username and password.');
      return;
    }

    try {
      setLoading(true);
      const res = await AuthApi.login({
        username: username.trim(),
        password: password.trim(),
      });

      if (res && res.token) {
        sessionStorage.setItem('svm_auth_token', res.token);
        sessionStorage.setItem('svm_auth_user', JSON.stringify(res.user || { username: username.trim(), role: 'admin' }));
        localStorage.removeItem('svm_auth_token');
        localStorage.removeItem('svm_auth_user');
        setUsername('');
        setPassword('');
        onLoginSuccess(res.user || { username: username.trim(), role: 'admin' });
      } else {
        setErrorMsg('Authentication failed. Please check your credentials.');
      }
    } catch (err: any) {
      console.error('Login failed:', err);
      setErrorMsg(err.message || 'Invalid username or password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        width: '100vw',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'radial-gradient(circle at top right, #FEF3C7 0%, #F3F8F1 45%, #E3F0DF 100%)',
        p: 2,
        boxSizing: 'border-box',
      }}
    >
      <Paper
        elevation={0}
        component="form"
        onSubmit={handleSubmit}
        autoComplete="off"
        sx={{
          width: '100%',
          maxWidth: '410px',
          bgcolor: '#FFFFFF',
          borderRadius: '14px',
          border: '1px solid #C7DEC0',
          boxShadow: '0 18px 42px rgba(47, 107, 59, 0.12)',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {/* Festive Emerald & Gold Title Header Bar */}
        <Box
          sx={{
            background: 'linear-gradient(135deg, #1B4324 0%, #2F6B3B 100%)',
            borderBottom: '3px solid #D97706',
            px: 2.2,
            py: 1.3,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <LockOutlinedIcon sx={{ fontSize: 18, color: '#FDE68A' }} />
            <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#FFFFFF', letterSpacing: 0.3 }}>
              {settings.companyName || 'Thulasi Crackers'} - System Login
            </Typography>
          </Box>
          {!isInstalled && (
            <IconButton
              size="small"
              onClick={handleInstallClick}
              title="Install Desktop / Mobile App"
              sx={{
                color: '#FDE68A',
                p: 0.4,
                '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.12)' },
              }}
            >
              <GetAppRoundedIcon sx={{ fontSize: 17 }} />
            </IconButton>
          )}
        </Box>

        <Box sx={{ p: 2.5 }}>
          {/* Logo */}
          {settings.logoUrl && (
            <Box
              component="img"
              src={settings.logoUrl}
              alt="Thulasi Crackers Logo"
              sx={{
                maxHeight: 50,
                maxWidth: 160,
                objectFit: 'contain',
                display: 'block',
                mx: 'auto',
                mb: 1.5,
              }}
            />
          )}

          <Typography
            sx={{
              fontSize: '15px',
              fontWeight: 700,
              color: '#0F172A',
              textAlign: 'center',
              mb: 0.3,
            }}
          >
            Authentication
          </Typography>
          <Typography
            sx={{
              fontSize: '11.5px',
              color: '#64748B',
              textAlign: 'center',
              mb: 2,
            }}
          >
            Enter your credentials to access the ERP system
          </Typography>

          {errorMsg && (
            <Alert severity="error" sx={{ mb: 1.5, borderRadius: '2px', fontSize: '11.5px', py: 0.2 }}>
              {errorMsg}
            </Alert>
          )}

          {/* Form Group */}
          <fieldset className="erp-fieldset" style={{ marginBottom: '16px' }}>
            <legend className="erp-legend">User Credentials</legend>

            <Box sx={{ mb: 1.5 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                Username <span style={{ color: '#DC2626' }}>*</span>
              </Typography>
              <input
                type="text"
                className="erp-input"
                placeholder="Username"
                name="erp_username_entry"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-lpignore="true"
                data-form-type="other"
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                Password <span style={{ color: '#DC2626' }}>*</span>
              </Typography>
              <Box sx={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="erp-input"
                  placeholder="Password"
                  name="erp_password_entry"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="off"
                  data-lpignore="true"
                  data-form-type="other"
                  style={{ paddingRight: '28px' }}
                />
                <IconButton
                  size="small"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                  sx={{
                    position: 'absolute',
                    right: 4,
                    color: '#64748B',
                    p: 0.3,
                  }}
                >
                  {showPassword ? (
                    <VisibilityOffOutlinedIcon sx={{ fontSize: 16 }} />
                  ) : (
                    <VisibilityOutlinedIcon sx={{ fontSize: 16 }} />
                  )}
                </IconButton>
              </Box>
            </Box>
          </fieldset>

          {/* Login Button */}
          <Button
            type="submit"
            fullWidth
            variant="contained"
            disabled={loading}
            sx={{
              background: 'linear-gradient(135deg, #2F6B3B 0%, #1F4E29 100%)',
              color: '#FFFFFF',
              height: '40px',
              borderRadius: '8px',
              fontSize: '13.5px',
              fontWeight: 800,
              textTransform: 'none',
              boxShadow: '0 4px 12px rgba(47, 107, 59, 0.24)',
              '&:hover': {
                background: 'linear-gradient(135deg, #1F4E29 0%, #14331B 100%)',
              },
            }}
          >
            {loading ? <CircularProgress size={16} sx={{ color: '#FFFFFF' }} /> : 'Log In'}
          </Button>

          {/* App Installation Section for Desktops, Laptops, Tablets & Mobiles */}
          <Box sx={{ mt: 1.5 }}>
            {!isInstalled ? (
              <Box>
                <Button
                  fullWidth
                  variant="outlined"
                  onClick={handleInstallClick}
                  startIcon={<GetAppRoundedIcon sx={{ fontSize: 18, color: '#B45309' }} />}
                  sx={{
                    height: '38px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    textTransform: 'none',
                    borderColor: '#F59E0B',
                    color: '#92400E',
                    backgroundColor: '#FFFBEB',
                    boxShadow: '0 1px 2px rgba(180, 83, 9, 0.08)',
                    '&:hover': {
                      borderColor: '#D97706',
                      backgroundColor: '#FEF3C7',
                    },
                  }}
                >
                  {installPromptReady
                    ? (getDevicePlatform() === 'windows' || getDevicePlatform() === 'mac'
                        ? '⚡ Install Desktop App'
                        : '⚡ Install Mobile App')
                    : (getDevicePlatform() === 'windows' || getDevicePlatform() === 'mac'
                        ? 'Install Desktop App'
                        : 'Install Mobile App')}
                </Button>
                <Typography sx={{ fontSize: '10px', color: '#64748B', textAlign: 'center', mt: 0.5 }}>
                  {getDevicePlatform() === 'windows' || getDevicePlatform() === 'mac'
                    ? '💻 Adds Thulasi Crackers icon to your desktop screen'
                    : '📱 Adds Thulasi Crackers icon to your home screen'}
                </Typography>
              </Box>
            ) : (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 0.6,
                  py: 0.6,
                  px: 1,
                  backgroundColor: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  borderRadius: '3px',
                }}
              >
                <CheckCircleRoundedIcon sx={{ fontSize: 15, color: '#16A34A' }} />
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#16A34A' }}>
                  Thulasi Crackers App Installed on this Device
                </Typography>
              </Box>
            )}
          </Box>

          <Box sx={{ mt: 2, pt: 1, borderTop: '1px solid #E2E8F0', textAlign: 'center' }}>
            <Typography sx={{ fontSize: '10.5px', color: '#64748B' }}>
              {settings.companyName || 'Thulasi Crackers'} • Sivakasi
            </Typography>
          </Box>
        </Box>
      </Paper>

      {/* PWA Device Installation Instructions Modal */}
      <InstallAppModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        onInstalled={() => setIsInstalled(true)}
      />
    </Box>
  );
};
