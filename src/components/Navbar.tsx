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
// import RequestQuoteRoundedIcon from '@mui/icons-material/RequestQuoteRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import PriceChangeRoundedIcon from '@mui/icons-material/PriceChangeRounded';
import ShoppingCartRoundedIcon from '@mui/icons-material/ShoppingCartRounded';
import AltRouteRoundedIcon from '@mui/icons-material/AltRouteRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import ArrowDropDownRoundedIcon from '@mui/icons-material/ArrowDropDownRounded';
// import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import LockResetRoundedIcon from '@mui/icons-material/LockResetRounded';
import GetAppRoundedIcon from '@mui/icons-material/GetAppRounded';
import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
// import SavingsRoundedIcon from '@mui/icons-material/SavingsRounded';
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

export type NavTab =
  | 'All Customers'
  | 'Reports'
  | 'Purchase Entry'
  | 'Estimate'
  | 'Wholesale'
  | 'Cash Entry'
  | 'Journal Entry'
  | 'Product'
  | 'Categories'
  | 'GST Bill'
  | 'Despatch'
  | 'Settings';
// Disabled from UI: 'Quotation' | 'Stock' | 'Chits'

interface NavbarProps {
  activeTab?: NavTab;
  onSelectTab?: (tab: NavTab) => void;
  onLogout?: () => void;
  productSubPage?: ProductSubPage;
  onSelectProductSubPage?: (subPage: ProductSubPage) => void;
}

type HoverDropdownKey = 'sales' | 'transaction';

interface ErpMenuItem {
  label: string;
  tabKey?: NavTab;
  dropdownKey?: HoverDropdownKey;
  isAction?: boolean;
}

const DROPDOWN_MENUS: Record<HoverDropdownKey, Array<{ label: string; tabKey: NavTab }>> = {
  sales: [
    { label: 'Sales Invoice', tabKey: 'GST Bill' },
    { label: 'Estimate', tabKey: 'Estimate' },
    { label: 'Whole Sale', tabKey: 'Wholesale' },
  ],
  transaction: [
    { label: 'Cash Entry', tabKey: 'Cash Entry' },
    { label: 'Journal Entry', tabKey: 'Journal Entry' },
  ],
};

export const Navbar: FC<NavbarProps> = ({
  activeTab = 'All Customers',
  onSelectTab,
  onLogout,
  productSubPage = 'product-Retail sales',
  onSelectProductSubPage,
}) => {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [productMenuAnchorEl, setProductMenuAnchorEl] = useState<null | HTMLElement>(null);
  const [openDropdown, setOpenDropdown] = useState<HoverDropdownKey | null>(null);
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
  // const isSuperAdmin = currentUserRole === 'superadmin';

  const erpMenuItems: ErpMenuItem[] = [
    { label: 'Customers', tabKey: 'All Customers' },
    { label: 'Sales', dropdownKey: 'sales' },
    { label: 'Purchase Entry', tabKey: 'Purchase Entry' },
    { label: 'Transaction', dropdownKey: 'transaction' },
    { label: 'Product Master', tabKey: 'Product' },
    // { label: 'Quotation', tabKey: 'Quotation' },
    { label: 'Categories', tabKey: 'Categories' },
    // { label: 'Stock', tabKey: 'Stock' },
    { label: 'Despatch', tabKey: 'Despatch' },
    { label: 'Reports', tabKey: 'Reports' },
    // ...(isSuperAdmin ? [{ label: 'Chits', tabKey: 'Chits' as NavTab }] : []),
    { label: 'Settings', tabKey: 'Settings' },
  ];

  const firmName = (companySettings.companyName || 'S.V.M FIREWORKS AGENCIES').toUpperCase();

  return (
    <Box component="header" sx={{ width: '100%', userSelect: 'none' }}>
      {/* 1. Classic Windows ERP Title Bar */}
      <Box
        sx={{
          width: '100%',
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid #C5D5E6',
          height: { xs: '32px', sm: '36px' },
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: { xs: 1, sm: 1.5 },
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
        }}
      >
        {/* Left: Window Icon + Title */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {companySettings.logoUrl ? (
            <Box
              component="img"
              src={companySettings.logoUrl}
              alt="Logo"
              sx={{
                width: 18,
                height: 18,
                objectFit: 'contain',
                borderRadius: '2px',
              }}
            />
          ) : (
            <StorefrontRoundedIcon sx={{ fontSize: 18, color: '#1E3A8A' }} />
          )}
          <Typography
            sx={{
              fontSize: { xs: '12px', sm: '13px' },
              fontWeight: 700,
              color: '#0F172A',
              letterSpacing: '0.02em',
              textTransform: 'uppercase',
            }}
          >
            {firmName} - {selectedYear}
          </Typography>
        </Box>

        {/* Right: Year Selector + Backend Connection Status + Profile */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {/* Global Financial / Calendar Year Selector */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              py: 0.15,
              px: 0.8,
              borderRadius: '4px',
              backgroundColor: '#EFF6FF',
              border: '1px solid #93C5FD',
            }}
          >
            <Typography
              sx={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#1E40AF',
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
                color: '#1E3A8A',
                backgroundColor: 'transparent',
                border: 'none',
                outline: 'none',
                cursor: 'pointer',
                padding: '1px 2px',
              }}
            >
              {yearOptions.map((y: number) => (
                <option key={y} value={y} style={{ color: '#0F172A', fontWeight: 600 }}>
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
                gap: 0.5,
                py: 0.2,
                px: 0.8,
                borderRadius: '3px',
                backgroundColor:
                  backendStatus === 'connected'
                    ? '#F0FDF4'
                    : backendStatus === 'checking'
                    ? '#FEFCE8'
                    : '#FEF2F2',
                border: `1px solid ${
                  backendStatus === 'connected'
                    ? '#86EFAC'
                    : backendStatus === 'checking'
                    ? '#FEF08A'
                    : '#FECACA'
                }`,
                cursor: backendStatus === 'disconnected' ? 'pointer' : 'default',
                mr: 1,
              }}
            >
              <Box
                sx={{
                  width: 6,
                  height: 6,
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
                  fontSize: '10px',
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

          {/* User Icon */}
          <IconButton
            onClick={handleProfileClick}
            size="small"
            sx={{
              p: 0.4,
              borderRadius: '3px',
              '&:hover': { backgroundColor: '#E2E8F0' },
            }}
          >
            <PersonOutlineRoundedIcon sx={{ fontSize: 18, color: '#1E40AF' }} />
          </IconButton>
        </Box>
      </Box>

      {/* 2. Desktop ERP Menu Bar */}
      <Box
        sx={{
          width: '100%',
          backgroundColor: '#EDF4FB',
          borderBottom: '1px solid #B0C4DE',
          px: { xs: 1, sm: 2 },
          height: '34px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          overflowX: { xs: 'auto', md: 'visible' },
          overflowY: 'visible',
          position: 'relative',
          zIndex: 1100,
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        {/* Desktop Menu Links */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 2 } }}>
          {erpMenuItems.map((item, index) => {
            const isTabActive = item.tabKey && activeTab === item.tabKey;
            const isProductMaster = item.tabKey === 'Product';

            if (item.dropdownKey) {
              const dKey = item.dropdownKey;
              const subItems = DROPDOWN_MENUS[dKey];
              const isDropdownOpen = openDropdown === dKey;
              const isChildActive = subItems.some((sub) => activeTab === sub.tabKey);

              return (
                <Box
                  key={index}
                  onMouseEnter={() => setOpenDropdown(dKey)}
                  onMouseLeave={() => setOpenDropdown(null)}
                  sx={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <Box
                    onClick={() => setOpenDropdown((prev) => (prev === dKey ? null : dKey))}
                    sx={{
                      cursor: 'pointer',
                      py: 0.3,
                      px: 0.9,
                      borderRadius: '3px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.2,
                      backgroundColor: isChildActive || isDropdownOpen ? '#D2E3F5' : 'transparent',
                      border: isChildActive || isDropdownOpen ? '1px solid #99BBE8' : '1px solid transparent',
                      '&:hover': {
                        backgroundColor: '#DCEBFA',
                        borderColor: '#A8C7EE',
                      },
                      transition: 'all 0.1s ease',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: '12.5px',
                        fontWeight: isChildActive ? 800 : 600,
                        color: isChildActive ? '#1E3A8A' : '#0F172A',
                      }}
                    >
                      {item.label}
                    </Typography>
                  </Box>

                  {/* Classic Windows Hover Dropdown */}
                  {isDropdownOpen && (
                    <Box
                      sx={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        minWidth: '175px',
                        bgcolor: '#F8FAFC',
                        border: '1px solid #94A3B8',
                        borderRadius: '2px',
                        boxShadow: '2px 4px 10px rgba(0, 0, 0, 0.18)',
                        py: 0.4,
                        zIndex: 1300,
                      }}
                    >
                      {subItems.map((sub) => {
                        const isSubSelected = activeTab === sub.tabKey;
                        return (
                          <Box
                            key={sub.tabKey}
                            onClick={() => {
                              setOpenDropdown(null);
                              handleTabClick(sub.tabKey);
                            }}
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              pl: 3.5,
                              pr: 2,
                              py: 0.65,
                              mx: 0.3,
                              borderRadius: '2px',
                              cursor: 'pointer',
                              bgcolor: isSubSelected ? '#D2E3F5' : 'transparent',
                              color: isSubSelected ? '#1E3A8A' : '#0F172A',
                              '&:hover': {
                                bgcolor: '#3399FF',
                                color: '#FFFFFF',
                              },
                            }}
                          >
                            <Typography
                              sx={{
                                fontSize: '12.5px',
                                fontWeight: isSubSelected ? 700 : 500,
                                color: 'inherit',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {sub.label}
                            </Typography>
                          </Box>
                        );
                      })}
                    </Box>
                  )}
                </Box>
              );
            }

            if (isProductMaster) {
              return (
                <Box
                  key={index}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    borderRadius: '3px',
                    backgroundColor: isTabActive ? '#D2E3F5' : 'transparent',
                    border: isTabActive ? '1px solid #99BBE8' : '1px solid transparent',
                    '&:hover': {
                      backgroundColor: '#DCEBFA',
                      borderColor: '#A8C7EE',
                    },
                    transition: 'all 0.1s ease',
                  }}
                >
                  <Box
                    onClick={() => item.tabKey && handleTabClick(item.tabKey)}
                    sx={{
                      cursor: 'pointer',
                      py: 0.3,
                      pl: 0.8,
                      pr: 0.2,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: '12.5px',
                        fontWeight: isTabActive ? 800 : 600,
                        color: isTabActive ? '#1E3A8A' : '#0F172A',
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
                        p: 0.1,
                        mr: 0.2,
                        color: isTabActive ? '#1E3A8A' : '#475569',
                        '&:hover': { color: '#1E3A8A' },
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
                  py: 0.3,
                  px: 0.8,
                  borderRadius: '3px',
                  backgroundColor: isTabActive ? '#D2E3F5' : 'transparent',
                  border: isTabActive ? '1px solid #99BBE8' : '1px solid transparent',
                  '&:hover': {
                    backgroundColor: '#DCEBFA',
                    borderColor: '#A8C7EE',
                  },
                  transition: 'all 0.1s ease',
                  whiteSpace: 'nowrap',
                }}
              >
                <Typography
                  sx={{
                    fontSize: '12.5px',
                    fontWeight: isTabActive ? 800 : 600,
                    color: isTabActive ? '#1E3A8A' : '#0F172A',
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
            p: 0.4,
            color: '#1E3A8A',
          }}
        >
          <MenuRoundedIcon sx={{ fontSize: 18 }} />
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
              borderRadius: '6px',
              minWidth: '180px',
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)',
              border: '1px solid #B0C4DE',
              backgroundColor: '#FFFFFF',
              mt: 0.5,
            },
          },
        }}
      >
        <MenuItem disabled sx={{ opacity: '1 !important', py: 1 }}>
          <ListItemIcon>
            <AdminPanelSettingsRoundedIcon sx={{ fontSize: 18, color: '#1E40AF' }} />
          </ListItemIcon>
          <Box>
            <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A', textTransform: 'capitalize' }}>
              {currentUsername}
            </Typography>
            <Typography sx={{ fontSize: '10px', color: currentUserRole === 'superadmin' ? '#D97706' : '#16A34A', fontWeight: 700 }}>
              {currentUserRole === 'superadmin' ? '👑 Super Admin' : 'Administrator'}
            </Typography>
          </Box>
        </MenuItem>
        <Divider sx={{ my: 0.5, borderColor: '#E2E8F0' }} />
        <MenuItem
          onClick={() => {
            handleCloseMenu();
            handleTabClick('Settings');
          }}
          sx={{ py: 0.8 }}
        >
          <ListItemIcon>
            <SettingsRoundedIcon sx={{ fontSize: 16, color: '#1E40AF' }} />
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
            <LockResetRoundedIcon sx={{ fontSize: 16, color: '#1E40AF' }} />
          </ListItemIcon>
          <Typography sx={{ fontSize: '12.5px', fontWeight: 600, color: '#1E293B' }}>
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
            sx={{ py: 0.8, backgroundColor: '#F0F9FF', '&:hover': { backgroundColor: '#E0F2FE' } }}
          >
            <ListItemIcon>
              <GetAppRoundedIcon sx={{ fontSize: 16, color: '#0284C7' }} />
            </ListItemIcon>
            <Typography sx={{ fontSize: '12.5px', fontWeight: 700, color: '#0369A1' }}>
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
              borderRadius: '6px',
              minWidth: '240px',
              boxShadow: '0 6px 20px rgba(0, 0, 0, 0.14)',
              border: '1px solid #B0C4DE',
              backgroundColor: '#FFFFFF',
              mt: 0.5,
              p: 0.5,
            },
          },
        }}
      >
        <Box sx={{ px: 1.5, py: 0.5 }}>
          <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
            Product Master Pages
          </Typography>
        </Box>
        <Divider sx={{ my: 0.5, borderColor: '#E2E8F0' }} />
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
                borderRadius: '4px',
                bgcolor: isSelected ? page.badgeBg : 'transparent',
                '&:hover': { bgcolor: '#F1F5F9' },
              }}
            >
              <ListItemIcon sx={{ minWidth: '28px' }}>
                {page.id === 'pricemap master' && <PriceChangeRoundedIcon sx={{ fontSize: 17, color: '#0284C7' }} />}
                {page.id === 'product-Retail sales' && <ShoppingCartRoundedIcon sx={{ fontSize: 17, color: '#16A34A' }} />}
                {page.id === 'product-price map' && <AltRouteRoundedIcon sx={{ fontSize: 17, color: '#EA580C' }} />}
                {page.id === 'product-whole sales' && <StorefrontRoundedIcon sx={{ fontSize: 17, color: '#7C3AED' }} />}
              </ListItemIcon>
              <Box>
                <Typography sx={{ fontSize: '12.5px', fontWeight: isSelected ? 800 : 600, color: isSelected ? page.badgeText : '#0F172A' }}>
                  {page.label}
                </Typography>
                <Typography sx={{ fontSize: '10.5px', color: '#64748B' }}>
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
              width: '270px',
              backgroundColor: '#EDF4FB',
              borderLeft: '1px solid #B0C4DE',
            },
          },
        }}
      >
        <Box sx={{ p: 1.5, background: '#1E3A8A', color: '#FFFFFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography sx={{ fontSize: '13px', fontWeight: 800 }}>
            {firmName}
          </Typography>
          <IconButton onClick={() => setMobileDrawerOpen(false)} sx={{ color: '#FFFFFF', p: 0.5 }}>
            <CloseRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Box>
        <List sx={{ p: 1 }}>
          {[
            { label: 'Customers', tab: 'All Customers' as NavTab, icon: <PeopleAltRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Sales Invoice', tab: 'GST Bill' as NavTab, icon: <DescriptionRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Estimate (Sales)', tab: 'Estimate' as NavTab, icon: <ReceiptLongRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Whole Sale (Case)', tab: 'Wholesale' as NavTab, icon: <StorefrontRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Purchase Entry', tab: 'Purchase Entry' as NavTab, icon: <AddShoppingCartRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Cash Entry (Transaction)', tab: 'Cash Entry' as NavTab, icon: <AccountBalanceWalletRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Journal Entry (Transaction)', tab: 'Journal Entry' as NavTab, icon: <MenuBookRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Product Master', tab: 'Product' as NavTab, icon: <Inventory2RoundedIcon sx={{ fontSize: 18 }} /> },
            // { label: 'Quotation', tab: 'Quotation' as NavTab, icon: <RequestQuoteRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Categories', tab: 'Categories' as NavTab, icon: <CategoryRoundedIcon sx={{ fontSize: 18 }} /> },
            // { label: 'Stock (Sales)', tab: 'Stock' as NavTab, icon: <TrendingUpRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Despatch', tab: 'Despatch' as NavTab, icon: <LocalShippingRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Reports', tab: 'Reports' as NavTab, icon: <AssessmentRoundedIcon sx={{ fontSize: 18 }} /> },
            // ...(isSuperAdmin ? [{ label: 'Chits', tab: 'Chits' as NavTab, icon: <SavingsRoundedIcon sx={{ fontSize: 18 }} /> }] : []),
            { label: 'Settings', tab: 'Settings' as NavTab, icon: <SettingsRoundedIcon sx={{ fontSize: 18 }} /> },
          ].map((item) => (
            <Box key={item.label}>
              <ListItem disablePadding sx={{ mb: 0.5 }}>
                <ListItemButton
                  onClick={() => handleTabClick(item.tab)}
                  sx={{
                    borderRadius: '4px',
                    backgroundColor: activeTab === item.tab ? '#D2E3F5' : 'transparent',
                    py: 0.8,
                  }}
                >
                  <ListItemIcon sx={{ minWidth: '32px', color: '#1E3A8A' }}>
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
