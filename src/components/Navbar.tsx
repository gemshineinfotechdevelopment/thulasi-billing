import { useState, useEffect, useMemo, type FC, type MouseEvent } from 'react';
import {
  Box,
  Typography,
  Menu,
  MenuItem,
  ListItemIcon,
  Divider,
  IconButton,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Tooltip,
} from '@mui/material';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import AdminPanelSettingsRoundedIcon from '@mui/icons-material/AdminPanelSettingsRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import CategoryRoundedIcon from '@mui/icons-material/CategoryRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import RequestQuoteRoundedIcon from '@mui/icons-material/RequestQuoteRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import PriceChangeRoundedIcon from '@mui/icons-material/PriceChangeRounded';
import ShoppingCartRoundedIcon from '@mui/icons-material/ShoppingCartRounded';
import AltRouteRoundedIcon from '@mui/icons-material/AltRouteRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import ArrowDropDownRoundedIcon from '@mui/icons-material/ArrowDropDownRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import LockResetRoundedIcon from '@mui/icons-material/LockResetRounded';
import GetAppRoundedIcon from '@mui/icons-material/GetAppRounded';
import { getStoredSettings, type CompanySettings } from './SettingsPage';
import { HealthApi, API_BASE_URL } from '../services/api';
import {
  getActiveBillingYear,
  setActiveBillingYear,
  getStandardYearOptions,
  YEAR_CHANGE_EVENT,
} from '../utils/yearContext';
import { PRODUCT_SUB_PAGES, type ProductSubPage } from '../types/productSubPages';
import { ChangePasswordModal } from './ChangePasswordModal';
import { InstallAppModal } from './InstallAppModal';
import { checkIsStandalone, canInstallPwa, promptPwaInstall } from '../utils/pwaInstall';

export type NavTab = 'All Customers' | 'Sales' | 'Estimate' | 'Product' | 'Wholesale' | 'Quotation' | 'Categories' | 'Stock' | 'GST Bill' | 'Despatch' | 'Reports' | 'Settings';

interface NavbarProps {
  activeTab?: NavTab;
  onSelectTab?: (tab: NavTab) => void;
  onLogout?: () => void;
  productSubPage?: ProductSubPage;
  onSelectProductSubPage?: (subPage: ProductSubPage) => void;
}

interface ErpMenuItem {
  label: string;
  tabKey?: NavTab;
  isAction?: boolean;
}

export const Navbar: FC<NavbarProps> = ({
  activeTab = 'All Customers',
  onSelectTab,
  onLogout,
  productSubPage = 'product-Retail sales',
  onSelectProductSubPage,
}) => {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [productMenuAnchorEl, setProductMenuAnchorEl] = useState<null | HTMLElement>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [currentUsername, setCurrentUsername] = useState<string>('Administrator');
  const [currentUserRole, setCurrentUserRole] = useState<string>(() => {
    try {
      const stored = sessionStorage.getItem('svm_auth_user') || localStorage.getItem('svm_auth_user');
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed.role || 'admin';
      }
    } catch {}
    return 'admin';
  });
  const [companySettings, setCompanySettings] = useState<CompanySettings>(getStoredSettings);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking');
  const [backendUrl, setBackendUrl] = useState<string>(API_BASE_URL);
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);
  const yearOptions = useMemo(() => getStandardYearOptions(), []);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem('svm_auth_user') || localStorage.getItem('svm_auth_user');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.username) {
          setCurrentUsername(parsed.username);
        }
        if (parsed.role) {
          setCurrentUserRole(parsed.role);
        }
      }
    } catch {}

    const onInstalled = () => setIsInstalled(true);
    window.addEventListener('pwa_installed', onInstalled);
    return () => window.removeEventListener('pwa_installed', onInstalled);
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

  const checkBackendHealth = async () => {
    try {
      const res = await HealthApi.ping();
      setBackendStatus(res.connected ? 'connected' : 'disconnected');
      setBackendUrl(res.url);
    } catch {
      setBackendStatus('disconnected');
    }
  };

  useEffect(() => {
    checkBackendHealth();
    const interval = setInterval(checkBackendHealth, 25000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleSettingsUpdate = () => {
      setCompanySettings(getStoredSettings());
    };
    window.addEventListener('svm_settings_updated', handleSettingsUpdate);
    return () => {
      window.removeEventListener('svm_settings_updated', handleSettingsUpdate);
    };
  }, []);

  useEffect(() => {
    const handleYearChange = (e: any) => {
      if (e.detail?.year) {
        setSelectedYear(e.detail.year);
      }
    };
    window.addEventListener(YEAR_CHANGE_EVENT, handleYearChange);
    return () => {
      window.removeEventListener(YEAR_CHANGE_EVENT, handleYearChange);
    };
  }, []);

  const handleYearSelect = (year: number) => {
    setSelectedYear(year);
    setActiveBillingYear(year);
  };

  const handleTabClick = (tab: NavTab) => {
    if (onSelectTab) {
      onSelectTab(tab);
    }
    setMobileDrawerOpen(false);
  };

  const handleProfileClick = (event: MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleCloseMenu = () => {
    setAnchorEl(null);
  };

  const handleLogoutClick = () => {
    handleCloseMenu();
    setMobileDrawerOpen(false);
    if (onLogout) onLogout();
  };

  // Top ERP Menu Items
  const erpMenuItems: ErpMenuItem[] = [
    { label: 'Customers', tabKey: 'All Customers' },
    { label: 'Sales', tabKey: 'Sales' },
    { label: 'Estimate', tabKey: 'Estimate' },
    { label: 'Product Master', tabKey: 'Product' },
    { label: 'Wholesale', tabKey: 'Wholesale' },
    { label: 'Quotation', tabKey: 'Quotation' },
    { label: 'Categories', tabKey: 'Categories' },
    { label: 'Stock', tabKey: 'Stock' },
    { label: 'Tax Bill', tabKey: 'GST Bill' },
    { label: 'Despatch', tabKey: 'Despatch' },
    { label: 'Reports', tabKey: 'Reports' },
    { label: 'Settings', tabKey: 'Settings' },
  ];

  const firmName = (companySettings.companyName || 'THULASI CRACKERS').toUpperCase();

  return (
    <Box
      component="header"
      sx={{
        width: '100%',
        userSelect: 'none',
        position: 'sticky',
        top: 0,
        zIndex: 1100,
        boxShadow: '0 4px 16px rgba(47, 107, 59, 0.12)',
      }}
    >
      {/* 1. Warm Ivory Brand & Status Strip */}
      <Box
        sx={{
          width: '100%',
          backgroundColor: '#FBFEFA',
          borderBottom: '1px solid #CDE0C7',
          height: { xs: '38px', sm: '42px' },
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: { xs: 1.5, sm: 2.5 },
        }}
      >
        {/* Left: Brand Monogram + Firm Title */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
          {companySettings.logoUrl ? (
            <Box
              component="img"
              src={companySettings.logoUrl}
              alt="Logo"
              sx={{
                width: 24,
                height: 24,
                objectFit: 'contain',
                borderRadius: '6px',
                border: '1px solid #CDE0C7',
                p: 0.2,
                bgcolor: '#FFFFFF',
              }}
            />
          ) : (
            <Box
              sx={{
                width: 26,
                height: 26,
                borderRadius: '7px',
                background: 'linear-gradient(135deg, #2F6B3B 0%, #1F4E29 100%)',
                border: '1px solid #F59E0B',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <StorefrontRoundedIcon sx={{ fontSize: 16, color: '#FDE68A' }} />
            </Box>
          )}
          <Typography
            sx={{
              fontSize: { xs: '12.5px', sm: '14px' },
              fontWeight: 800,
              color: '#1B4324',
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
            }}
          >
            {firmName}
          </Typography>
          <Box
            sx={{
              display: { xs: 'none', sm: 'inline-flex' },
              px: 1,
              py: 0.15,
              borderRadius: '999px',
              bgcolor: '#FEF3C7',
              border: '1px solid #FCD34D',
              fontSize: '10.5px',
              fontWeight: 800,
              color: '#92400E',
            }}
          >
            FY {selectedYear}
          </Box>
        </Box>

        {/* Right: Year Selector + Backend Connection Status + Profile */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {/* Global Financial / Calendar Year Selector */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              py: 0.25,
              px: 1,
              borderRadius: '999px',
              backgroundColor: '#EBF4E7',
              border: '1px solid #C7DEC0',
            }}
          >
            <Typography
              sx={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#2F6B3B',
                display: { xs: 'none', sm: 'inline' },
              }}
            >
              Year:
            </Typography>
            <select
              value={selectedYear}
              onChange={(e) => handleYearSelect(Number(e.target.value))}
              style={{
                fontSize: '11.5px',
                fontWeight: 800,
                color: '#1B4324',
                backgroundColor: 'transparent',
                border: 'none',
                outline: 'none',
                cursor: 'pointer',
                padding: '1px 2px',
              }}
            >
              {yearOptions.map((y: number) => (
                <option key={y} value={y} style={{ color: '#1C1917', fontWeight: 600 }}>
                  {y}
                </option>
              ))}
            </select>
          </Box>
          {/* Backend Connection Status Badge */}
          <Tooltip
            title={
              backendStatus === 'connected'
                ? `Database Online: ${backendUrl}`
                : backendStatus === 'checking'
                ? 'Connecting...'
                : `Offline. Click to retry.`
            }
            arrow
          >
            <Box
              onClick={backendStatus === 'disconnected' ? checkBackendHealth : undefined}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.6,
                py: 0.3,
                px: 1,
                borderRadius: '999px',
                backgroundColor:
                  backendStatus === 'connected'
                    ? '#ECFDF5'
                    : backendStatus === 'checking'
                    ? '#FEFCE8'
                    : '#FEF2F2',
                border: `1px solid ${
                  backendStatus === 'connected'
                    ? '#86EFAC'
                    : backendStatus === 'checking'
                    ? '#FDE047'
                    : '#FECACA'
                }`,
                cursor: backendStatus === 'disconnected' ? 'pointer' : 'default',
              }}
            >
              <Box
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  backgroundColor:
                    backendStatus === 'connected'
                      ? '#16A34A'
                      : backendStatus === 'checking'
                      ? '#CA8A04'
                      : '#DC2626',
                }}
              />
              <Typography
                sx={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color:
                    backendStatus === 'connected'
                      ? '#166534'
                      : backendStatus === 'checking'
                      ? '#854D0E'
                      : '#991B1B',
                  display: { xs: 'none', sm: 'inline' },
                }}
              >
                {backendStatus === 'connected' ? 'Online' : 'Offline'}
              </Typography>
            </Box>
          </Tooltip>

          {/* User Profile Button */}
          <IconButton
            onClick={handleProfileClick}
            size="small"
            sx={{
              p: 0.5,
              borderRadius: '999px',
              bgcolor: '#EBF4E7',
              border: '1px solid #A3CFA0',
              '&:hover': { backgroundColor: '#D8ECD2' },
            }}
          >
            <PersonOutlineRoundedIcon sx={{ fontSize: 18, color: '#2F6B3B' }} />
          </IconButton>
        </Box>
      </Box>

      {/* 2. Deep Emerald & Gold Top Navigation Bar */}
      <Box
        sx={{
          width: '100%',
          background: 'linear-gradient(90deg, #1B4324 0%, #2F6B3B 50%, #1F4E29 100%)',
          borderBottom: '2px solid #D97706',
          px: { xs: 1, sm: 2.5 },
          height: '42px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          overflowX: 'auto',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        {/* Desktop Menu Links */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.6, sm: 0.8 } }}>
          {erpMenuItems.map((item, index) => {
            const isTabActive = item.tabKey && activeTab === item.tabKey;
            const isProductMaster = item.tabKey === 'Product';

            if (isProductMaster) {
              return (
                <Box
                  key={index}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    borderRadius: '8px',
                    backgroundColor: isTabActive ? '#FBFEFA' : 'transparent',
                    border: isTabActive ? '1px solid #F59E0B' : '1px solid transparent',
                    boxShadow: isTabActive ? '0 2px 6px rgba(0, 0, 0, 0.16)' : 'none',
                    '&:hover': {
                      backgroundColor: isTabActive ? '#FBFEFA' : 'rgba(255, 255, 255, 0.12)',
                    },
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Box
                    onClick={() => item.tabKey && handleTabClick(item.tabKey)}
                    sx={{
                      cursor: 'pointer',
                      py: 0.45,
                      pl: 1.1,
                      pr: 0.3,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: '12.5px',
                        fontWeight: isTabActive ? 800 : 600,
                        color: isTabActive ? '#1B4324' : '#F8FAFC',
                      }}
                    >
                      {item.label}
                    </Typography>
                  </Box>
                  <Tooltip title="Product Master Pages Dropdown" arrow>
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        e.stopPropagation();
                        setProductMenuAnchorEl(e.currentTarget);
                      }}
                      sx={{
                        p: 0.15,
                        mr: 0.3,
                        color: isTabActive ? '#1B4324' : '#FDE68A',
                        '&:hover': { color: isTabActive ? '#1F4E29' : '#FFFFFF' },
                      }}
                    >
                      <ArrowDropDownRoundedIcon sx={{ fontSize: 18 }} />
                    </IconButton>
                  </Tooltip>
                </Box>
              );
            }

            return (
              <Box
                key={index}
                onClick={() => item.tabKey && handleTabClick(item.tabKey)}
                sx={{
                  cursor: 'pointer',
                  py: 0.45,
                  px: 1.2,
                  borderRadius: '8px',
                  backgroundColor: isTabActive ? '#FBFEFA' : 'transparent',
                  border: isTabActive ? '1px solid #F59E0B' : '1px solid transparent',
                  boxShadow: isTabActive ? '0 2px 6px rgba(0, 0, 0, 0.16)' : 'none',
                  '&:hover': {
                    backgroundColor: isTabActive ? '#FBFEFA' : 'rgba(255, 255, 255, 0.12)',
                  },
                  transition: 'all 0.15s ease',
                  whiteSpace: 'nowrap',
                }}
              >
                <Typography
                  sx={{
                    fontSize: '12.5px',
                    fontWeight: isTabActive ? 800 : 600,
                    color: isTabActive ? '#1B4324' : '#F8FAFC',
                  }}
                >
                  {item.label}
                </Typography>
              </Box>
            );
          })}
        </Box>

        {/* Mobile Hamburger Drawer Toggle (Mobile only) */}
        <IconButton
          onClick={() => setMobileDrawerOpen(true)}
          sx={{
            display: { xs: 'flex', md: 'none' },
            p: 0.5,
            color: '#FDE68A',
          }}
        >
          <MenuRoundedIcon sx={{ fontSize: 20 }} />
        </IconButton>
      </Box>

      {/* Profile / Logout Popup Menu */}
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleCloseMenu}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        slotProps={{
          paper: {
            sx: {
              borderRadius: '10px',
              minWidth: '195px',
              boxShadow: '0 10px 28px rgba(47, 107, 59, 0.16)',
              border: '1px solid #C7DEC0',
              backgroundColor: '#FFFFFF',
              mt: 0.6,
            },
          },
        }}
      >
        <MenuItem disabled sx={{ opacity: '1 !important', py: 1 }}>
          <ListItemIcon>
            <AdminPanelSettingsRoundedIcon sx={{ fontSize: 18, color: '#2F6B3B' }} />
          </ListItemIcon>
          <Box>
            <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#1C1917', textTransform: 'capitalize' }}>
              {currentUsername}
            </Typography>
            <Typography sx={{ fontSize: '10px', color: currentUserRole === 'superadmin' ? '#B45309' : '#15803D', fontWeight: 700 }}>
              {currentUserRole === 'superadmin' ? '👑 Super Admin' : 'Administrator'}
            </Typography>
          </Box>
        </MenuItem>
        <Divider sx={{ my: 0.5, borderColor: '#DCEBD7' }} />
        <MenuItem
          onClick={() => {
            handleCloseMenu();
            handleTabClick('Settings');
          }}
          sx={{ py: 0.8 }}
        >
          <ListItemIcon>
            <SettingsRoundedIcon sx={{ fontSize: 16, color: '#2F6B3B' }} />
          </ListItemIcon>
          <Typography sx={{ fontSize: '12.5px', fontWeight: 600 }}>
            System Settings
          </Typography>
        </MenuItem>
        {/* Change Password above Logout */}
        <MenuItem
          onClick={() => {
            handleCloseMenu();
            setChangePasswordOpen(true);
          }}
          sx={{ py: 0.8 }}
        >
          <ListItemIcon>
            <LockResetRoundedIcon sx={{ fontSize: 16, color: '#2F6B3B' }} />
          </ListItemIcon>
          <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#1C1917' }}>
            Change Password
          </Typography>
        </MenuItem>

        {/* Install Desktop App in Profile Menu */}
        {!isInstalled && (
          <MenuItem
            onClick={() => {
              handleCloseMenu();
              handleInstallClick();
            }}
            sx={{ py: 0.8, backgroundColor: '#FEF3C7', '&:hover': { backgroundColor: '#FDE68A' } }}
          >
            <ListItemIcon>
              <GetAppRoundedIcon sx={{ fontSize: 16, color: '#B45309' }} />
            </ListItemIcon>
            <Typography sx={{ fontSize: '12.5px', fontWeight: 700, color: '#92400E' }}>
              Install Desktop App
            </Typography>
          </MenuItem>
        )}
        <MenuItem onClick={handleLogoutClick} sx={{ color: '#DC2626', py: 0.8 }}>
          <ListItemIcon>
            <LogoutRoundedIcon sx={{ fontSize: 16, color: '#DC2626' }} />
          </ListItemIcon>
          <Typography sx={{ fontSize: '12.5px', fontWeight: 700 }}>
            Exit / Logout
          </Typography>
        </MenuItem>
      </Menu>

      {/* Product Master Sub-Page Dropdown Menu */}
      <Menu
        anchorEl={productMenuAnchorEl}
        open={Boolean(productMenuAnchorEl)}
        onClose={() => setProductMenuAnchorEl(null)}
        transformOrigin={{ horizontal: 'left', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }}
        slotProps={{
          paper: {
            sx: {
              borderRadius: '10px',
              minWidth: '250px',
              boxShadow: '0 10px 28px rgba(47, 107, 59, 0.16)',
              border: '1px solid #C7DEC0',
              backgroundColor: '#FFFFFF',
              mt: 0.6,
              p: 0.6,
            },
          },
        }}
      >
        <Box sx={{ px: 1.5, py: 0.5 }}>
          <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#57534E', textTransform: 'uppercase' }}>
            Product Master Pages
          </Typography>
        </Box>
        <Divider sx={{ my: 0.5, borderColor: '#DCEBD7' }} />
        {PRODUCT_SUB_PAGES.map((page) => {
          const isSelected = activeTab === 'Product' && productSubPage === page.id;
          return (
            <MenuItem
              key={page.id}
              onClick={() => {
                setProductMenuAnchorEl(null);
                if (onSelectProductSubPage) onSelectProductSubPage(page.id);
                handleTabClick('Product');
              }}
              sx={{
                py: 0.8,
                px: 1.2,
                borderRadius: '8px',
                bgcolor: isSelected ? page.badgeBg : 'transparent',
                '&:hover': { bgcolor: '#F3F8F1' },
              }}
            >
              <ListItemIcon sx={{ minWidth: '28px' }}>
                {page.id === 'pricemap master' && <PriceChangeRoundedIcon sx={{ fontSize: 17, color: '#3F8851' }} />}
                {page.id === 'product-Retail sales' && <ShoppingCartRoundedIcon sx={{ fontSize: 17, color: '#2F6B3B' }} />}
                {page.id === 'product-price map' && <AltRouteRoundedIcon sx={{ fontSize: 17, color: '#D97706' }} />}
                {page.id === 'product-whole sales' && <StorefrontRoundedIcon sx={{ fontSize: 17, color: '#1F4E29' }} />}
                {page.id === 'purchase entry' && <AddShoppingCartRoundedIcon sx={{ fontSize: 17, color: '#2F6B3B' }} />}
                {page.id === 'stock transfer' && <SwapHorizRoundedIcon sx={{ fontSize: 17, color: '#B45309' }} />}
              </ListItemIcon>
              <Box>
                <Typography sx={{ fontSize: '12.5px', fontWeight: isSelected ? 800 : 600, color: isSelected ? page.badgeText : '#1C1917' }}>
                  {page.label}
                </Typography>
                <Typography sx={{ fontSize: '10.5px', color: '#57534E' }}>
                  {page.description}
                </Typography>
              </Box>
            </MenuItem>
          );
        })}
      </Menu>

      {/* Mobile Drawer */}
      <Drawer
        anchor="right"
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        slotProps={{
          paper: {
            sx: {
              width: '280px',
              backgroundColor: '#F3F8F1',
              borderLeft: '1px solid #C7DEC0',
            },
          },
        }}
      >
        <Box sx={{ p: 1.8, background: 'linear-gradient(135deg, #1B4324 0%, #2F6B3B 100%)', borderBottom: '2px solid #D97706', color: '#FFFFFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#FDE68A' }}>
            {firmName}
          </Typography>
          <IconButton onClick={() => setMobileDrawerOpen(false)} sx={{ color: '#FFFFFF', p: 0.5 }}>
            <CloseRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>
        <List sx={{ p: 1.2 }}>
          {[
            { label: 'Customers', tab: 'All Customers' as NavTab, icon: <PeopleAltRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Sales (Register)', tab: 'Sales' as NavTab, icon: <ReceiptLongRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Estimate (Bill)', tab: 'Estimate' as NavTab, icon: <ReceiptLongRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Product Master', tab: 'Product' as NavTab, icon: <Inventory2RoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Wholesale', tab: 'Wholesale' as NavTab, icon: <StorefrontRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Quotation', tab: 'Quotation' as NavTab, icon: <RequestQuoteRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Categories', tab: 'Categories' as NavTab, icon: <CategoryRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Stock (Sales)', tab: 'Stock' as NavTab, icon: <TrendingUpRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Tax Bill (GST)', tab: 'GST Bill' as NavTab, icon: <DescriptionRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Despatch', tab: 'Despatch' as NavTab, icon: <LocalShippingRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Reports', tab: 'Reports' as NavTab, icon: <AssessmentRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Settings', tab: 'Settings' as NavTab, icon: <SettingsRoundedIcon sx={{ fontSize: 18 }} /> },
          ].map((item) => (
            <Box key={item.label}>
              <ListItem disablePadding sx={{ mb: 0.5 }}>
                <ListItemButton
                  onClick={() => handleTabClick(item.tab)}
                  sx={{
                    borderRadius: '8px',
                    backgroundColor: activeTab === item.tab ? '#EBF4E7' : 'transparent',
                    border: activeTab === item.tab ? '1px solid #A3CFA0' : '1px solid transparent',
                    py: 0.85,
                  }}
                >
                  <ListItemIcon sx={{ minWidth: '32px', color: activeTab === item.tab ? '#2F6B3B' : '#57534E' }}>
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText
                    primary={<Typography sx={{ fontSize: '13px', fontWeight: activeTab === item.tab ? 800 : 600 }}>{item.label}</Typography>}
                  />
                </ListItemButton>
              </ListItem>

              {/* Subpages when item is Product Master */}
              {item.tab === 'Product' && (
                <Box sx={{ pl: 3, mb: 0.5 }}>
                  {PRODUCT_SUB_PAGES.map((sub) => {
                    const isSubActive = activeTab === 'Product' && productSubPage === sub.id;
                    return (
                      <ListItemButton
                        key={sub.id}
                        onClick={() => {
                          if (onSelectProductSubPage) onSelectProductSubPage(sub.id);
                          handleTabClick('Product');
                        }}
                        sx={{
                          py: 0.4,
                          px: 1,
                          borderRadius: '3px',
                          bgcolor: isSubActive ? sub.badgeBg : 'transparent',
                          mb: 0.3,
                        }}
                      >
                        <Typography
                          sx={{
                            fontSize: '11.5px',
                            fontWeight: isSubActive ? 800 : 600,
                            color: isSubActive ? sub.badgeText : '#334155',
                          }}
                        >
                          • {sub.label}
                        </Typography>
                      </ListItemButton>
                    );
                  })}
                </Box>
              )}
            </Box>
          ))}
        </List>
      </Drawer>

      {/* Change Password Modal */}
      <ChangePasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />

      {/* PWA Device Installation Instructions Modal */}
      <InstallAppModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        onInstalled={() => setIsInstalled(true)}
      />
    </Box>
  );
};
