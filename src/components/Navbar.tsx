import { useState, useEffect, useMemo, useRef, type FC, type MouseEvent } from 'react';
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
// import CategoryRoundedIcon from '@mui/icons-material/CategoryRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
// import RequestQuoteRoundedIcon from '@mui/icons-material/RequestQuoteRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
// import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import LockResetRoundedIcon from '@mui/icons-material/LockResetRounded';
import GetAppRoundedIcon from '@mui/icons-material/GetAppRounded';
import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import AnalyticsRoundedIcon from '@mui/icons-material/AnalyticsRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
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
import productsIcon from '../assets/icons/products.png';
import customersIcon from '../assets/icons/customers.png';
import estimateIcon from '../assets/icons/estimate.png';
import wholesaleIcon from '../assets/icons/wholesale.png';
import purchaseEntryIcon from '../assets/icons/purchase-entry.png';
import salesInvoiceIcon from '../assets/icons/sales-invoice.png';
import cashEntryIcon from '../assets/icons/cash-entry.png';
import despatchIcon from '../assets/icons/despatch.png';
import dayBookIcon from '../assets/icons/day-book.png';
import salesReportIcon from '../assets/icons/sales-report.png';
import analyticsReportIcon from '../assets/icons/analytics-report.png';
import settingsIcon from '../assets/icons/settings.png';

export type NavTab =
  | 'All Customers'
  | 'Wholesale Customers'
  | 'Wholesale Payments'
  | 'Wholesale Ledger'
  | 'Wholesale Outstanding'
  | 'Reports'
  | 'Day Book'
  | 'Analytics Report'
  | 'Purchase Entry'
  | 'Estimate'
  | 'Wholesale'
  | 'Cash Entry'
  | 'Journal Entry'
  | 'Product'
  | 'GST Bill'
  | 'Despatch'
  | 'Settings';
// Disabled from UI: 'Quotation' | 'Categories' | 'Stock' | 'Chits'

interface NavbarProps {
  activeTab?: NavTab;
  onSelectTab?: (tab: NavTab) => void;
  onLogout?: () => void;
  productSubPage?: ProductSubPage;
  onSelectProductSubPage?: (subPage: ProductSubPage) => void;
}

type HoverDropdownKey = 'master' | 'sales' | 'transaction' | 'reports';

interface ErpMenuItem {
  label: string;
  tabKey?: NavTab;
  dropdownKey?: HoverDropdownKey;
  isAction?: boolean;
}

const DROPDOWN_MENUS: Record<HoverDropdownKey, Array<{ label: string; tabKey: NavTab }>> = {
  master: [
    { label: 'Wholesale Customers', tabKey: 'Wholesale Customers' },
    { label: 'Customers (Retail)', tabKey: 'All Customers' },
    { label: 'Product Master', tabKey: 'Product' },
  ],
  sales: [
    { label: 'Sales Invoice', tabKey: 'GST Bill' },
    { label: 'Estimate', tabKey: 'Estimate' },
    { label: 'Whole Sale', tabKey: 'Wholesale' },
  ],
  transaction: [
    { label: 'Cash Entry', tabKey: 'Cash Entry' },
    { label: 'Journal Entry', tabKey: 'Journal Entry' },
    { label: 'Customer Payments', tabKey: 'Wholesale Payments' },
  ],
  reports: [
    { label: 'Day Book', tabKey: 'Day Book' },
    { label: 'Sales Bill', tabKey: 'Reports' },
    { label: 'Customer Ledger', tabKey: 'Wholesale Ledger' },
    { label: 'Wholesale Outstanding', tabKey: 'Wholesale Outstanding' },
    { label: 'Analytics Report', tabKey: 'Analytics Report' },
  ],
};

const QUICK_TOOLBAR_ITEMS: Array<{ label: string; tabKey: NavTab; icon: string }> = [
  { label: 'Products', tabKey: 'Product', icon: productsIcon },
  { label: 'Customers', tabKey: 'All Customers', icon: customersIcon },
  { label: 'Estimate', tabKey: 'Estimate', icon: estimateIcon },
  { label: 'Whole Sale', tabKey: 'Wholesale', icon: wholesaleIcon },
  { label: 'Purchase Entry', tabKey: 'Purchase Entry', icon: purchaseEntryIcon },
  { label: 'Sales Invoice', tabKey: 'GST Bill', icon: salesInvoiceIcon },
  { label: 'Cash Entry', tabKey: 'Cash Entry', icon: cashEntryIcon },
  { label: 'Despatch', tabKey: 'Despatch', icon: despatchIcon },
  { label: 'Day Book', tabKey: 'Day Book', icon: dayBookIcon },
  { label: 'Reports', tabKey: 'Reports', icon: salesReportIcon },
  { label: 'Analytics Report', tabKey: 'Analytics Report', icon: analyticsReportIcon },
  { label: 'Settings', tabKey: 'Settings', icon: settingsIcon },
];

export const Navbar: FC<NavbarProps> = ({
  activeTab = 'All Customers',
  onSelectTab,
  onLogout,
  productSubPage = 'product-Retail sales',
  onSelectProductSubPage,
}) => {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [openDropdown, setOpenDropdown] = useState<HoverDropdownKey | null>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number } | null>(null);
  const menuBarRef = useRef<HTMLDivElement | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [currentUsername, setCurrentUsername] = useState<string>('Administrator');
  const [currentUserRole, setCurrentUserRole] = useState<string>(() => {
    try {
      const stored = sessionStorage.getItem('thulasi_auth_user') || localStorage.getItem('thulasi_auth_user');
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
      const stored = sessionStorage.getItem('thulasi_auth_user') || localStorage.getItem('thulasi_auth_user');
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
    window.addEventListener('thulasi_settings_updated', handleSettingsUpdate);
    return () => {
      window.removeEventListener('thulasi_settings_updated', handleSettingsUpdate);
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
    setOpenDropdown(null);
    setMobileDrawerOpen(false);
  };

  useEffect(() => {
    if (!openDropdown) return;
    const handleOutside = (e: Event) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [openDropdown]);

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
    { label: 'Master', dropdownKey: 'master' },
    { label: 'Sales', dropdownKey: 'sales' },
    { label: 'Purchase Entry', tabKey: 'Purchase Entry' },
    { label: 'Transaction', dropdownKey: 'transaction' },
    // { label: 'Quotation', tabKey: 'Quotation' },
    // { label: 'Categories', tabKey: 'Categories' },
    // { label: 'Stock', tabKey: 'Stock' },
    { label: 'Despatch', tabKey: 'Despatch' },
    { label: 'Reports', dropdownKey: 'reports' },
    // ...(isSuperAdmin ? [{ label: 'Chits', tabKey: 'Chits' as NavTab }] : []),
    { label: 'Settings', tabKey: 'Settings' },
  ];

  const firmName = (companySettings.companyName || 'THULASI CRACKERS').toUpperCase();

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

      {/* 2. Desktop & Mobile ERP Menu Bar */}
      <Box
        ref={menuBarRef}
        sx={{
          width: '100%',
          backgroundColor: '#EDF4FB',
          borderBottom: '1px solid #B0C4DE',
          px: { xs: 1, sm: 2 },
          height: '34px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 0.5,
          position: 'relative',
          zIndex: 1100,
        }}
      >
        {/* Scrollable Menu Links on narrow viewports */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 0.8, sm: 2 },
            flex: 1,
            minWidth: 0,
            overflowX: { xs: 'auto', md: 'visible' },
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {erpMenuItems.map((item, index) => {
            const isTabActive = item.tabKey && activeTab === item.tabKey;
            if (item.dropdownKey) {
              const dKey = item.dropdownKey;
              const subItems = DROPDOWN_MENUS[dKey];
              const isDropdownOpen = openDropdown === dKey;
              const isChildActive = subItems.some((sub) => activeTab === sub.tabKey);

              const updatePosFromEl = (el: HTMLElement) => {
                const rect = el.getBoundingClientRect();
                const maxLeft = typeof window !== 'undefined' ? window.innerWidth - 195 : rect.left;
                setDropdownPos({
                  top: rect.bottom,
                  left: Math.max(8, Math.min(rect.left, maxLeft)),
                });
              };

              return (
                <Box
                  key={index}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') {
                      updatePosFromEl(e.currentTarget);
                      setOpenDropdown(dKey);
                    }
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') {
                      setOpenDropdown(null);
                    }
                  }}
                  sx={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Box
                    onClick={(e) => {
                      e.stopPropagation();
                      if (openDropdown === dKey) {
                        setOpenDropdown(null);
                      } else {
                        updatePosFromEl(e.currentTarget);
                        setOpenDropdown(dKey);
                      }
                    }}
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

                  {/* Fixed-positioned Dropdown so mobile overflowX:auto never clips it */}
                  {isDropdownOpen && dropdownPos && (
                    <Box
                      sx={{
                        position: 'fixed',
                        top: `${dropdownPos.top}px`,
                        left: `${dropdownPos.left}px`,
                        minWidth: '180px',
                        bgcolor: '#F8FAFC',
                        border: '1px solid #94A3B8',
                        borderRadius: '3px',
                        boxShadow: '2px 4px 12px rgba(0, 0, 0, 0.2)',
                        py: 0.4,
                        zIndex: 1400,
                      }}
                    >
                      {subItems.map((sub) => {
                        const isSubSelected = activeTab === sub.tabKey;
                        return (
                          <Box
                            key={sub.tabKey}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenDropdown(null);
                              handleTabClick(sub.tabKey);
                            }}
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              pl: 2.5,
                              pr: 2,
                              py: 0.7,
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

            return (
              <Box
                key={index}
                onClick={() => item.tabKey && handleTabClick(item.tabKey)}
                sx={{
                  cursor: 'pointer',
                  py: 0.3,
                  px: 0.8,
                  borderRadius: '3px',
                  flexShrink: 0,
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

        {/* Mobile Hamburger Drawer Toggle pinned outside scrollable menu links */}
        <IconButton
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Open navigation menu"
          sx={{
            display: { xs: 'flex', md: 'none' },
            flexShrink: 0,
            p: 0.5,
            color: '#1E3A8A',
            bgcolor: '#DCEBFA',
            border: '1px solid #99BBE8',
            borderRadius: '4px',
          }}
        >
          <MenuRoundedIcon sx={{ fontSize: 18 }} />
        </IconButton>
      </Box>

      {/* 3. Classic Windows ERP Icon Toolbar Strip */}
      <Box
        sx={{
          width: '100%',
          background: 'linear-gradient(180deg, #F8FAFC 0%, #E2E8F0 100%)',
          borderBottom: '1px solid #94A3B8',
          px: { xs: 0.8, sm: 2 },
          py: 0.45,
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 0.6, sm: 1, md: 1.8 },
          overflowX: 'auto',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        {QUICK_TOOLBAR_ITEMS.map((item) => {
          const isActive = activeTab === item.tabKey;
          return (
            <Box
              key={item.tabKey}
              onClick={() => handleTabClick(item.tabKey)}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                px: 1,
                py: 0.35,
                minWidth: '64px',
                borderRadius: '4px',
                cursor: 'pointer',
                bgcolor: isActive ? '#D2E3F5' : 'transparent',
                border: isActive ? '1px solid #7DA2CE' : '1px solid transparent',
                boxShadow: isActive ? 'inset 0 1px 0 rgba(255,255,255,0.65)' : 'none',
                transition: 'all 0.12s ease',
                flexShrink: 0,
                '&:hover': {
                  bgcolor: isActive ? '#C6DCF3' : '#EBF3FC',
                  borderColor: '#99BBE8',
                },
              }}
            >
              <Box
                component="img"
                src={item.icon}
                alt={item.label}
                sx={{
                  width: 24,
                  height: 24,
                  objectFit: 'contain',
                  mb: 0.2,
                  pointerEvents: 'none',
                }}
              />
              <Typography
                sx={{
                  fontSize: '10.5px',
                  lineHeight: 1.15,
                  fontWeight: isActive ? 800 : 600,
                  color: isActive ? '#1E3A8A' : '#1E293B',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.label}
              </Typography>
            </Box>
          );
        })}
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
            { label: 'Wholesale Customers', tab: 'Wholesale Customers' as NavTab, icon: <PeopleAltRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Customers (Retail)', tab: 'All Customers' as NavTab, icon: <PeopleAltRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Sales Invoice', tab: 'GST Bill' as NavTab, icon: <DescriptionRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Estimate (Sales)', tab: 'Estimate' as NavTab, icon: <ReceiptLongRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Whole Sale (Case)', tab: 'Wholesale' as NavTab, icon: <StorefrontRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Purchase Entry', tab: 'Purchase Entry' as NavTab, icon: <AddShoppingCartRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Cash Entry (Transaction)', tab: 'Cash Entry' as NavTab, icon: <AccountBalanceWalletRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Journal Entry (Transaction)', tab: 'Journal Entry' as NavTab, icon: <MenuBookRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Customer Payments', tab: 'Wholesale Payments' as NavTab, icon: <PaymentsRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Customer Ledger', tab: 'Wholesale Ledger' as NavTab, icon: <ReceiptLongRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Wholesale Outstanding', tab: 'Wholesale Outstanding' as NavTab, icon: <AccountBalanceRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Product Master', tab: 'Product' as NavTab, icon: <Inventory2RoundedIcon sx={{ fontSize: 18 }} /> },
            // { label: 'Quotation', tab: 'Quotation' as NavTab, icon: <RequestQuoteRoundedIcon sx={{ fontSize: 18 }} /> },
            // { label: 'Categories', tab: 'Categories' as NavTab, icon: <CategoryRoundedIcon sx={{ fontSize: 18 }} /> },
            // { label: 'Stock (Sales)', tab: 'Stock' as NavTab, icon: <TrendingUpRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Despatch', tab: 'Despatch' as NavTab, icon: <LocalShippingRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Day Book (Reports)', tab: 'Day Book' as NavTab, icon: <MenuBookRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Sales Bill (Reports)', tab: 'Reports' as NavTab, icon: <AssessmentRoundedIcon sx={{ fontSize: 18 }} /> },
            { label: 'Analytics Report', tab: 'Analytics Report' as NavTab, icon: <AnalyticsRoundedIcon sx={{ fontSize: 18 }} /> },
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
