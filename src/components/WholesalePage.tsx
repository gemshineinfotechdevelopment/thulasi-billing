import React, { useState } from 'react';
import { Box, Typography, Tabs, Tab } from '@mui/material';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import ListAltRoundedIcon from '@mui/icons-material/ListAltRounded';
import { ParticularsPage } from './ParticularsPage';
import { SalesPage } from './SalesPage';
import { ProductsPage } from './ProductsPage';
import { type ProductSubPage } from '../types/productSubPages';

export type WholesaleSubTab = 'billing' | 'sales' | 'products';

const WHOLESALE_TAB_STORAGE_KEY = 'svm_wholesale_active_subtab';

interface WholesalePageProps {
  initialCustomerName?: string;
  editBillData?: any | null;
  onEditBill?: (bill: any) => void;
  onEditSuccess?: () => void;
  onSelectProductSubPage?: (subPage: ProductSubPage) => void;
}

export const WholesalePage: React.FC<WholesalePageProps> = ({
  initialCustomerName,
  editBillData,
  onEditBill,
  onEditSuccess,
  onSelectProductSubPage,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<WholesaleSubTab>(() => {
    if (editBillData || initialCustomerName) return 'billing';
    try {
      const saved = localStorage.getItem(WHOLESALE_TAB_STORAGE_KEY);
      if (saved === 'billing' || saved === 'sales' || saved === 'products') {
        return saved;
      }
    } catch {}
    return 'billing';
  });

  const resolvedSubTab: WholesaleSubTab = editBillData ? 'billing' : activeSubTab;

  const handleTabChange = (_: React.SyntheticEvent, newValue: WholesaleSubTab) => {
    if (editBillData && newValue !== 'billing' && onEditSuccess) {
      onEditSuccess();
    }
    setActiveSubTab(newValue);
    try {
      localStorage.setItem(WHOLESALE_TAB_STORAGE_KEY, newValue);
    } catch {}
  };

  return (
    <Box sx={{ width: '100%', bgcolor: '#F3F8F1', minHeight: 'calc(100vh - 84px)', boxSizing: 'border-box', pt: 1 }}>
      {/* Wholesale Section Sub-Navigation Bar */}
      <Box
        sx={{
          mx: { xs: 1, sm: 2 },
          bgcolor: '#FFFFFF',
          border: '1px solid #C7DEC0',
          borderRadius: '12px',
          boxShadow: '0 4px 16px rgba(47, 107, 59, 0.06)',
          overflow: 'hidden',
        }}
      >
        <Box
          sx={{
            background: 'linear-gradient(135deg, #2F6B3B 0%, #1F4E29 100%)',
            borderBottom: '2px solid #D97706',
            px: 2.2,
            py: 1.1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <StorefrontRoundedIcon sx={{ fontSize: 20, color: '#FDE68A' }} />
            <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#FFFFFF' }}>
              Wholesale Section
            </Typography>
            <Typography
              sx={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#92400E',
                bgcolor: '#FEF3C7',
                border: '1px solid #FCD34D',
                px: 1.2,
                py: 0.2,
                borderRadius: '999px',
              }}
            >
              Wholesale Billing, Sales & Catalog
            </Typography>
          </Box>
        </Box>

        <Tabs
          value={resolvedSubTab}
          onChange={handleTabChange}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            minHeight: '42px',
            bgcolor: '#FBFEFA',
            px: 1.5,
            '& .MuiTab-root': {
              minHeight: '42px',
              textTransform: 'none',
              fontSize: '12.5px',
              fontWeight: 700,
              color: '#57534E',
              py: 0.8,
            },
            '& .Mui-selected': {
              color: '#2F6B3B !important',
            },
            '& .MuiTabs-indicator': {
              backgroundColor: '#D97706',
              height: '3px',
              borderRadius: '3px 3px 0 0',
            },
          }}
        >
          <Tab
            value="billing"
            icon={<ReceiptLongRoundedIcon sx={{ fontSize: 17 }} />}
            iconPosition="start"
            label="Wholesale Billing"
          />
          <Tab
            value="sales"
            icon={<ListAltRoundedIcon sx={{ fontSize: 17 }} />}
            iconPosition="start"
            label="Wholesale Sales"
          />
          <Tab
            value="products"
            icon={<Inventory2RoundedIcon sx={{ fontSize: 17 }} />}
            iconPosition="start"
            label="Wholesale Products"
          />
        </Tabs>
      </Box>

      {/* Active Wholesale Sub-Tab Content */}
      <Box sx={{ width: '100%' }}>
        {resolvedSubTab === 'billing' && (
          <ParticularsPage
            mode="WHOLESALE"
            initialCustomerName={initialCustomerName}
            editBillData={editBillData}
            onEditSuccess={() => {
              if (onEditSuccess) onEditSuccess();
              setActiveSubTab('sales');
              try {
                localStorage.setItem(WHOLESALE_TAB_STORAGE_KEY, 'sales');
              } catch {}
            }}
          />
        )}

        {resolvedSubTab === 'sales' && (
          <SalesPage
            billType="WHOLESALE"
            onNewEstimate={() => {
              setActiveSubTab('billing');
              try {
                localStorage.setItem(WHOLESALE_TAB_STORAGE_KEY, 'billing');
              } catch {}
            }}
            onEditBill={(bill) => {
              if (onEditBill) {
                onEditBill(bill);
              } else {
                setActiveSubTab('billing');
              }
            }}
          />
        )}

        {resolvedSubTab === 'products' && (
          <ProductsPage
            initialSubPage="product-whole sales"
            onSubPageChangeProp={(sub) => {
              if (sub !== 'product-whole sales' && onSelectProductSubPage) {
                onSelectProductSubPage(sub);
              }
            }}
          />
        )}
      </Box>
    </Box>
  );
};

export default WholesalePage;
