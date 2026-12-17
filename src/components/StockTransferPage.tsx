import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Typography,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  CircularProgress,
  Autocomplete,
  TextField,
  Chip,
  Snackbar,
  Alert,
} from '@mui/material';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import WarehouseRoundedIcon from '@mui/icons-material/WarehouseRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import { ProductSubPageHeader } from './ProductSubPageHeader';
import { type ProductSubPage } from '../types/productSubPages';
import {
  InventoryApi,
  type InventoryItemRecord,
  type StockTransferRecord,
} from '../services/api';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';

interface StockTransferPageProps {
  onSubPageChange: (newPage: ProductSubPage) => void;
}

const getTodayIso = () => new Date().toISOString().split('T')[0];

export const StockTransferPage: React.FC<StockTransferPageProps> = ({ onSubPageChange }) => {
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);
  const [inventoryList, setInventoryList] = useState<InventoryItemRecord[]>([]);
  const [transfers, setTransfers] = useState<StockTransferRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Explicit Godown to Shop & Shop to Godown transfer fields
  const [selectedProduct, setSelectedProduct] = useState<InventoryItemRecord | null>(null);
  const [date, setDate] = useState<string>(getTodayIso);
  const [godownToShopQty, setGodownToShopQty] = useState<string>('');
  const [shopToGodownQty, setShopToGodownQty] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const loadData = async (yearVal: number = selectedYear) => {
    setLoading(true);
    try {
      const [invRes, trfRes] = await Promise.all([
        InventoryApi.getSummary(yearVal).catch(() => []),
        InventoryApi.getTransfers(yearVal).catch(() => []),
      ]);
      setInventoryList(Array.isArray(invRes) ? invRes : []);
      setTransfers(Array.isArray(trfRes) ? trfRes : []);
    } catch (err) {
      console.error('Failed to load stock transfers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(selectedYear);
    const onYearChange = (e: any) => {
      if (e?.detail?.year) {
        setSelectedYear(e.detail.year);
        loadData(e.detail.year);
      }
    };
    window.addEventListener(YEAR_CHANGE_EVENT, onYearChange);
    return () => window.removeEventListener(YEAR_CHANGE_EVENT, onYearChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTransferSubmit = async (direction: 'GODOWN_TO_SHOP' | 'SHOP_TO_GODOWN') => {
    if (!selectedProduct) {
      setToast({ open: true, message: 'Please select a product first.', severity: 'error' });
      return;
    }

    const rawQty = direction === 'GODOWN_TO_SHOP' ? godownToShopQty : shopToGodownQty;
    const qty = parseFloat(rawQty) || 0;
    if (qty <= 0) {
      setToast({
        open: true,
        message: `Please enter a valid ${direction === 'GODOWN_TO_SHOP' ? 'Godown to Shop' : 'Shop to Godown'} quantity.`,
        severity: 'error',
      });
      return;
    }

    setSubmitting(true);
    try {
      await InventoryApi.createTransfer({
        date,
        direction,
        productId: selectedProduct.productId,
        productName: selectedProduct.productName,
        sku: selectedProduct.sku,
        unit: selectedProduct.unit,
        quantity: qty,
        remarks: remarks.trim(),
        year: selectedYear,
      });

      setToast({
        open: true,
        message: `Transferred ${qty} ${selectedProduct.unit || 'Box'} (${
          direction === 'GODOWN_TO_SHOP' ? 'Godown → Shop' : 'Shop → Godown'
        }).`,
        severity: 'success',
      });
      setGodownToShopQty('');
      setShopToGodownQty('');
      setRemarks('');
      setSelectedProduct(null);
      await loadData(selectedYear);
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Stock transfer failed.', severity: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTransfer = async (trf: StockTransferRecord) => {
    if (!trf._id) return;
    if (!window.confirm(`Delete Stock Transfer ${trf.transferNo}? Balances will be reversed.`)) return;
    try {
      await InventoryApi.deleteTransfer(trf._id);
      setToast({ open: true, message: 'Stock transfer deleted and balances restored.', severity: 'success' });
      await loadData(selectedYear);
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to delete transfer.', severity: 'error' });
    }
  };

  const filteredTransfers = useMemo(() => {
    if (!searchTerm.trim()) return transfers;
    const term = searchTerm.toLowerCase().trim();
    return transfers.filter(
      (t) =>
        t.transferNo.toLowerCase().includes(term) ||
        t.productName.toLowerCase().includes(term) ||
        (t.remarks || '').toLowerCase().includes(term)
    );
  }, [transfers, searchTerm]);

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#F3F8F1', minHeight: 'calc(100vh - 84px)' }}>
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #C7DEC0',
          borderRadius: '12px',
          boxShadow: '0 4px 20px rgba(47, 107, 59, 0.06)',
          overflow: 'hidden',
        }}
      >
        <ProductSubPageHeader
          currentSubPage="stock transfer"
          onSubPageChange={onSubPageChange}
          year={selectedYear}
          extraRightContent={
            <Chip
              size="small"
              icon={<SwapHorizRoundedIcon sx={{ fontSize: 15, color: '#92400E' }} />}
              label={`${transfers.length} Transfers`}
              sx={{ bgcolor: '#FEF3C7', color: '#92400E', fontWeight: 800, fontSize: '11px', border: '1px solid #FCD34D' }}
            />
          }
        />

        <Box sx={{ p: { xs: 1.2, sm: 1.8 }, bgcolor: '#EBF4E7', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* Transfer Form with explicit Godown to Shop & Shop to Godown fields */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">Stock Transfer (Godown ↔ Shop)</legend>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '2fr 1fr 1.5fr' },
                gap: 1.2,
                mb: 1.5,
              }}
            >
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E', mb: 0.3 }}>
                  Select Product <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <Autocomplete
                  size="small"
                  options={inventoryList}
                  value={selectedProduct}
                  getOptionLabel={(opt) =>
                    `${opt.slNo ? `#${opt.slNo} ` : ''}${opt.productName} — Godown: ${opt.godownStock} | Shop: ${opt.shopStock}`
                  }
                  onChange={(_, val) => setSelectedProduct(val)}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Choose product to transfer..."
                      sx={{ bgcolor: '#FFFFFF', '& .MuiOutlinedInput-root': { height: '34px', fontSize: '12px' } }}
                    />
                  )}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E', mb: 0.3 }}>
                  Transfer Date <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <input
                  type="date"
                  className="erp-input"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E', mb: 0.3 }}>
                  Remarks
                </Typography>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Optional transfer note..."
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>
            </Box>

            {/* Live Stock Preview for Selected Product */}
            {selectedProduct && (
              <Box
                sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 1.5,
                  p: 1,
                  mb: 1.5,
                  bgcolor: '#F3F8F1',
                  border: '1px solid #C7DEC0',
                  borderRadius: '8px',
                }}
              >
                <Chip
                  icon={<WarehouseRoundedIcon sx={{ fontSize: 15 }} />}
                  label={`Current Godown Stock: ${selectedProduct.godownStock} ${selectedProduct.unit || 'Box'}`}
                  sx={{ bgcolor: '#FEF3C7', color: '#92400E', fontWeight: 800, fontSize: '12px' }}
                />
                <Chip
                  icon={<StorefrontRoundedIcon sx={{ fontSize: 15 }} />}
                  label={`Current Shop Stock: ${selectedProduct.shopStock} ${selectedProduct.unit || 'Box'}`}
                  sx={{ bgcolor: '#E3F0DF', color: '#1F4E29', fontWeight: 800, fontSize: '12px' }}
                />
                <Chip
                  label={`Total Stock: ${selectedProduct.totalStock} ${selectedProduct.unit || 'Box'}`}
                  sx={{ bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', color: '#1C1917', fontWeight: 700, fontSize: '12px' }}
                />
              </Box>
            )}

            {/* Dedicated Godown to Shop & Shop to Godown Fields */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
                gap: 1.5,
              }}
            >
              {/* Godown to Shop Field */}
              <Box
                sx={{
                  p: 1.5,
                  bgcolor: '#FFFBEB',
                  border: '1px solid #FCD34D',
                  borderRadius: '10px',
                }}
              >
                <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#92400E', mb: 0.8 }}>
                  Godown to Shop
                </Typography>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <input
                    type="number"
                    className="erp-input"
                    min={1}
                    placeholder="Enter Godown to Shop Qty"
                    value={godownToShopQty}
                    onChange={(e) => setGodownToShopQty(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    variant="contained"
                    disabled={submitting}
                    onClick={() => handleTransferSubmit('GODOWN_TO_SHOP')}
                    sx={{
                      bgcolor: '#B45309',
                      '&:hover': { bgcolor: '#92400E' },
                      whiteSpace: 'nowrap',
                      px: 2,
                    }}
                  >
                    Transfer to Shop
                  </Button>
                </Box>
              </Box>

              {/* Shop to Godown Field */}
              <Box
                sx={{
                  p: 1.5,
                  bgcolor: '#F3F8F1',
                  border: '1px solid #A3CFA0',
                  borderRadius: '10px',
                }}
              >
                <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#1F4E29', mb: 0.8 }}>
                  Shop to Godown
                </Typography>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                  <input
                    type="number"
                    className="erp-input"
                    min={1}
                    placeholder="Enter Shop to Godown Qty"
                    value={shopToGodownQty}
                    onChange={(e) => setShopToGodownQty(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    variant="contained"
                    disabled={submitting}
                    onClick={() => handleTransferSubmit('SHOP_TO_GODOWN')}
                    sx={{
                      bgcolor: '#2F6B3B',
                      '&:hover': { bgcolor: '#1F4E29' },
                      whiteSpace: 'nowrap',
                      px: 2,
                    }}
                  >
                    Transfer to Godown
                  </Button>
                </Box>
              </Box>
            </Box>
          </fieldset>

          {/* Transfer History Log */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">Stock Transfer History</legend>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.2, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="erp-input"
                placeholder="Search transfer #, product, remarks..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ width: '280px', maxWidth: '100%' }}
              />
              <Button
                size="small"
                startIcon={<RefreshRoundedIcon />}
                onClick={() => loadData(selectedYear)}
                sx={{ bgcolor: '#EBF4E7', border: '1px solid #C7DEC0', color: '#1F4E29' }}
              >
                Refresh
              </Button>
            </Box>

            <TableContainer sx={{ border: '1px solid #C7DEC0', borderRadius: '8px', maxHeight: '420px' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Transfer #</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Direction</TableCell>
                    <TableCell>Product Name</TableCell>
                    <TableCell align="right">Qty</TableCell>
                    <TableCell align="center">Godown (Before → After)</TableCell>
                    <TableCell align="center">Shop (Before → After)</TableCell>
                    <TableCell>Remarks</TableCell>
                    <TableCell align="center">Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={9} align="center" sx={{ py: 3 }}>
                        <CircularProgress size={22} sx={{ color: '#2F6B3B' }} />
                      </TableCell>
                    </TableRow>
                  ) : filteredTransfers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} align="center" sx={{ py: 3, color: '#57534E' }}>
                        No stock transfers recorded for {selectedYear}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredTransfers.map((trf) => (
                      <TableRow key={trf._id || trf.transferNo} hover>
                        <TableCell sx={{ fontWeight: 800, color: '#2F6B3B' }}>{trf.transferNo}</TableCell>
                        <TableCell>{trf.date}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={trf.direction === 'GODOWN_TO_SHOP' ? 'Godown to Shop' : 'Shop to Godown'}
                            sx={{
                              height: '20px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                              bgcolor: trf.direction === 'GODOWN_TO_SHOP' ? '#FEF3C7' : '#E3F0DF',
                              color: trf.direction === 'GODOWN_TO_SHOP' ? '#92400E' : '#1F4E29',
                            }}
                          />
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{trf.productName}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>{trf.quantity}</TableCell>
                        <TableCell align="center">{trf.godownBefore} → <strong>{trf.godownAfter}</strong></TableCell>
                        <TableCell align="center">{trf.shopBefore} → <strong>{trf.shopAfter}</strong></TableCell>
                        <TableCell>{trf.remarks || '-'}</TableCell>
                        <TableCell align="center">
                          <IconButton size="small" color="error" onClick={() => handleDeleteTransfer(trf)}>
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </fieldset>
        </Box>
      </Box>

      <Snackbar open={toast.open} autoHideDuration={3500} onClose={() => setToast((p) => ({ ...p, open: false }))}>
        <Alert severity={toast.severity} onClose={() => setToast((p) => ({ ...p, open: false }))}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default StockTransferPage;
