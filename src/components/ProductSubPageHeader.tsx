import React, { type FC } from 'react';
import {
  Box,
  Typography,
  Select,
  MenuItem,
  FormControl,
  Chip,
  Tooltip,
} from '@mui/material';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import PriceChangeRoundedIcon from '@mui/icons-material/PriceChangeRounded';
import ShoppingCartRoundedIcon from '@mui/icons-material/ShoppingCartRounded';
import AltRouteRoundedIcon from '@mui/icons-material/AltRouteRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import ArrowDropDownRoundedIcon from '@mui/icons-material/ArrowDropDownRounded';
import {
  PRODUCT_SUB_PAGES,
  type ProductSubPage,
} from '../types/productSubPages';

interface ProductSubPageHeaderProps {
  currentSubPage: ProductSubPage;
  onSubPageChange: (newPage: ProductSubPage) => void;
  year?: number;
  extraRightContent?: React.ReactNode;
}

export const ProductSubPageHeader: FC<ProductSubPageHeaderProps> = ({
  currentSubPage,
  onSubPageChange,
  year,
  extraRightContent,
}) => {
  const getSubPageIcon = (id: ProductSubPage) => {
    switch (id) {
      case 'pricemap master':
        return <PriceChangeRoundedIcon sx={{ fontSize: 16, color: '#3F8851' }} />;
      case 'product-Retail sales':
        return <ShoppingCartRoundedIcon sx={{ fontSize: 16, color: '#2F6B3B' }} />;
      case 'product-price map':
        return <AltRouteRoundedIcon sx={{ fontSize: 16, color: '#D97706' }} />;
      case 'product-whole sales':
        return <StorefrontRoundedIcon sx={{ fontSize: 16, color: '#1F4E29' }} />;
      case 'purchase entry':
        return <AddShoppingCartRoundedIcon sx={{ fontSize: 16, color: '#2F6B3B' }} />;
      case 'stock transfer':
        return <SwapHorizRoundedIcon sx={{ fontSize: 16, color: '#B45309' }} />;
    }
  };

  const currentConfig = PRODUCT_SUB_PAGES.find((p) => p.id === currentSubPage) || PRODUCT_SUB_PAGES[0];

  return (
    <Box sx={{ width: '100%', mb: 1 }}>
      {/* Top Main Header Bar with Dropdown Selector */}
      <Box
        sx={{
          background: 'linear-gradient(180deg, #FBFEFA 0%, #E2EFE0 100%)',
          border: '1px solid #C7DEC0',
          borderRadius: '10px 10px 0 0',
          px: 2,
          py: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1.5,
          boxShadow: '0 2px 6px rgba(47, 107, 59, 0.04)',
        }}
      >
        {/* Left: Product Master Title + Dropdown */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
            <Inventory2RoundedIcon sx={{ fontSize: 20, color: '#2F6B3B' }} />
            <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#1B4324', letterSpacing: '0.02em' }}>
              PRODUCT MASTER
            </Typography>
            <Typography sx={{ fontSize: '13.5px', fontWeight: 600, color: '#A8A29E' }}>
              /
            </Typography>
          </Box>

          {/* User Requested Subpage Dropdown */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
            <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#57534E' }}>
              Page / Module:
            </Typography>
            <FormControl size="small" sx={{ minWidth: 230 }}>
              <Select
                value={currentSubPage}
                onChange={(e) => onSubPageChange(e.target.value as ProductSubPage)}
                IconComponent={ArrowDropDownRoundedIcon}
                sx={{
                  height: '34px',
                  bgcolor: '#FFFFFF',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  color: '#1C1917',
                  borderRadius: '8px',
                  border: '1px solid #B7D1AF',
                  '& .MuiOutlinedInput-notchedOutline': {
                    border: 'none',
                  },
                  '&:hover': {
                    borderColor: '#2F6B3B',
                    bgcolor: '#FBFEFA',
                  },
                  '& .MuiSelect-select': {
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.8,
                    py: 0.5,
                  },
                }}
              >
                {PRODUCT_SUB_PAGES.map((page) => (
                  <MenuItem
                    key={page.id}
                    value={page.id}
                    sx={{
                      fontSize: '12.5px',
                      fontWeight: 600,
                      py: 0.8,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      '&.Mui-selected': {
                        bgcolor: page.badgeBg,
                        fontWeight: 800,
                        color: page.badgeText,
                      },
                    }}
                  >
                    {getSubPageIcon(page.id)}
                    <Box>
                      <Typography sx={{ fontSize: '12.5px', fontWeight: 700 }}>
                        {page.label}
                      </Typography>
                    </Box>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Box>

          {/* Active Badge */}
          <Chip
            size="small"
            label={currentConfig.shortName}
            sx={{
              height: '24px',
              fontSize: '11px',
              fontWeight: 800,
              bgcolor: currentConfig.badgeBg,
              color: currentConfig.badgeText,
              border: `1px solid ${currentConfig.color}40`,
            }}
          />
        </Box>

        {/* Right side: Year indicator & extra actions */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {extraRightContent}
          {year && (
            <Chip
              size="small"
              label={`FY: ${year}`}
              sx={{
                height: '24px',
                fontSize: '11px',
                fontWeight: 700,
                bgcolor: '#FEF3C7',
                color: '#92400E',
                border: '1px solid #FCD34D',
              }}
            />
          )}
        </Box>
      </Box>

      {/* Subpage Fast-Switch Navigation Tabs / Bar */}
      <Box
        sx={{
          bgcolor: '#F3F8F1',
          borderLeft: '1px solid #C7DEC0',
          borderRight: '1px solid #C7DEC0',
          borderBottom: '1px solid #C7DEC0',
          px: 1.5,
          py: 0.7,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          overflowX: 'auto',
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
        <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#57534E', whiteSpace: 'nowrap' }}>
          Quick Switch:
        </Typography>
        {PRODUCT_SUB_PAGES.map((page) => {
          const isActive = currentSubPage === page.id;
          return (
            <Tooltip key={page.id} title={page.description} arrow>
              <Box
                onClick={() => onSubPageChange(page.id)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.6,
                  px: 1.3,
                  py: 0.45,
                  borderRadius: '8px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  fontSize: '11.5px',
                  fontWeight: isActive ? 800 : 600,
                  bgcolor: isActive ? '#FFFFFF' : 'transparent',
                  color: isActive ? page.color : '#57534E',
                  border: isActive ? `1px solid ${page.color}` : '1px solid #E2D9C8',
                  boxShadow: isActive ? '0 2px 6px rgba(47, 107, 59, 0.08)' : 'none',
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: isActive ? '#FFFFFF' : '#E2EFE0',
                    borderColor: page.color,
                  },
                }}
              >
                {getSubPageIcon(page.id)}
                <span>{page.label}</span>
              </Box>
            </Tooltip>
          );
        })}
      </Box>
    </Box>
  );
};
