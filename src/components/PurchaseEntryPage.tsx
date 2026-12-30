import { useState, useEffect, useMemo, useRef, type FC } from 'react';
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
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tooltip,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import html2pdf from 'html2pdf.js';
import {
  ProductsApi,
  InventoryApi,
  type PurchaseEntryRecord,
  type PurchaseEntryItemPayload,
} from '../services/api';
import { getStoredSettings } from './SettingsPage';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';

const getTodayIso = () => new Date().toISOString().split('T')[0];

export const PurchaseEntryPage: FC = () => {
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);
  const [products, setProducts] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<PurchaseEntryRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Form states
  const formRef = useRef<HTMLFieldSetElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const supplierInputRef = useRef<HTMLInputElement | null>(null);
  const invoiceInputRef = useRef<HTMLInputElement | null>(null);
  const destinationSelectRef = useRef<HTMLSelectElement | null>(null);
  const productNameInputRef = useRef<HTMLInputElement | null>(null);
  const itemCaseInputRef = useRef<HTMLInputElement | null>(null);
  const itemRateInputRef = useRef<HTMLInputElement | null>(null);
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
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

  // Details view dialog state
  const [detailsEntry, setDetailsEntry] = useState<PurchaseEntryRecord | null>(null);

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

  const qtyUnitLabel = destination === 'Shop' ? 'Pcs' : 'Case';

  const handleAddItem = () => {
    const cleanName = productNameInput.trim();
    if (!cleanName) {
      setToast({ open: true, message: 'Please enter a product name.', severity: 'error' });
      return;
    }
    const qtyCount = parseFloat(itemCase) || 0;
    const rate = parseFloat(itemRate) || 0;
    if (qtyCount <= 0) {
      setToast({ open: true, message: `${qtyUnitLabel} count must be greater than 0.`, severity: 'error' });
      return;
    }

    const matchedProduct = products.find(
      (p) => String(p.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );

    const finalName = matchedProduct ? matchedProduct.name : cleanName;
    const finalNameLower = finalName.trim().toLowerCase();

    setItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.productName.trim().toLowerCase() === finalNameLower);
      if (existingIdx !== -1) {
        return prev.map((it, idx) => {
          if (idx !== existingIdx) return it;
          const mergedQty = (Number(it.quantity) || 0) + qtyCount;
          const effectiveRate = rate > 0 ? rate : (Number(it.rate) || 0);
          return {
            ...it,
            unit: qtyUnitLabel,
            quantity: mergedQty,
            rate: effectiveRate,
            amount: Math.round(mergedQty * effectiveRate * 100) / 100,
          };
        });
      }
      return [
        ...prev,
        {
          productId: matchedProduct ? String(matchedProduct._id || matchedProduct.id || '') : '',
          productName: finalName,
          sku: matchedProduct ? matchedProduct.sku || String(matchedProduct.slNo || '') : '',
          category: matchedProduct?.category || 'General',
          unit: qtyUnitLabel,
          quantity: qtyCount,
          pcs: Number(matchedProduct?.pcs) || 0,
          rate,
          amount: Math.round(qtyCount * rate * 100) / 100,
        },
      ];
    });
    setProductNameInput('');
    setItemCase('1');
    setItemRate('0');
    setTimeout(() => {
      productNameInputRef.current?.focus();
    }, 30);
  };

  const handleRemoveItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateStagedItem = (idx: number, field: 'quantity' | 'rate', rawVal: string) => {
    const num = parseFloat(rawVal);
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const nextQty = field === 'quantity' ? Math.max(0, isNaN(num) ? 0 : num) : Number(it.quantity) || 0;
        const nextRate = field === 'rate' ? Math.max(0, isNaN(num) ? 0 : num) : Number(it.rate) || 0;
        return {
          ...it,
          quantity: nextQty,
          rate: nextRate,
          amount: Math.round(nextQty * nextRate * 100) / 100,
        };
      })
    );
  };

  const resetPurchaseForm = () => {
    setEditingPurchaseId(null);
    setPurchaseNo('');
    setDate(getTodayIso());
    setSupplierName('');
    setInvoiceNo('');
    setDestination('Godown');
    setNotes('');
    setItems([]);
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
    const validItems = items.filter((i) => Number(i.quantity) > 0);
    if (validItems.length === 0) {
      setToast({ open: true, message: `Please add at least one product with ${qtyUnitLabel} > 0.`, severity: 'error' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        purchaseNo: purchaseNo.trim(),
        date,
        supplierName: supplierName.trim(),
        invoiceNo: invoiceNo.trim(),
        destination,
        items: validItems,
        totalAmount: validItems.reduce((sum, i) => sum + (Number(i.amount) || 0), 0),
        notes: notes.trim(),
        year: selectedYear,
      };

      if (editingPurchaseId) {
        await InventoryApi.updatePurchase(editingPurchaseId, payload);
        setToast({
          open: true,
          message: `Purchase Entry ${purchaseNo || ''} updated and stock adjusted!`,
          severity: 'success',
        });
      } else {
        await InventoryApi.createPurchase(payload);
        setToast({
          open: true,
          message: `Purchase Entry saved! Stock added to ${destination} (${qtyUnitLabel}) & Stock Maintenance.`,
          severity: 'success',
        });
      }

      resetPurchaseForm();
      await loadData(selectedYear);
      window.dispatchEvent(new Event('thulasi_bill_saved'));
      window.dispatchEvent(new Event('thulasi_products_updated'));
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to save Purchase Entry.', severity: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleEditPurchase = (entry: PurchaseEntryRecord) => {
    if (!entry._id) return;
    setEditingPurchaseId(entry._id);
    setPurchaseNo(entry.purchaseNo || '');
    setDate(entry.date || getTodayIso());
    setSupplierName(entry.supplierName || '');
    setInvoiceNo(entry.invoiceNo || '');
    setDestination(entry.destination === 'Shop' ? 'Shop' : 'Godown');
    setNotes(entry.notes || '');
    const editUnit = entry.destination === 'Shop' ? 'Pcs' : 'Case';
    setItems(
      (entry.items || []).map((it) => ({
        ...it,
        unit: it.unit || editUnit,
        quantity: Number(it.quantity) || 0,
        rate: Number(it.rate) || 0,
        amount: Number(it.amount) || Math.round((Number(it.quantity) || 0) * (Number(it.rate) || 0) * 100) / 100,
      }))
    );
    setDetailsEntry(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDeletePurchase = async (entry: PurchaseEntryRecord) => {
    if (!entry._id) return;
    if (!window.confirm(`Delete Purchase Entry ${entry.purchaseNo}? This will reverse added stock.`)) return;
    try {
      await InventoryApi.deletePurchase(entry._id);
      if (editingPurchaseId === entry._id) {
        resetPurchaseForm();
      }
      setToast({ open: true, message: 'Purchase Entry deleted and stock reversed.', severity: 'success' });
      await loadData(selectedYear);
      window.dispatchEvent(new Event('thulasi_bill_saved'));
      window.dispatchEvent(new Event('thulasi_products_updated'));
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to delete purchase entry.', severity: 'error' });
    }
  };

  const handleDownloadPurchase = async (entry: PurchaseEntryRecord) => {
    try {
      const settings = getStoredSettings();
      const esc = (s: any) =>
        String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      const entryUnit = entry.destination === 'Shop' ? 'Pcs' : 'Case';
      const totalQty = (entry.items || []).reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
      const itemRows = (entry.items || [])
        .map(
          (it, idx) => `
            <tr>
              <td style="text-align:center;padding:5px;border:1px solid #CBD5E1;">${idx + 1}</td>
              <td style="padding:5px;border:1px solid #CBD5E1;font-weight:600;">${esc(it.productName)}</td>
              <td style="text-align:center;padding:5px;border:1px solid #CBD5E1;">${esc(it.unit || entryUnit)}</td>
              <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;font-weight:700;">${Number(it.quantity || 0)}</td>
              <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;">₹${Number(it.rate || 0).toFixed(2)}</td>
              <td style="text-align:right;padding:5px;border:1px solid #CBD5E1;font-weight:700;">₹${Number(it.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
            </tr>
          `
        )
        .join('');

      const container = document.createElement('div');
      container.style.width = '680px';
      container.style.maxWidth = '680px';
      container.style.boxSizing = 'border-box';
      container.style.padding = '12px';
      container.style.backgroundColor = '#FFFFFF';
      container.style.fontFamily = 'Arial, sans-serif';
      container.style.fontSize = '11px';
      container.style.color = '#0F172A';
      container.innerHTML = `
        <div style="border-bottom:2px solid #1E3A8A;padding-bottom:8px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:flex-end;">
          <div>
            <h2 style="margin:0;color:#1E3A8A;font-size:16px;">${esc(settings.companyName || 'THULASI CRACKERS')}</h2>
            <div style="font-size:11px;color:#475569;margin-top:2px;">PURCHASE ENTRY (INWARD STOCK)</div>
          </div>
          <div style="text-align:right;font-size:11px;color:#334155;">
            <div><strong>Purchase #:</strong> ${esc(entry.purchaseNo)}</div>
            <div><strong>Date:</strong> ${esc(entry.date)}</div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:4px;padding:8px 10px;margin-bottom:12px;">
          <div>
            <div><strong>Supplier:</strong> ${esc(entry.supplierName)}</div>
            <div><strong>Invoice #:</strong> ${esc(entry.invoiceNo || '-')}</div>
          </div>
          <div style="text-align:right;">
            <div><strong>Destination:</strong> ${esc(entry.destination || 'Godown')}</div>
            <div><strong>Total ${entryUnit}:</strong> ${totalQty}</div>
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead>
            <tr style="background:#1E3A8A;color:#FFFFFF;">
              <th style="padding:6px;border:1px solid #1E3A8A;width:34px;">#</th>
              <th style="padding:6px;border:1px solid #1E3A8A;text-align:left;">Product Name</th>
              <th style="padding:6px;border:1px solid #1E3A8A;">Unit</th>
              <th style="padding:6px;border:1px solid #1E3A8A;text-align:right;">${entryUnit}</th>
              <th style="padding:6px;border:1px solid #1E3A8A;text-align:right;">Rate (₹)</th>
              <th style="padding:6px;border:1px solid #1E3A8A;text-align:right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${itemRows || '<tr><td colspan="6" style="text-align:center;padding:12px;border:1px solid #CBD5E1;">No items</td></tr>'}
            <tr style="background:#F1F5F9;font-weight:800;">
              <td colspan="3" style="text-align:right;padding:6px;border:1px solid #CBD5E1;">Total:</td>
              <td style="text-align:right;padding:6px;border:1px solid #CBD5E1;">${totalQty}</td>
              <td style="padding:6px;border:1px solid #CBD5E1;"></td>
              <td style="text-align:right;padding:6px;border:1px solid #CBD5E1;">₹${Number(entry.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
            </tr>
          </tbody>
        </table>
        ${entry.notes ? `<div style="margin-top:10px;font-size:11px;color:#475569;"><strong>Notes:</strong> ${esc(entry.notes)}</div>` : ''}
      `;

      const safeSupplier = (entry.supplierName || 'Supplier').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safePurch = (entry.purchaseNo || 'PUR').replace(/[^a-zA-Z0-9_-]/g, '_');

      await html2pdf()
        .set({
          margin: [10, 10, 10, 10],
          filename: `Purchase_${safePurch}_${safeSupplier}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, width: 680, windowWidth: 680, backgroundColor: '#FFFFFF' },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        })
        .from(container)
        .save();

      setToast({ open: true, message: `Downloaded ${entry.purchaseNo} PDF.`, severity: 'success' });
    } catch (err: any) {
      setToast({ open: true, message: err?.message || 'Failed to download Purchase PDF.', severity: 'error' });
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
          <fieldset ref={formRef} className="erp-fieldset">
            <legend className="erp-legend">
              {editingPurchaseId ? `Edit Purchase Entry (${purchaseNo || 'Selected'})` : 'New Purchase Entry (Inward Stock)'}
            </legend>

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
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      dateInputRef.current?.focus();
                    }
                  }}
                  style={{ width: '100%' }}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Date <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <input
                  ref={dateInputRef}
                  type="date"
                  className="erp-input"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      supplierInputRef.current?.focus();
                      supplierInputRef.current?.select();
                    }
                  }}
                  style={{ width: '100%' }}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Supplier Name <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <input
                  ref={supplierInputRef}
                  type="text"
                  className="erp-input"
                  placeholder="Enter supplier / factory name"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      invoiceInputRef.current?.focus();
                      invoiceInputRef.current?.select();
                    }
                  }}
                  style={{ width: '100%' }}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Supplier Invoice No
                </Typography>
                <input
                  ref={invoiceInputRef}
                  type="text"
                  className="erp-input"
                  placeholder="Invoice #"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      destinationSelectRef.current?.focus();
                    }
                  }}
                  style={{ width: '100%' }}
                />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Receive Into Location
                </Typography>
                <select
                  ref={destinationSelectRef}
                  className="erp-input"
                  value={destination}
                  onChange={(e) => {
                    const nextDest = e.target.value as 'Godown' | 'Shop';
                    const nextUnit = nextDest === 'Shop' ? 'Pcs' : 'Case';
                    setDestination(nextDest);
                    setItems((prev) => prev.map((it) => ({ ...it, unit: nextUnit })));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      productNameInputRef.current?.focus();
                    }
                  }}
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
                  ref={productNameInputRef}
                  type="text"
                  className="erp-input"
                  placeholder="Enter product name to purchase..."
                  value={productNameInput}
                  onChange={(e) => setProductNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      itemCaseInputRef.current?.focus();
                      itemCaseInputRef.current?.select();
                    }
                  }}
                  style={{ width: '100%', height: '30px' }}
                />
              </Box>

              <Box sx={{ width: '110px' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF', mb: 0.3 }}>
                  {qtyUnitLabel}
                </Typography>
                <input
                  ref={itemCaseInputRef}
                  type="number"
                  className="erp-input"
                  min={1}
                  value={itemCase}
                  onChange={(e) => setItemCase(e.target.value)}
                  onWheel={(e) => (e.target as HTMLElement).blur()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      itemRateInputRef.current?.focus();
                      itemRateInputRef.current?.select();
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
                  ref={itemRateInputRef}
                  type="number"
                  className="erp-input"
                  min={0}
                  value={itemRate}
                  onChange={(e) => setItemRate(e.target.value)}
                  onWheel={(e) => (e.target as HTMLElement).blur()}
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
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{qtyUnitLabel}</TableCell>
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
                        <TableCell align="center">{item.unit || qtyUnitLabel}</TableCell>
                        <TableCell align="right">
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) => handleUpdateStagedItem(idx, 'quantity', e.target.value)}
                            className="erp-input"
                            style={{ width: '72px', textAlign: 'right', fontWeight: 700, padding: '2px 6px' }}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.rate}
                            onChange={(e) => handleUpdateStagedItem(idx, 'rate', e.target.value)}
                            className="erp-input"
                            style={{ width: '88px', textAlign: 'right', padding: '2px 6px' }}
                          />
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>₹{Number(item.amount || 0).toFixed(2)}</TableCell>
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
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                  Total: ₹{totalPurchaseAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </Typography>
                {editingPurchaseId && (
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<ClearRoundedIcon sx={{ fontSize: 14 }} />}
                    onClick={resetPurchaseForm}
                    sx={{
                      borderColor: '#94A3B8',
                      color: '#334155',
                      textTransform: 'none',
                      fontWeight: 700,
                      fontSize: '12px',
                    }}
                  >
                    Cancel Edit
                  </Button>
                )}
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
                  {saving ? 'Saving...' : editingPurchaseId ? 'Update Purchase Entry' : 'Save Purchase Entry'}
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
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Total Qty</TableCell>
                    <TableCell align="right" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Total (₹)</TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 3 }}>
                        <CircularProgress size={22} sx={{ color: '#1E40AF' }} />
                      </TableCell>
                    </TableRow>
                  ) : filteredPurchases.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 3, color: '#64748B' }}>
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
                        <TableCell align="center" sx={{ fontWeight: 700 }}>
                          {totalCases} {entry.destination === 'Shop' ? 'Pcs' : 'Case'}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: '#0F172A' }}>
                          ₹{Number(entry.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                          <Tooltip title="View Purchased Products Details" arrow>
                            <IconButton size="small" color="primary" onClick={() => setDetailsEntry(entry)}>
                              <VisibilityOutlinedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Download Purchase PDF" arrow>
                            <IconButton size="small" sx={{ color: '#15803D' }} onClick={() => handleDownloadPurchase(entry)}>
                              <FileDownloadRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Edit Purchase Entry" arrow>
                            <IconButton size="small" sx={{ color: '#0369A1' }} onClick={() => handleEditPurchase(entry)}>
                              <EditRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete Purchase Entry" arrow>
                            <IconButton size="small" color="error" onClick={() => handleDeletePurchase(entry)}>
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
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

      {/* Purchase Entry Details Modal */}
      <Dialog
        open={Boolean(detailsEntry)}
        onClose={() => setDetailsEntry(null)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '4px',
              border: '1px solid #9BB3CC',
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            py: 1,
            px: 1.5,
            fontSize: '13.5px',
            fontWeight: 800,
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            color: '#0F172A',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>Purchase Entry Details — {detailsEntry?.purchaseNo}</span>
          {detailsEntry?.destination && (
            <Chip
              size="small"
              label={detailsEntry.destination}
              sx={{
                height: '20px',
                fontSize: '11px',
                fontWeight: 700,
                bgcolor: detailsEntry.destination === 'Godown' ? '#FEF3C7' : '#DCFCE7',
                color: detailsEntry.destination === 'Godown' ? '#92400E' : '#166534',
              }}
            />
          )}
        </DialogTitle>
        <DialogContent sx={{ p: 2, bgcolor: '#F8FAFC' }}>
          {detailsEntry && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' },
                  gap: 1.2,
                  p: 1.2,
                  bgcolor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '4px',
                }}
              >
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Purchase #</Typography>
                  <Typography sx={{ fontSize: '12.5px', color: '#1E40AF', fontWeight: 800 }}>{detailsEntry.purchaseNo}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Date</Typography>
                  <Typography sx={{ fontSize: '12.5px', color: '#0F172A', fontWeight: 700 }}>{detailsEntry.date}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Supplier Name</Typography>
                  <Typography sx={{ fontSize: '12.5px', color: '#0F172A', fontWeight: 700 }}>{detailsEntry.supplierName}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '10.5px', color: '#64748B', fontWeight: 700 }}>Invoice #</Typography>
                  <Typography sx={{ fontSize: '12.5px', color: '#0F172A', fontWeight: 700 }}>{detailsEntry.invoiceNo || '-'}</Typography>
                </Box>
              </Box>

              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #B0C4DE', borderRadius: '3px' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                      <TableCell sx={{ fontWeight: 700 }}>#</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>Product Name</TableCell>
                      <TableCell align="center" sx={{ fontWeight: 700 }}>Unit</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {detailsEntry.destination === 'Shop' ? 'Pcs' : 'Case'}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Rate (₹)</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Amount (₹)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(detailsEntry.items || []).map((it, idx) => (
                      <TableRow key={`${it.productName}-${idx}`} hover>
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{it.productName}</TableCell>
                        <TableCell align="center">{it.unit || (detailsEntry.destination === 'Shop' ? 'Pcs' : 'Case')}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>{it.quantity}</TableCell>
                        <TableCell align="right">₹{Number(it.rate || 0).toFixed(2)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>
                          ₹{Number(it.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                      <TableCell colSpan={3} align="right" sx={{ fontWeight: 800 }}>Total:</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>
                        {(detailsEntry.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0)}
                      </TableCell>
                      <TableCell />
                      <TableCell align="right" sx={{ fontWeight: 800, color: '#0F172A' }}>
                        ₹{Number(detailsEntry.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableContainer>

              {detailsEntry.notes && (
                <Typography sx={{ fontSize: '12px', color: '#475569' }}>
                  <b>Notes:</b> {detailsEntry.notes}
                </Typography>
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2, py: 1, bgcolor: '#EDF2F7', borderTop: '1px solid #CBD5E1' }}>
          {detailsEntry && (
            <>
              <Button
                size="small"
                variant="outlined"
                startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 14 }} />}
                onClick={() => handleDownloadPurchase(detailsEntry)}
                sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#15803D', color: '#15803D' }}
              >
                Download PDF
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<EditRoundedIcon sx={{ fontSize: 14 }} />}
                onClick={() => handleEditPurchase(detailsEntry)}
                sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#0369A1', color: '#0369A1' }}
              >
                Edit Entry
              </Button>
            </>
          )}
          <Button
            size="small"
            variant="contained"
            onClick={() => setDetailsEntry(null)}
            sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#1E40AF' }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={toast.open} autoHideDuration={3500} onClose={() => setToast((p) => ({ ...p, open: false }))}>
        <Alert severity={toast.severity} onClose={() => setToast((p) => ({ ...p, open: false }))}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default PurchaseEntryPage;
