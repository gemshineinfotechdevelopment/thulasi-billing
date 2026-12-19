import { type FC } from 'react';
import { Box, Button, Typography } from '@mui/material';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';

export type WholesaleModuleTab =
  | 'Wholesale Customers'
  | 'Wholesale Payments'
  | 'Wholesale Ledger'
  | 'Wholesale Outstanding';

interface WholesaleSubNavBarProps {
  activeModule: WholesaleModuleTab;
  onNavigate?: (tab: WholesaleModuleTab) => void;
}

const ITEMS: Array<{
  key: WholesaleModuleTab;
  label: string;
  icon: typeof PeopleAltRoundedIcon;
}> = [
  { key: 'Wholesale Customers', label: 'Wholesale Customers', icon: PeopleAltRoundedIcon },
  { key: 'Wholesale Payments', label: 'Customer Payments', icon: PaymentsRoundedIcon },
  { key: 'Wholesale Ledger', label: 'Customer Ledger', icon: ReceiptLongRoundedIcon },
  { key: 'Wholesale Outstanding', label: 'Outstanding Summary', icon: AccountBalanceRoundedIcon },
];

export const WholesaleSubNavBar: FC<WholesaleSubNavBarProps> = ({ activeModule, onNavigate }) => {
  if (!onNavigate) return null;

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 1,
        px: 1.5,
        py: 0.7,
        mb: 1,
        bgcolor: '#FFFFFF',
        border: '1px solid #9BB3CC',
        borderRadius: '4px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
        <Typography
          sx={{
            fontSize: '11px',
            fontWeight: 800,
            color: '#475569',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            mr: 0.5,
          }}
        >
          Wholesale Accounting:
        </Typography>
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeModule === item.key;
          return (
            <Button
              key={item.key}
              size="small"
              onClick={() => onNavigate(item.key)}
              startIcon={<Icon sx={{ fontSize: 15 }} />}
              sx={{
                height: '28px',
                px: 1.2,
                borderRadius: '3px',
                textTransform: 'none',
                fontSize: '12px',
                fontWeight: isActive ? 800 : 600,
                bgcolor: isActive ? '#1E3A8A' : '#EDF4FB',
                color: isActive ? '#FFFFFF' : '#0F172A',
                border: `1px solid ${isActive ? '#1E3A8A' : '#94A3B8'}`,
                '&:hover': {
                  bgcolor: isActive ? '#1E40AF' : '#D2E3F5',
                },
              }}
            >
              {item.label}
            </Button>
          );
        })}
      </Box>
      <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#0369A1' }}>
        Wholesale Billing Only (Independent from Retail)
      </Typography>
    </Box>
  );
};
