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
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import { ProductSubPageHeader } from './ProductSubPageHeader';
import { type ProductSubPage } from '../types/productSubPages';
import {
  ProductsApi,
  InventoryApi,
  type PurchaseEntryRecord,
  type PurchaseEntryItemPayload,
} from '../services/api';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';

interface PurchaseEntryPageProps {
  onSubPageChange: (newPage: ProductSubPage) => void;
}

const getTodayIso = () => new Date().toISOString().split('T')[0];

export const PurchaseEntryPage: React.FC<PurchaseEntryPageProps> = ({ onSubPageChange }) => {
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);
  const [products, setProducts] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<PurchaseEntryRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Form states
  const [purchaseNo, setPurchaseNo] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayIso);
  const [supplierName, setSupplierName] = useState<string>('');
  const [invoiceNo, setInvoiceNo] = useState<string>('');
  const [destination, setDestination] = useState<'Godown' | 'Shop'>('Godown');
  const [notes, setNotes] = useState<string>('');

  // Quick Add Row state
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [itemQty, setItemQty] = useState<string>('1');
  const [itemRate, setItemRate] = useState<string>('0');
  const [items, setItems] = useState<PurchaseEntryItemPayload[]>([]);
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const loadData = async (yearVal: number = selectedYear) => {
    setLoading(true);
    try {
      const [prodRes, purchRes] = await Promise.all([
        ProductsApi.getAll(undefined, yearVal).catch(() => []),
        InventoryApi.getPurchases(yearVal).catch(() => []),
      ]);
      setProducts(Array.isArray(prodRes) ? prodRes : []);
      setPurchases(Array.isArray(purchRes) ? purchRes : []);
    } catch (err) {
      console.error('Failed to load purchase entries:', err);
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

  const handleAddItem = () => {
    if (!selectedProduct) {
      setToast({ open: true, message: 'Please select a product.', severity: 'error' });
      return;
    }
    const qty = parseFloat(itemQty) || 0;
    const rate = parseFloat(itemRate) || 0;
    if (qty <= 0) {
      setToast({ open: true, message: 'Quantity must be greater than 0.', severity: 'error' });
      return;
    }

    const newItem: PurchaseEntryItemPayload = {
      productId: String(selectedProduct._id || selectedProduct.id || ''),
      productName: selectedProduct.name,
      sku: selectedProduct.sku || String(selectedProduct.slNo || ''),
      category: selectedProduct.category || 'General',
      unit: selectedProduct.unit || 'Box',
      quantity: qty,
      pcs: Number(selectedProduct.pcs) || 0,
      rate,
      amount: Math.round(qty * rate * 100) / 100,
    };

    setItems((prev) => [...prev, newItem]);
    setSelectedProduct(null);
    setItemQty('1');
    setItemRate('0');
  };

  const handleRemoveItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalPurchaseAmount = useMemo(
    () => items.reduce((sum, i) => sum + (Number(i.amount) || 0), 0),
    [items]
  );

  const handleSavePurchase = async () => {
    if (!supplierName.trim()) {
      setToast({ open: true, message: 'Please enter Supplier Name.', severity: 'error' });
      return;
    }
    if (items.length === 0) {
      setToast({ open: true, message: 'Please add at least one product to Purchase Entry.', severity: 'error' });
      return;
    }

    setSaving(true);
    try {
      await InventoryApi.createPurchase({
        purchaseNo: purchaseNo.trim(),
        date,
        supplierName: supplierName.trim(),
        invoiceNo: invoiceNo.trim(),
        destination,
        items,
        totalAmount: totalPurchaseAmount,
        notes: notes.trim(),
        year: selectedYear,
      });

      setToast({
        open: true,
        message: `Purchase Entry saved! Stock added to ${destination}.`,
        severity: 'success',
      });
      setPurchaseNo('');
      setSupplierName('');
      setInvoiceNo('');
      setNotes('');
      setItems([]);
      await loadData(selectedYear);
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to save Purchase Entry.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePurchase = async (entry: PurchaseEntryRecord) => {
    if (!entry._id) return;
    if (!window.confirm(`Delete Purchase Entry ${entry.purchaseNo}? This will reverse added stock.`)) return;
    try {
      await InventoryApi.deletePurchase(entry._id);
      setToast({ open: true, message: 'Purchase Entry deleted and stock reversed.', severity: 'success' });
      await loadData(selectedYear);
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to delete purchase entry.', severity: 'error' });
    }
  };

  const filteredPurchases = useMemo(() => {
    if (!searchTerm.trim()) return purchases;
    const term = searchTerm.toLowerCase().trim();
    return purchases.filter(
      (p) =>
        p.purchaseNo.toLowerCase().includes(term) ||
        p.supplierName.toLowerCase().includes(term) ||
        (p.invoiceNo || '').toLowerCase().includes(term) ||
        p.items.some((i) => i.productName.toLowerCase().includes(term))
    );
  }, [purchases, searchTerm]);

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
          currentSubPage="purchase entry"
          onSubPageChange={onSubPageChange}
          year={selectedYear}
          extraRightContent={
            <Chip
              size="small"
              icon={<AddShoppingCartRoundedIcon sx={{ fontSize: 14, color: '#2F6B3B' }} />}
              label={`${purchases.length} Purchases`}
              sx={{ bgcolor: '#EBF4E7', color: '#1F4E29', fontWeight: 800, fontSize: '11px', border: '1px solid #A3CFA0' }}
            />
          }
        />

        <Box sx={{ p: { xs: 1.2, sm: 1.8 }, bgcolor: '#EBF4E7', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* Purchase Entry Form */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">New Purchase Entry (Inward Stock)</legend>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(5, 1fr)' },
                gap: 1.2,
                mb: 1.5,
              }}
            >
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E', mb: 0.3 }}>
                  Purchase No (Auto if blank)
                </Typography>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="e.g. PUR-1001"
                  value={purchaseNo}
                  onChange={(e) => setPurchaseNo(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E', mb: 0.3 }}>
                  Date <span style={{ color: '#DC2626' }}>*</span>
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
                  Supplier Name <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Enter supplier / factory name"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E', mb: 0.3 }}>
                  Supplier Invoice No
                </Typography>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Invoice #"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E', mb: 0.3 }}>
                  Receive Into Location
                </Typography>
                <select
                  className="erp-input"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value as 'Godown' | 'Shop')}
                  style={{ width: '100%', fontWeight: 700 }}
                >
                  <option value="Godown">Godown Stock</option>
                  <option value="Shop">Shop Stock</option>
                </select>
              </Box>
            </Box>

            {/* Product Item Picker Bar */}
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 1,
                alignItems: 'flex-end',
                p: 1.2,
                bgcolor: '#F3F8F1',
                border: '1px solid #C7DEC0',
                borderRadius: '8px',
                mb: 1.5,
              }}
            >
              <Box sx={{ flex: 2, minWidth: '220px' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1F4E29', mb: 0.3 }}>
                  Select Product
                </Typography>
                <Autocomplete
                  size="small"
                  options={products}
                  value={selectedProduct}
                  getOptionLabel={(opt) => `${opt.slNo ? `#${opt.slNo} ` : ''}${opt.name} (${opt.unit || 'Box'})`}
                  onChange={(_, val) => {
                    setSelectedProduct(val);
                    if (val) setItemRate(String(val.rate || 0));
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Search cracker product..."
                      sx={{ bgcolor: '#FFFFFF', '& .MuiOutlinedInput-root': { height: '33px', fontSize: '12px' } }}
                    />
                  )}
                />
              </Box>

              <Box sx={{ width: '110px' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1F4E29', mb: 0.3 }}>
                  Qty
                </Typography>
                <input
                  type="number"
                  className="erp-input"
                  min={1}
                  value={itemQty}
                  onChange={(e) => setItemQty(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>

              <Box sx={{ width: '120px' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1F4E29', mb: 0.3 }}>
                  Purchase Rate (₹)
                </Typography>
                <input
                  type="number"
                  className="erp-input"
                  min={0}
                  value={itemRate}
                  onChange={(e) => setItemRate(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>

              <Button
                variant="contained"
                size="small"
                startIcon={<AddRoundedIcon />}
                onClick={handleAddItem}
                sx={{
                  height: '33px',
                  bgcolor: '#2F6B3B',
                  '&:hover': { bgcolor: '#1F4E29' },
                  px: 2,
                }}
              >
                Add Item
              </Button>
            </Box>

            {/* Staged Purchase Items Table */}
            {items.length > 0 && (
              <TableContainer sx={{ border: '1px solid #C7DEC0', borderRadius: '8px', mb: 1.5 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>#</TableCell>
                      <TableCell>Product Name</TableCell>
                      <TableCell align="center">Unit</TableCell>
                      <TableCell align="right">Qty</TableCell>
                      <TableCell align="right">Rate (₹)</TableCell>
                      <TableCell align="right">Amount (₹)</TableCell>
                      <TableCell align="center">Remove</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {items.map((it, idx) => (
                      <TableRow key={idx}>
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{it.productName}</TableCell>
                        <TableCell align="center">{it.unit}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>{it.quantity}</TableCell>
                        <TableCell align="right">₹{it.rate.toFixed(2)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#1F4E29' }}>₹{it.amount.toFixed(2)}</TableCell>
                        <TableCell align="center">
                          <IconButton size="small" color="error" onClick={() => handleRemoveItem(idx)}>
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {/* Notes + Save Bar */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.2, alignItems: 'center', justifyContent: 'space-between' }}>
              <Box sx={{ flex: 1, minWidth: '240px' }}>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Optional remarks / lorry / transport details..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  style={{ width: '100%' }}
                />
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#1F4E29' }}>
                  Total: ₹{totalPurchaseAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </Typography>
                <Button
                  variant="contained"
                  disabled={saving}
                  startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <SaveRoundedIcon />}
                  onClick={handleSavePurchase}
                  sx={{ bgcolor: '#2F6B3B', '&:hover': { bgcolor: '#1F4E29' }, px: 2.5 }}
                >
                  {saving ? 'Saving...' : 'Save Purchase Entry'}
                </Button>
              </Box>
            </Box>
          </fieldset>

          {/* Purchase Entries History Register */}
          <fieldset className="erp-fieldset">
            <legend className="erp-legend">Purchase Entry History</legend>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.2, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="erp-input"
                placeholder="Search purchase #, supplier, invoice, product..."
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
                    <TableCell>Purchase #</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Supplier Name</TableCell>
                    <TableCell>Invoice #</TableCell>
                    <TableCell align="center">Destination</TableCell>
                    <TableCell align="center">Items</TableCell>
                    <TableCell align="right">Total (₹)</TableCell>
                    <TableCell align="center">Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 3 }}>
                        <CircularProgress size={22} sx={{ color: '#2F6B3B' }} />
                      </TableCell>
                    </TableRow>
                  ) : filteredPurchases.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 3, color: '#57534E' }}>
                        No purchase entries recorded for {selectedYear}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPurchases.map((entry) => (
                      <TableRow key={entry._id || entry.purchaseNo} hover>
                        <TableCell sx={{ fontWeight: 800, color: '#2F6B3B' }}>{entry.purchaseNo}</TableCell>
                        <TableCell>{entry.date}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{entry.supplierName}</TableCell>
                        <TableCell>{entry.invoiceNo || '-'}</TableCell>
                        <TableCell align="center">
                          <Chip
                            size="small"
                            label={entry.destination}
                            sx={{
                              height: '20px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                              bgcolor: entry.destination === 'Godown' ? '#FEF3C7' : '#E3F0DF',
                              color: entry.destination === 'Godown' ? '#92400E' : '#1F4E29',
                            }}
                          />
                        </TableCell>
                        <TableCell align="center">{entry.items.length}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#1F4E29' }}>
                          ₹{Number(entry.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="center">
                          <IconButton size="small" color="error" onClick={() => handleDeletePurchase(entry)}>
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

export default PurchaseEntryPage;
