import { useState, useEffect, useMemo, type FC } from 'react';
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
  Chip,
  Snackbar,
  Alert,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import {
  ProductsApi,
  InventoryApi,
  type PurchaseEntryRecord,
  type PurchaseEntryItemPayload,
} from '../services/api';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';

const getTodayIso = () => new Date().toISOString().split('T')[0];

export const PurchaseEntryPage: FC = () => {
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
  const [productNameInput, setProductNameInput] = useState<string>('');
  const [itemCase, setItemCase] = useState<string>('1');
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
    const cleanName = productNameInput.trim();
    if (!cleanName) {
      setToast({ open: true, message: 'Please enter a product name.', severity: 'error' });
      return;
    }
    const cases = parseFloat(itemCase) || 0;
    const rate = parseFloat(itemRate) || 0;
    if (cases <= 0) {
      setToast({ open: true, message: 'Case count must be greater than 0.', severity: 'error' });
      return;
    }

    const matchedProduct = products.find(
      (p) => String(p.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );

    const newItem: PurchaseEntryItemPayload = {
      productId: matchedProduct ? String(matchedProduct._id || matchedProduct.id || '') : '',
      productName: matchedProduct ? matchedProduct.name : cleanName,
      sku: matchedProduct ? matchedProduct.sku || String(matchedProduct.slNo || '') : '',
      category: matchedProduct?.category || 'General',
      unit: 'Case',
      quantity: cases,
      pcs: Number(matchedProduct?.pcs) || 0,
      rate,
      amount: Math.round(cases * rate * 100) / 100,
    };

    setItems((prev) => [...prev, newItem]);
    setProductNameInput('');
    setItemCase('1');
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
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #9BB3CC',
          borderRadius: '4px',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)',
          overflow: 'hidden',
        }}
      >
        {/* Window Title Header */}
        <Box
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            px: 1.5,
            py: 0.8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AddShoppingCartRoundedIcon sx={{ fontSize: 18, color: '#1E40AF' }} />
            <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
              Purchase Entry (Inward Stock) — {selectedYear}
            </Typography>
          </Box>
          <Chip
            size="small"
            icon={<AddShoppingCartRoundedIcon sx={{ fontSize: 14, color: '#1E40AF' }} />}
            label={`${purchases.length} Purchases`}
            sx={{ bgcolor: '#EFF6FF', color: '#1E40AF', fontWeight: 700, fontSize: '11px', border: '1px solid #BFDBFE' }}
          />
        </Box>

        <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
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
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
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
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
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
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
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
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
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
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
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

            {/* Add Product Item Bar */}
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 1,
                alignItems: 'flex-end',
                p: 1.2,
                bgcolor: '#FFFFFF',
                border: '1px solid #B0C4DE',
                borderRadius: '4px',
                mb: 1.5,
              }}
            >
              <Box sx={{ flex: 2, minWidth: '220px' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF', mb: 0.3 }}>
                  Add Product
                </Typography>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Enter product name to purchase..."
                  value={productNameInput}
                  onChange={(e) => setProductNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  style={{ width: '100%', height: '30px' }}
                />
              </Box>

              <Box sx={{ width: '110px' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF', mb: 0.3 }}>
                  Case
                </Typography>
                <input
                  type="number"
                  className="erp-input"
                  min={1}
                  value={itemCase}
                  onChange={(e) => setItemCase(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  style={{ width: '100%' }}
                />
              </Box>

              <Box sx={{ width: '120px' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF', mb: 0.3 }}>
                  Purchase Rate (₹)
                </Typography>
                <input
                  type="number"
                  className="erp-input"
                  min={0}
                  value={itemRate}
                  onChange={(e) => setItemRate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  style={{ width: '100%' }}
                />
              </Box>

              <Button
                variant="contained"
                size="small"
                startIcon={<AddRoundedIcon />}
                onClick={handleAddItem}
                sx={{
                  height: '30px',
                  bgcolor: '#1E40AF',
                  textTransform: 'none',
                  fontWeight: 700,
                  fontSize: '12px',
                  '&:hover': { bgcolor: '#1E3A8A' },
                  px: 2,
                }}
              >
                Add Item
              </Button>
            </Box>

            {/* Staged Purchase Items Table */}
            {items.length > 0 && (
              <TableContainer sx={{ border: '1px solid #B0C4DE', borderRadius: '3px', bgcolor: '#FFFFFF', mb: 1.5 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                      <TableCell sx={{ fontWeight: 700 }}>#</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Product Name</TableCell>
                      <TableCell align="center" sx={{ fontWeight: 700 }}>Unit</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Case</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Rate (₹)</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Amount (₹)</TableCell>
                      <TableCell align="center" sx={{ fontWeight: 700 }}>Remove</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {items.map((item, idx) => (
                      <TableRow key={`${item.productName}-${idx}`} hover>
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{item.productName}</TableCell>
                        <TableCell align="center">{item.unit || 'Case'}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>{item.quantity}</TableCell>
                        <TableCell align="right">₹{item.rate.toFixed(2)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>₹{item.amount.toFixed(2)}</TableCell>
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

            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <input
                type="text"
                className="erp-input"
                placeholder="Optional notes / lorry details..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                style={{ flex: 1, minWidth: '220px' }}
              />
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                  Total: ₹{totalPurchaseAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </Typography>
                <Button
                  variant="contained"
                  startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <SaveRoundedIcon />}
                  disabled={saving}
                  onClick={handleSavePurchase}
                  sx={{
                    bgcolor: '#741748',
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '12px',
                    '&:hover': { bgcolor: '#580e34' },
                  }}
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
                sx={{ bgcolor: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E40AF', textTransform: 'none', fontWeight: 700 }}
              >
                Refresh
              </Button>
            </Box>

            <TableContainer sx={{ border: '1px solid #B0C4DE', borderRadius: '3px', bgcolor: '#FFFFFF', maxHeight: '420px' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Purchase #</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Date</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Supplier Name</TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Invoice #</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Destination</TableCell>
                    <TableCell align="left" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Purchased Products (Case)</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Total Case</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Total (₹)</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={9} align="center" sx={{ py: 3 }}>
                        <CircularProgress size={22} sx={{ color: '#1E40AF' }} />
                      </TableCell>
                    </TableRow>
                  ) : filteredPurchases.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} align="center" sx={{ py: 3, color: '#64748B' }}>
                        No purchase entries recorded for {selectedYear}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPurchases.map((entry) => {
                      const totalCases = (entry.items || []).reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
                      return (
                      <TableRow key={entry._id || entry.purchaseNo} hover>
                        <TableCell sx={{ fontWeight: 800, color: '#1E40AF' }}>{entry.purchaseNo}</TableCell>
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
                              bgcolor: entry.destination === 'Godown' ? '#FEF3C7' : '#DCFCE7',
                              color: entry.destination === 'Godown' ? '#92400E' : '#166534',
                            }}
                          />
                        </TableCell>
                        <TableCell sx={{ fontSize: '11.5px', color: '#334155' }}>
                          {(entry.items || [])
                            .map((it) => `${it.productName} (${it.quantity} Case)`)
                            .join(', ') || '-'}
                        </TableCell>
                        <TableCell align="center" sx={{ fontWeight: 700 }}>{totalCases}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#0F172A' }}>
                          ₹{Number(entry.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="center">
                          <IconButton size="small" color="error" onClick={() => handleDeletePurchase(entry)}>
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                      );
                    })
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
