import { useState, useEffect } from 'react';
import { ThemeProvider, CssBaseline, Box } from '@mui/material';
import { theme } from './theme/theme';
import { Navbar, type NavTab } from './components/Navbar';
import { LoginPage } from './components/LoginPage';
// import { CategoriesPage } from './components/CategoriesPage';
import { ProductsPage } from './components/ProductsPage';
import { SalesPage } from './components/SalesPage';
import { AllCustomersPage } from './components/AllCustomersPage';
import { AddCustomerPage } from './components/AddCustomerPage';
import { ParticularsPage } from './components/ParticularsPage';
import { WholesalePage } from './components/WholesalePage';
import { WholesaleCustomersPage } from './components/wholesale/WholesaleCustomersPage';
import { WholesalePaymentsPage } from './components/wholesale/WholesalePaymentsPage';
import { PurchaseEntryPage } from './components/PurchaseEntryPage';
import { PurchasePaymentsPage } from './components/PurchasePaymentsPage';
import { CashEntryPage } from './components/CashEntryPage';
// import { JournalEntryPage } from './components/JournalEntryPage';
// import { QuotationPage } from './components/QuotationPage';
import { GstBillPage } from './components/GstBillPage';
import { DespatchPage } from './components/DespatchPage';
// import { StockPage } from './components/StockPage';
import { ChitsPage } from './components/chits/ChitsPage';
import { StockMaintenancePage } from './components/StockMaintenancePage';
import { SettingsPage, getStoredSettings, DEFAULT_COMPANY_SETTINGS } from './components/SettingsPage';
import { SettingsApi } from './services/api';
import { syncModulePrintSettingsFromRemote } from './utils/modulePrintSettings';
import { YearRestrictionDialog } from './components/YearRestrictionDialog';
import { type ProductSubPage } from './types/productSubPages';

const ACTIVE_TAB_KEY = 'thulasi_active_tab';
const CUSTOMER_SUBVIEW_KEY = 'thulasi_customer_subview';
const PRODUCT_SUBPAGE_KEY = 'thulasi_product_subpage';

const VALID_TABS = [
  'All Customers',
  'Wholesale Customers',
  'Wholesale Payments',
  'Wholesale Ledger',
  'Wholesale Outstanding',
  'Reports',
  'Wholesale Bill',
  'GST Bills',
  'Day Book',
  'Purchase Report',
  'Analytics Report',
  'Purchase Entry',
  'Purchase Payments',
  'Estimate',
  'Wholesale',
  'Cash Entry',
  // 'Journal Entry',
  'Product',
  // 'Quotation',
  // 'Categories',
  // 'Stock',
  'GST Bill',
  'Despatch',
  'Chits',
  'Stock Maintenance',
  'Settings',
] as const;

function App() {
  // const [currentUserRole, setCurrentUserRole] = useState<string>(() => {
  //   try {
  //     const stored = sessionStorage.getItem('thulasi_auth_user') || localStorage.getItem('thulasi_auth_user');
  //     if (stored) {
  //       const parsed = JSON.parse(stored);
  //       return parsed.role || 'admin';
  //     }
  //   } catch {}
  //   return 'admin';
  // });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    // Purge persistent localStorage tokens so closing the window ends the session
    if (typeof window !== 'undefined') {
      localStorage.removeItem('thulasi_auth_token');
      localStorage.removeItem('thulasi_auth_user');
      localStorage.removeItem('apsara_auth_token');
      localStorage.removeItem('apsara_auth_user');
    }
    return Boolean(sessionStorage.getItem('thulasi_auth_token'));
  });
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const saved = localStorage.getItem(ACTIVE_TAB_KEY) || localStorage.getItem('apsara_active_tab');
    if (saved === 'Billing') return 'Estimate';
    if (saved === 'Sales') return 'Reports';
    // if (saved === 'Chits') {
    //   try {
    //     const stored = sessionStorage.getItem('thulasi_auth_user') || localStorage.getItem('thulasi_auth_user');
    //     if (stored) {
    //       const parsed = JSON.parse(stored);
    //       if (parsed.role === 'superadmin') return 'Chits';
    //     }
    //   } catch {}
    //   return 'All Customers';
    // }
    if (saved && VALID_TABS.includes(saved as NavTab)) {
      return saved as NavTab;
    }
    return 'All Customers';
  });
  const [productSubPage, setProductSubPage] = useState<ProductSubPage>(() => {
    const saved = localStorage.getItem(PRODUCT_SUBPAGE_KEY);
    if (
      saved === 'pricemap master' ||
      saved === 'product-Retail sales' ||
      saved === 'product-price map'
    ) {
      return saved as ProductSubPage;
    }
    return 'product-Retail sales';
  });
  const [customerSubView, setCustomerSubView] = useState<'list' | 'add'>(() => {
    const saved = localStorage.getItem(CUSTOMER_SUBVIEW_KEY) || localStorage.getItem('apsara_customer_subview');
    return saved === 'list' ? 'list' : 'list';
  });
  const [selectedCustomerName, setSelectedCustomerName] = useState<string>('');
  const [selectedWholesaleCustomerId, setSelectedWholesaleCustomerId] = useState<string>('');
  const [editingBill, setEditingBill] = useState<any | null>(null);

  const handleSelectProductSubPage = (sub: ProductSubPage) => {
    setProductSubPage(sub);
    localStorage.setItem(PRODUCT_SUBPAGE_KEY, sub);
    setActiveTab('Product');
    localStorage.setItem(ACTIVE_TAB_KEY, 'Product');
  };

  useEffect(() => {
    // Clear legacy sticky customer & stale cache if present
    ['varun_active_customer', 'dheeksha_active_customer', 'apsara_active_customer',
     'varun_gst_bills_history', 'dheeksha_gst_bills_history', 
     'varun_draft_bill', 'dheeksha_draft_bill', 'apsara_draft_bill',
     'varun_app_settings', 'dheeksha_app_settings', 'apsara_app_settings',
     'varun_auth_token', 'dheeksha_auth_token', 'apsara_auth_token',
     'varun_auth_user', 'dheeksha_auth_user', 'apsara_auth_user'].forEach(key => localStorage.removeItem(key));

    const updateTitle = () => {
      const settings = getStoredSettings();
      const compName = settings.companyName || 'THULASI CRACKERS';
      document.title = `${compName} - Billing & Management`;
    };
    updateTitle();

    // Fetch settings from MongoDB database so brand identity is always live across all devices
    SettingsApi.get()
      .then((res) => {
        const data = (res && typeof res === 'object' && 'data' in res && res.data) ? res.data : res;
        if (data && typeof data === 'object') {
          const compName = (!data.companyName || typeof data.companyName !== 'string' || data.companyName === 'false' || data.companyName.toLowerCase().includes('varun') || data.companyName.toLowerCase().includes('dheeksha') || data.companyName.toLowerCase().includes('apsara') || data.companyName.toLowerCase().includes('manjula') || data.companyName.toLowerCase().includes('s.v.m') || data.companyName.toLowerCase() === 'svm crackers')
            ? DEFAULT_COMPANY_SETTINGS.companyName
            : data.companyName;

          const compAddr = (!data.address || typeof data.address !== 'string' || data.address === 'false' || data.address.toLowerCase().includes('tirupur') || data.address.toLowerCase().includes('varun') || data.address.toLowerCase().includes('rajivgandhi') || data.address.toLowerCase().includes('67 - h/e'))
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
          localStorage.setItem('thulasi_app_settings', JSON.stringify(remoteSettings));
          syncModulePrintSettingsFromRemote(data);
          window.dispatchEvent(new Event('thulasi_settings_updated'));
          updateTitle();
        }
      })
      .catch((err) => {
        console.warn('Could not connect to settings API on startup:', err);
      });

    window.addEventListener('thulasi_settings_updated', updateTitle);
    return () => {
      window.removeEventListener('thulasi_settings_updated', updateTitle);
    };
  }, []);

  // useEffect(() => {
  //   try {
  //     const stored = sessionStorage.getItem('thulasi_auth_user') || localStorage.getItem('thulasi_auth_user');
  //     if (stored) {
  //       const parsed = JSON.parse(stored);
  //       if (parsed.role) {
  //         setCurrentUserRole(parsed.role);
  //         if (parsed.role !== 'superadmin' && activeTab === 'Chits') {
  //           setActiveTab('All Customers');
  //           localStorage.setItem(ACTIVE_TAB_KEY, 'All Customers');
  //         }
  //       }
  //     }
  //   } catch {}
  // }, [activeTab]);

  const handleLoginSuccess = (_user?: { username?: string; role?: string }) => {
    setIsAuthenticated(true);
    // const role = _user?.role || 'admin';
    // setCurrentUserRole(role);
    // if (role !== 'superadmin' && activeTab === 'Chits') {
    //   setActiveTab('All Customers');
    //   localStorage.setItem(ACTIVE_TAB_KEY, 'All Customers');
    // }
  };

  const handleLogout = () => {
    ['thulasi_auth_token', 'thulasi_auth_user', 'thulasi_active_customer', 'thulasi_draft_bill',
     'apsara_auth_token', 'apsara_auth_user', 'apsara_active_customer', 'apsara_draft_bill',
     'varun_auth_token', 'dheeksha_auth_token', 'varun_auth_user', 'dheeksha_auth_user',
     'varun_active_customer', 'dheeksha_active_customer',
     ACTIVE_TAB_KEY, CUSTOMER_SUBVIEW_KEY].forEach(key => {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    });
    sessionStorage.clear();
    setIsAuthenticated(false);
    // setCurrentUserRole('admin');
    setActiveTab('All Customers');
    setCustomerSubView('list');
  };

  const handleSelectTab = (tab: NavTab) => {
    // if (tab === 'Chits' && currentUserRole !== 'superadmin') {
    //   setActiveTab('All Customers');
    //   localStorage.setItem(ACTIVE_TAB_KEY, 'All Customers');
    //   return;
    // }
    setActiveTab(tab);
    localStorage.setItem(ACTIVE_TAB_KEY, tab);
    if (tab === 'All Customers') {
      setCustomerSubView('list');
      localStorage.setItem(CUSTOMER_SUBVIEW_KEY, 'list');
    }
    if (tab === 'Estimate' || tab === 'Wholesale' || tab === 'GST Bill') {
      setSelectedCustomerName('');
      setEditingBill(null);
    }
    if (tab === 'Wholesale Payments' || tab === 'Wholesale Ledger') {
      setSelectedWholesaleCustomerId('');
    }
  };

  const openWholesaleCustomerTab = (
    tab: 'Wholesale Payments' | 'Wholesale Ledger',
    customerId: string
  ) => {
    setSelectedWholesaleCustomerId(customerId);
    setActiveTab(tab);
    localStorage.setItem(ACTIVE_TAB_KEY, tab);
  };

  const handleCustomerSelectedForEstimate = (customerName: string) => {
    setSelectedCustomerName(customerName);
    setEditingBill(null);
    setActiveTab('Estimate');
    localStorage.setItem(ACTIVE_TAB_KEY, 'Estimate');
  };

  // const handleCustomerSelectedForQuotation = (customerName: string) => {
  //   setSelectedCustomerName(customerName);
  //   setEditingBill(null);
  //   setActiveTab('Quotation');
  //   localStorage.setItem(ACTIVE_TAB_KEY, 'Quotation');
  // };

  const handleCustomerSelectedForParticular = (customerName: string, _subTab?: string) => {
    // if (_subTab === 'Quotation') {
    //   handleCustomerSelectedForQuotation(customerName);
    // } else {
    handleCustomerSelectedForEstimate(customerName);
    // }
  };

  const handleEditBill = (bill: any) => {
    setEditingBill(bill);
    setSelectedCustomerName('');
    if (bill.billType === 'GST' || /^GST/i.test(String(bill.billNo || ''))) {
      setActiveTab('GST Bill');
      localStorage.setItem(ACTIVE_TAB_KEY, 'GST Bill');
    } else if (bill.billType === 'WHOLESALE') {
      setActiveTab('Wholesale');
      localStorage.setItem(ACTIVE_TAB_KEY, 'Wholesale');
    // } else if (bill.billType === 'QUOTATION') {
    //   setActiveTab('Quotation');
    //   localStorage.setItem(ACTIVE_TAB_KEY, 'Quotation');
    } else {
      setActiveTab('Estimate');
      localStorage.setItem(ACTIVE_TAB_KEY, 'Estimate');
    }
  };

  const handleEditBillSuccess = () => {
    const isGst = editingBill?.billType === 'GST' || /^GST/i.test(String(editingBill?.billNo || ''));
    const wasWholesale = editingBill?.billType === 'WHOLESALE' || /^WH-/i.test(String(editingBill?.billNo || ''));
    const nextTab: NavTab = isGst ? 'GST Bills' : wasWholesale ? 'Wholesale Bill' : 'Reports';
    setEditingBill(null);
    setActiveTab(nextTab);
    localStorage.setItem(ACTIVE_TAB_KEY, nextTab);
  };

  if (!isAuthenticated) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LoginPage onLoginSuccess={handleLoginSuccess} />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box
        sx={{
          minHeight: '100vh',
          backgroundColor: '#FFFFFF',
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
        }}
      >
        <Navbar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onLogout={handleLogout}
          productSubPage={productSubPage}
          onSelectProductSubPage={handleSelectProductSubPage}
        />

        <Box component="main" sx={{ flexGrow: 1, width: '100%', py: 0.5 }}>
          {/* All Customers Tab (Retail) */}
          {activeTab === 'All Customers' && (
            <>
              {customerSubView === 'add' ? (
                <AddCustomerPage
                  onCancel={() => setCustomerSubView('list')}
                  onSubmitSuccess={() => setCustomerSubView('list')}
                />
              ) : (
                <AllCustomersPage
                  onAddNewCustomer={() => setCustomerSubView('add')}
                  onSelectCustomerForParticular={handleCustomerSelectedForParticular}
                  onSelectCustomerForEstimate={handleCustomerSelectedForEstimate}
                  // onSelectCustomerForQuotation={handleCustomerSelectedForQuotation}
                  onEditBill={handleEditBill}
                />
              )}
            </>
          )}

          {/* Wholesale Customer Management & Payments System */}
          {activeTab === 'Wholesale Customers' && (
            <WholesaleCustomersPage
              onNavigateModule={(tab) => handleSelectTab(tab)}
              onViewCustomerLedger={(cid) => openWholesaleCustomerTab('Wholesale Ledger', cid)}
              onReceivePayment={(cid) => openWholesaleCustomerTab('Wholesale Payments', cid)}
            />
          )}
          {activeTab === 'Wholesale Payments' && (
            <WholesalePaymentsPage
              initialCustomerId={selectedWholesaleCustomerId}
              onNavigateModule={(tab) => handleSelectTab(tab)}
              onViewCustomerLedger={(cid) => openWholesaleCustomerTab('Wholesale Ledger', cid)}
            />
          )}

          {/* Reports & Bills Tabs: Day Book, Sales Bill, Wholesale Bill, GST Bills, Customer Ledger, Outstanding Summary, Purchase Report & Analytics Report */}
          {(activeTab === 'Reports' ||
            activeTab === 'Wholesale Bill' ||
            activeTab === 'GST Bills' ||
            activeTab === 'Day Book' ||
            activeTab === 'Wholesale Ledger' ||
            activeTab === 'Wholesale Outstanding' ||
            activeTab === 'Purchase Report' ||
            activeTab === 'Analytics Report') && (
            <SalesPage
              initialSubTab={
                activeTab === 'Day Book'
                  ? 'day-book'
                  : activeTab === 'Wholesale Bill'
                  ? 'wholesale-bill'
                  : activeTab === 'GST Bills'
                  ? 'gst-bill'
                  : activeTab === 'Wholesale Ledger'
                  ? 'wholesale-ledger'
                  : activeTab === 'Wholesale Outstanding'
                  ? 'wholesale-outstanding'
                  : activeTab === 'Purchase Report'
                  ? 'purchase-report'
                  : activeTab === 'Analytics Report'
                  ? 'analytics'
                  : 'sales-bill'
              }
              initialWholesaleCustomerId={selectedWholesaleCustomerId}
              onSelectReportNavTab={(tab) => handleSelectTab(tab)}
              onViewWholesaleLedger={(cid) => openWholesaleCustomerTab('Wholesale Ledger', cid)}
              onReceiveWholesalePayment={(cid) => openWholesaleCustomerTab('Wholesale Payments', cid)}
              onNewEstimate={() => handleSelectTab('Estimate')}
              onNewWholesale={() => handleSelectTab('Wholesale')}
              onNewGstBill={() => handleSelectTab('GST Bill')}
              onNewQuotation={() => handleSelectTab('Estimate')}
              onEditBill={handleEditBill}
            />
          )}

          {/* Purchase Entry Tab */}
          {activeTab === 'Purchase Entry' && <PurchaseEntryPage />}

          {/* Transaction Tabs: Cash Entry & Purchase Payments */}
          {activeTab === 'Cash Entry' && <CashEntryPage />}
          {activeTab === 'Purchase Payments' && <PurchasePaymentsPage />}
          {/* {activeTab === 'Journal Entry' && <JournalEntryPage />} */}

          {/* Estimate / Billing Tab (Adds to Sales) */}
          {activeTab === 'Estimate' && (
            <ParticularsPage
              mode="ESTIMATE"
              initialCustomerName={selectedCustomerName}
              editBillData={editingBill}
              onEditSuccess={handleEditBillSuccess}
            />
          )}

          {/* Wholesale Tab (Estimate format using Case instead of Qty) */}
          {activeTab === 'Wholesale' && (
            <WholesalePage
              initialCustomerName={selectedCustomerName}
              editBillData={editingBill}
              onEditSuccess={handleEditBillSuccess}
            />
          )}

          {/* Quotation Tab (Disabled / Commented out from UI) */}
          {/* {activeTab === 'Quotation' && (
            <QuotationPage
              initialCustomerName={selectedCustomerName}
              onNavigateToEstimate={(billData) => {
                setEditingBill(billData);
                setActiveTab('Estimate');
                localStorage.setItem(ACTIVE_TAB_KEY, 'Estimate');
              }}
              onNavigateToSales={() => {
                setActiveTab('Sales');
                localStorage.setItem(ACTIVE_TAB_KEY, 'Sales');
              }}
            />
          )} */}

          {/* GST Bill Tab */}
          {activeTab === 'GST Bill' && (
            <GstBillPage editBillData={editingBill} onEditSuccess={handleEditBillSuccess} />
          )}

          {/* Despatch Tab */}
          {activeTab === 'Despatch' && <DespatchPage />}

          {/* Categories Tab (Disabled / Commented out from UI) */}
          {/* {activeTab === 'Categories' && <CategoriesPage />} */}

          {/* Stock & Sales Analytics Tab (Disabled / Commented out from UI) */}
          {/* {activeTab === 'Stock' && <StockPage />} */}

          {/* Product Master Tab */}
          {activeTab === 'Product' && (
            <ProductsPage
              initialSubPage={productSubPage}
              onSubPageChangeProp={handleSelectProductSubPage}
            />
          )}

          {/* Chit Scheme Tab */}
          {activeTab === 'Chits' && <ChitsPage />}

          {/* Stock Maintenance Tab */}
          {activeTab === 'Stock Maintenance' && <StockMaintenancePage />}

          {/* Settings Tab */}
          {activeTab === 'Settings' && <SettingsPage />}
        </Box>
        {/* Global Custom Year Restriction Modal Dialog */}
        <YearRestrictionDialog />
      </Box>
    </ThemeProvider>
  );
}

export default App;
