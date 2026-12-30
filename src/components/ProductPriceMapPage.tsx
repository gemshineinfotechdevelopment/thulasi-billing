import { useState, useEffect, useMemo, type FC, type ChangeEvent, type DragEvent } from 'react';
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
  Paper,
  IconButton,
  Tooltip,
  Snackbar,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Chip,
  Checkbox,
  CircularProgress,
} from '@mui/material';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import CloudUploadRoundedIcon from '@mui/icons-material/CloudUploadRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import * as XLSX from 'xlsx';

import { ProductSubPageHeader } from './ProductSubPageHeader';
import { type ProductSubPage } from '../types/productSubPages';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';
import { triggerYearRestrictionDialog } from './YearRestrictionDialog';
import { InventoryApi, ProductsApi, type PriceMapRecord, type PriceMapRateItem } from '../services/api';
import {
  fetchPriceMaps,
  syncPriceMaps,
  PRICEMAP_CHANGE_EVENT,
} from '../utils/priceMapStorage';
import { matchSpreadsheetHeaders, parseFirstNumber } from '../utils/excelHeaderMatcher';

interface ProductPriceMapPageProps {
  onSubPageChange: (newPage: ProductSubPage) => void;
  initialPriceMapName?: string;
  currentSubPage?: ProductSubPage;
  onSelectPriceMapForRate?: (priceMapName: string) => void;
}

interface DisplayRetailRow {
  productId?: string;
  code: number | string;
  productName: string;
  quantity: number;
  estimateRate: number;
  wholesaleRate: number;
}

export const ProductPriceMapPage: FC<ProductPriceMapPageProps> = ({
  onSubPageChange,
  initialPriceMapName,
  currentSubPage: propSubPage = 'product-price map',
}) => {
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);
  const [priceMaps, setPriceMaps] = useState<PriceMapRecord[]>([]);

  // Step 1 vs Step 2 view mode: Product Price Map defaults to products view
  const [viewMode, setViewMode] = useState<'shop-list' | 'products'>('products');

  const [selectedPriceMap, setSelectedPriceMap] = useState<string>(() => {
    const stored = localStorage.getItem('thulasi_selected_pricemap_name');
    if (stored && stored.trim().toLowerCase() === 'svm') {
      localStorage.removeItem('thulasi_selected_pricemap_name');
      return initialPriceMapName || '';
    }
    return stored || initialPriceMapName || '';
  });

  // Shop list selection index for Step 1
  const [selectedShopIndex, setSelectedShopIndex] = useState<number>(0);

  // Add shop dialog in Step 1
  const [openAddShopDialog, setOpenAddShopDialog] = useState(false);
  const [newShopName, setNewShopName] = useState('');

  // 1. User requirement: Add new product dialog state in Step 2
  const [openAddProductDialog, setOpenAddProductDialog] = useState(false);
  const [newProductCode, setNewProductCode] = useState<string>('');
  const [newProductName, setNewProductName] = useState<string>('');
  const [newProductQuantity, setNewProductQuantity] = useState<number>(1);
  const [newProductEstimateRate, setNewProductEstimateRate] = useState<string>('');
  const [newProductWholesaleRate, setNewProductWholesaleRate] = useState<string>('');

  // 2. User requirement: Custom Delete Confirmation Dialog (replacing window.confirm)
  const [deleteConfirmDialog, setDeleteConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const [retailProducts, setRetailProducts] = useState<any[]>([]);
  const [godownStockMap, setGodownStockMap] = useState<Record<string, number>>({});
  const [tableRows, setTableRows] = useState<DisplayRetailRow[]>([]);
  const [selectedRowIndex, setSelectedRowIndex] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);

  // Edit Product Modal State in Step 2
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<DisplayRetailRow | null>(null);
  const [editNameValue, setEditNameValue] = useState<string>('');
  const [editQtyValue, setEditQtyValue] = useState<string>('');
  const [editEstimateRateValue, setEditEstimateRateValue] = useState<string>('');
  const [editWholesaleRateValue, setEditWholesaleRateValue] = useState<string>('');

  // Bulk Upload Modal State
  const [bulkUploadOpen, setBulkUploadOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadFileName, setUploadFileName] = useState('');
  const [previewItems, setPreviewItems] = useState<
    Array<{
      slNo: number;
      name: string;
      category: string;
      unit: string;
      qty: number;
      estimateRate: number;
      wholesaleRate: number;
    }>
  >([]);
  const [updateExistingMatches, setUpdateExistingMatches] = useState(true);
  const [uploading, setUploading] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'info' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  // Load Price Maps, Inventory Godown Stock, and Product Catalog
  const loadAllData = async (year: number) => {
    setLoading(true);
    try {
      const [mapsData, websiteProds, invSummary] = await Promise.all([
        fetchPriceMaps(year),
        ProductsApi.getAll(undefined, year).catch(() => []),
        InventoryApi.getSummary('ALL').catch(() => []),
      ]);
      setPriceMaps(mapsData);

      const nextGodownMap: Record<string, number> = {};
      if (Array.isArray(invSummary)) {
        invSummary.forEach((row: any) => {
          const k = String(row.productName || '').trim().toLowerCase();
          if (k) nextGodownMap[k] = Math.max(0, Number(row.godownStock) || 0);
        });
      }
      setGodownStockMap(nextGodownMap);

      const prodMap = new Map<string, any>();
      (Array.isArray(websiteProds) ? websiteProds : []).forEach((p: any, idx: number) => {
        const name = String(p.name || '').trim();
        if (!name) return;
        prodMap.set(name.toLowerCase(), {
          _id: String(p._id || p.id || `prod-${idx + 1}`),
          id: String(p._id || p.id || `prod-${idx + 1}`),
          slNo: Number(p.slNo) || idx + 1,
          name,
          qty: typeof p.qty === 'number' && p.qty >= 0 ? p.qty : 0,
          rate: typeof p.rate === 'number' ? p.rate : parseFloat(p.rate) || 0,
        });
      });

      if (Array.isArray(invSummary)) {
        invSummary.forEach((inv: any, idx: number) => {
          const name = String(inv.productName || '').trim();
          const key = name.toLowerCase();
          if (key && !prodMap.has(key)) {
            prodMap.set(key, {
              _id: String(inv.productId || `inv-${idx + 1}`),
              id: String(inv.productId || `inv-${idx + 1}`),
              slNo: Number(inv.slNo) || prodMap.size + 1,
              name,
              qty: Math.max(0, Number(inv.shopStock) || 0),
              rate: Number(inv.rate) || 0,
            });
          }
        });
      }

      const normalizedProds = Array.from(prodMap.values()).sort((a, b) => Number(a.slNo) - Number(b.slNo));

      setRetailProducts(normalizedProds);

      const rawStored = localStorage.getItem('thulasi_selected_pricemap_name');
      const storedShop = rawStored && rawStored.trim().toLowerCase() === 'svm' ? '' : rawStored;
      if (rawStored && rawStored.trim().toLowerCase() === 'svm') {
        localStorage.removeItem('thulasi_selected_pricemap_name');
      }
      const activeShop =
        (storedShop && mapsData.some((m) => m.name.toLowerCase() === storedShop.toLowerCase()) ? storedShop : '') ||
        mapsData[0]?.name ||
        '';
      if (activeShop !== selectedPriceMap) {
        setSelectedPriceMap(activeShop);
      }
      buildRowsForPriceMap(activeShop, mapsData, normalizedProds, nextGodownMap);
    } catch (err) {
      console.error('Error loading data for ProductPriceMapPage:', err);
    } finally {
      setLoading(false);
    }
  };

  // Build rows combining catalog products, Godown stock (Cases), and selected Shop's rates
  const buildRowsForPriceMap = (
    mapName: string,
    maps: PriceMapRecord[],
    prods: any[],
    godownMapOverride?: Record<string, number>
  ) => {
    if (!mapName) {
      setTableRows([]);
      return;
    }

    const activeGodownMap = godownMapOverride || godownStockMap;
    const currentMap = maps.find((m) => m.name.toLowerCase() === mapName.toLowerCase());
    const existingRatesMap = new Map<string, PriceMapRateItem>();
    const existingRatesById = new Map<string, PriceMapRateItem>();
    const existingRatesByCode = new Map<string, PriceMapRateItem>();

    if (currentMap && currentMap.rates) {
      currentMap.rates.forEach((r) => {
        if (r.productId) existingRatesById.set(String(r.productId), r);
        if (r.productName) existingRatesMap.set(String(r.productName).trim().toLowerCase(), r);
        if (r.code !== undefined && r.code !== null) existingRatesByCode.set(String(r.code).trim(), r);
      });
    }

    // Convert website products to display rows
    const combinedRows: DisplayRetailRow[] = prods.map((prod) => {
      const pId = prod._id || prod.id;
      const pName = String(prod.name || '').trim();
      const pKey = pName.toLowerCase();
      const pCode = String(prod.slNo);

      const savedRateItem =
        (pId && existingRatesById.get(String(pId))) ||
        existingRatesMap.get(pKey) ||
        existingRatesByCode.get(pCode);

      const baseRate = Number(prod.rate) || 0;
      const estVal =
        savedRateItem?.estimateRate !== undefined && savedRateItem?.estimateRate !== null
          ? Number(savedRateItem.estimateRate)
          : savedRateItem?.rate !== undefined && savedRateItem?.rate !== null && Number(savedRateItem.rate) > 0
          ? Number(savedRateItem.rate)
          : baseRate;
      const whVal =
        savedRateItem?.wholesaleRate !== undefined && savedRateItem?.wholesaleRate !== null
          ? Number(savedRateItem.wholesaleRate)
          : savedRateItem?.rate !== undefined && savedRateItem?.rate !== null && Number(savedRateItem.rate) > 0
          ? Number(savedRateItem.rate)
          : baseRate;

      const hasGodownRecord = Object.prototype.hasOwnProperty.call(activeGodownMap, pKey);
      const mapQtyVal = hasGodownRecord
        ? Math.max(0, Number(activeGodownMap[pKey]) || 0)
        : savedRateItem?.quantity !== undefined && savedRateItem?.quantity !== null
        ? Math.max(0, Number(savedRateItem.quantity))
        : 0;

      return {
        productId: pId,
        code: prod.slNo,
        productName: pName,
        quantity: mapQtyVal,
        estimateRate: estVal,
        wholesaleRate: whVal,
      };
    });

    // Strictly sort by serial number ascending (1, 2, 3...)
    combinedRows.sort((a, b) => Number(a.code) - Number(b.code));

    setTableRows(combinedRows);
    setSelectedRowIndex(0);
  };

  useEffect(() => {
    loadAllData(selectedYear);

    const handleYearChange = (e: any) => {
      if (e.detail?.year) {
        setSelectedYear(e.detail.year);
        loadAllData(e.detail.year);
      }
    };

    const handlePriceMapUpdate = (e: any) => {
      if (e.detail?.maps) {
        setPriceMaps(e.detail.maps);
      }
    };

    const handleBillSaved = () => {
      loadAllData(selectedYear);
    };

    window.addEventListener(YEAR_CHANGE_EVENT, handleYearChange);
    window.addEventListener(PRICEMAP_CHANGE_EVENT, handlePriceMapUpdate);
    window.addEventListener('thulasi_bill_saved', handleBillSaved);
    window.addEventListener('thulasi_products_updated', handleBillSaved);

    return () => {
      window.removeEventListener(YEAR_CHANGE_EVENT, handleYearChange);
      window.removeEventListener(PRICEMAP_CHANGE_EVENT, handlePriceMapUpdate);
      window.removeEventListener('thulasi_bill_saved', handleBillSaved);
      window.removeEventListener('thulasi_products_updated', handleBillSaved);
    };
  }, [selectedYear]);

  // All available shop names strictly from configured Price Maps
  const allShopNames = useMemo(() => {
    const names = new Set<string>();
    priceMaps.forEach((pm) => {
      if (pm.name && pm.name.trim()) names.add(pm.name.trim());
    });
    return Array.from(names);
  }, [priceMaps]);

  // Select a shop and move to Step 2 (Product view)
  const handleSelectShop = (shopName: string) => {
    setSelectedPriceMap(shopName);
    localStorage.setItem('thulasi_selected_pricemap_name', shopName);
    window.dispatchEvent(new Event('thulasi_selected_pricemap_changed'));
    buildRowsForPriceMap(shopName, priceMaps, retailProducts);
    setViewMode('products');
    setToast({
      open: true,
      message: `Selected Shop: ${shopName}. Showing retail products.`,
      severity: 'info',
    });
  };

  // Inline Qty change handler -> syncs directly to Godown Stock (Cases) & all Price Maps
  const handleInlineQtyCommit = async (row: DisplayRetailRow, rawVal: string) => {
    const newQty = Math.max(0, parseInt(rawVal, 10) || 0);
    const prevQty = Number(row.quantity ?? 0);
    if (newQty === prevQty) return;

    const cleanName = row.productName.trim().toLowerCase();
    const matchedProd = retailProducts.find(
      (p) =>
        (row.productId && String(p._id || p.id) === String(row.productId)) ||
        String(p.name || '').trim().toLowerCase() === cleanName ||
        Number(p.slNo) === Number(row.code)
    );
    const prodId = row.productId || matchedProd?._id || matchedProd?.id || '';

    try {
      await InventoryApi.updateStock({
        productId: prodId && !String(prodId).startsWith('prod-') && !String(prodId).startsWith('inv-') ? String(prodId) : undefined,
        productName: row.productName,
        location: 'Godown',
        stockValue: newQty,
      });
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to update Godown stock for Price Map',
        severity: 'error',
      });
      return;
    }

    setGodownStockMap((prev) => ({ ...prev, [cleanName]: newQty }));
    setTableRows((prev) =>
      prev.map((r) =>
        r.code === row.code && r.productName === row.productName ? { ...r, quantity: newQty } : r
      )
    );

    const updatedMaps = priceMaps.map((m) => ({
      ...m,
      rates: (m.rates || []).map((r) => {
        const isMatch =
          (prodId && r.productId && String(r.productId) === String(prodId)) ||
          (r.productName && r.productName.trim().toLowerCase() === cleanName) ||
          Number(r.code) === Number(row.code);
        return isMatch ? { ...r, quantity: newQty } : r;
      }),
    }));
    setPriceMaps(updatedMaps);
    await syncPriceMaps(updatedMaps, selectedYear, selectedPriceMap);
    window.dispatchEvent(new Event('thulasi_products_updated'));
    setToast({
      open: true,
      message: `Updated "${row.productName}" to ${newQty} Case in Price Map & Stock Maintenance (Godown)`,
      severity: 'success',
    });
  };

  // Inline rate editing in Step 2 keyed by product code and name (not brittle array index)
  const handleRateChange = (
    rowCode: number | string,
    rowName: string,
    field: 'estimateRate' | 'wholesaleRate',
    newVal: string
  ) => {
    const num = parseFloat(newVal);
    setTableRows((prev) =>
      prev.map((r) => {
        if (r.code === rowCode && r.productName === rowName) {
          return {
            ...r,
            [field]: isNaN(num) ? 0 : num,
          };
        }
        return r;
      })
    );
  };

  // Open Edit Modal for a row
  const handleOpenEditDialog = (row: DisplayRetailRow) => {
    setEditingRow(row);
    setEditNameValue(String(row.productName || ''));
    setEditQtyValue(String(row.quantity ?? 0));
    setEditEstimateRateValue(String(row.estimateRate));
    setEditWholesaleRateValue(String(row.wholesaleRate));
    setEditModalOpen(true);
  };

  // Confirm Edit Product Modal (Name, Qty, Estimate Rate, Wholesale Rate)
  const handleConfirmEditRate = async () => {
    if (!editingRow) return;

    const trimmedName = editNameValue.trim();
    const newQty = parseFloat(editQtyValue);
    const newEstRate = parseFloat(editEstimateRateValue);
    const newWhRate = parseFloat(editWholesaleRateValue);

    if (!trimmedName) {
      setToast({ open: true, message: 'Please enter a valid Product Name', severity: 'error' });
      return;
    }
    if (isNaN(newQty) || newQty < 0) {
      setToast({ open: true, message: 'Please enter a valid Qty (0 or greater)', severity: 'error' });
      return;
    }
    if (isNaN(newEstRate) || newEstRate < 0 || isNaN(newWhRate) || newWhRate < 0) {
      setToast({ open: true, message: 'Please enter valid Estimate and Wholesale rates (₹)', severity: 'error' });
      return;
    }

    const oldNameClean = editingRow.productName.trim().toLowerCase();
    const matchedProd = retailProducts.find(
      (p) =>
        (editingRow.productId && String(p._id || p.id) === String(editingRow.productId)) ||
        String(p.name || '').trim().toLowerCase() === oldNameClean ||
        Number(p.slNo) === Number(editingRow.code)
    );
    const prodId = editingRow.productId || matchedProd?._id || matchedProd?.id || '';

    const nameChanged = trimmedName !== editingRow.productName.trim();
    const qtyChanged = newQty !== Number(editingRow.quantity);

    if (nameChanged && prodId && !String(prodId).startsWith('prod-') && !String(prodId).startsWith('inv-')) {
      try {
        await ProductsApi.update(String(prodId), {
          name: trimmedName,
        });
      } catch (err: any) {
        console.warn('Could not update product name in backend:', err);
        setToast({
          open: true,
          message: err?.message || 'Failed to update Product Name in database',
          severity: 'error',
        });
        return;
      }
    }

    if (qtyChanged) {
      try {
        await InventoryApi.updateStock({
          productId: prodId && !String(prodId).startsWith('prod-') && !String(prodId).startsWith('inv-') ? String(prodId) : undefined,
          productName: trimmedName,
          location: 'Godown',
          stockValue: newQty,
        });
      } catch (err: any) {
        setToast({
          open: true,
          message: err?.message || 'Failed to update Godown stock in database',
          severity: 'error',
        });
        return;
      }
    }

    const updatedTableRows = tableRows.map((r) => {
      if (r.code === editingRow.code && r.productName === editingRow.productName) {
        return {
          ...r,
          productId: prodId || r.productId,
          productName: trimmedName,
          quantity: newQty,
          estimateRate: newEstRate,
          wholesaleRate: newWhRate,
        };
      }
      return r;
    });
    setTableRows(updatedTableRows);
    setGodownStockMap((prev) => ({ ...prev, [trimmedName.toLowerCase()]: newQty }));

    if (nameChanged) {
      setRetailProducts((prev) =>
        prev.map((p) => {
          const isMatch =
            (prodId && String(p._id || p.id) === String(prodId)) ||
            String(p.name || '').trim().toLowerCase() === oldNameClean ||
            Number(p.slNo) === Number(editingRow.code);
          return isMatch ? { ...p, name: trimmedName } : p;
        })
      );
    }

    const updatedMaps = priceMaps.map((m) => {
      const isSelectedShop = selectedPriceMap && m.name.toLowerCase() === selectedPriceMap.toLowerCase();
      return {
        ...m,
        rates: (m.rates || []).map((r) => {
          const isMatch =
            (prodId && r.productId && String(r.productId) === String(prodId)) ||
            (r.productName && r.productName.trim().toLowerCase() === oldNameClean) ||
            Number(r.code) === Number(editingRow.code);
          if (!isMatch) return r;
          return {
            ...r,
            productId: prodId || r.productId,
            productName: trimmedName,
            quantity: newQty,
            ...(isSelectedShop
              ? { rate: newEstRate, estimateRate: newEstRate, wholesaleRate: newWhRate }
              : {}),
          };
        }),
      };
    });

    setPriceMaps(updatedMaps);
    if (selectedPriceMap) {
      await syncPriceMaps(updatedMaps, selectedYear, selectedPriceMap);
    }
    window.dispatchEvent(new Event('thulasi_products_updated'));

    setEditModalOpen(false);
    setToast({
      open: true,
      message: `"${trimmedName}" updated (Qty: ${newQty}, Est: ₹${newEstRate}, Wholesale: ₹${newWhRate})`,
      severity: 'success',
    });
  };

  // 1. Open Add Product Dialog (User requirement: button to add new product on the page)
  const handleOpenAddProductDialog = () => {
    const nextCode = tableRows.reduce((max, r) => Math.max(max, Number(r.code) || 0), 0) + 1;
    setNewProductCode(String(nextCode));
    setNewProductName('');
    setNewProductQuantity(1);
    setNewProductEstimateRate('');
    setNewProductWholesaleRate('');
    setOpenAddProductDialog(true);
  };

  // 1. Confirm Add Product Dialog
  const handleConfirmAddProduct = async () => {
    const trimmedName = newProductName.trim();
    if (!trimmedName) {
      setToast({ open: true, message: 'Please enter a product name', severity: 'error' });
      return;
    }

    const codeNum = Number(newProductCode) || (tableRows.length + 1);
    const estRateNum = parseFloat(newProductEstimateRate) || 0;
    const whRateNum = parseFloat(newProductWholesaleRate) || 0;
    const qtyNum = Math.max(0, Number(newProductQuantity) || 0);

    let newProdId = '';
    // 1. Persist to catalog in database with 0 initial Shop Stock, and set Godown Stock (Case) to qtyNum
    try {
      const createdRes = await ProductsApi.create({
        slNo: codeNum,
        name: trimmedName,
        qty: 0,
        isOutOfStock: true,
        rate: estRateNum,
        mrp: Math.round(estRateNum * 1.25),
        productType: 'Both',
        category: 'General',
        unit: 'Box',
        year: selectedYear,
      });
      newProdId = (createdRes as any)?.data?._id || (createdRes as any)?._id || '';
      await InventoryApi.updateStock({
        productId: newProdId || undefined,
        productName: trimmedName,
        location: 'Godown',
        stockValue: qtyNum,
      });
    } catch (e) {
      console.warn('Could not persist product / Godown stock:', e);
    }

    const newRow: DisplayRetailRow = {
      productId: newProdId,
      code: codeNum,
      productName: trimmedName,
      quantity: qtyNum,
      estimateRate: estRateNum,
      wholesaleRate: whRateNum,
    };

    const updatedRows = [...tableRows, newRow].sort((a, b) => Number(a.code) - Number(b.code));
    setTableRows(updatedRows);
    setGodownStockMap((prev) => ({ ...prev, [trimmedName.toLowerCase()]: qtyNum }));
    setRetailProducts((prev) => [
      ...prev,
      { ...newRow, _id: newProdId, slNo: codeNum, name: trimmedName, qty: 0, rate: estRateNum },
    ]);
    setOpenAddProductDialog(false);

    // 2. Add to ALL price maps with Godown Case qty & initial Estimate & Wholesale rates
    const newRateItem: PriceMapRateItem = {
      productId: newProdId,
      code: codeNum,
      productName: trimmedName,
      quantity: qtyNum,
      rate: estRateNum,
      estimateRate: estRateNum,
      wholesaleRate: whRateNum,
    };

    const updatedMaps = priceMaps.map((m) => {
      const existing = (m.rates || []).filter(
        (r) => r.productName.trim().toLowerCase() !== trimmedName.toLowerCase() && Number(r.code) !== codeNum
      );
      return {
        ...m,
        rates: [...existing, newRateItem].sort((a, b) => Number(a.code) - Number(b.code)),
      };
    });

    setPriceMaps(updatedMaps);
    await syncPriceMaps(updatedMaps, selectedYear, selectedPriceMap);
    window.dispatchEvent(new Event('thulasi_products_updated'));

    setToast({
      open: true,
      message: `Product "${trimmedName}" (${qtyNum} Case) added to Price Map & Stock Maintenance (Godown)!`,
      severity: 'success',
    });
  };

  // 2. User requirement: Delete product with custom dialog instead of localhost alert
  const handleDeleteProductRow = (row: DisplayRetailRow) => {
    setDeleteConfirmDialog({
      open: true,
      title: 'Delete Product',
      message: `Are you sure you want to delete "${row.productName}" from Retail Sales and all Price Maps?`,
      onConfirm: async () => {
        const cleanName = row.productName.trim().toLowerCase();

        // 1. Remove from current view table rows
        setTableRows((prev) =>
          prev.filter((r) => r.code !== row.code && r.productName.trim().toLowerCase() !== cleanName)
        );
        setDeleteConfirmDialog((prev) => ({ ...prev, open: false }));

        // 2. Remove from ALL price maps in local state & database
        const updatedMaps = priceMaps.map((m) => ({
          ...m,
          rates: (m.rates || []).filter((r) => {
            const idMatches = Boolean(row.productId && r.productId && String(r.productId) === String(row.productId));
            const nameMatches = Boolean(cleanName && r.productName && r.productName.trim().toLowerCase() === cleanName);
            const codeMatches = Boolean(Number(r.code) === Number(row.code));
            return !idMatches && !nameMatches && !codeMatches;
          }),
        }));

        setPriceMaps(updatedMaps);
        await syncPriceMaps(updatedMaps, selectedYear);

        // 3. Delete from backend Product Retail Sales collection
        try {
          if (row.productId) {
            await ProductsApi.delete(row.productId);
          } else {
            const allProds = await ProductsApi.getAll(undefined, selectedYear, 'Retail');
            const target = allProds.find(
              (p: any) =>
                p.name.trim().toLowerCase() === cleanName || Number(p.slNo) === Number(row.code)
            );
            if (target?._id || target?.id) {
              await ProductsApi.delete(target._id || target.id);
            }
          }
        } catch (e) {
          console.warn('Error deleting product from database:', e);
        }

        // 4. Update retailProducts state
        setRetailProducts((prev) =>
          prev.filter((p) => p.name.trim().toLowerCase() !== cleanName && Number(p.slNo) !== Number(row.code))
        );

        setToast({
          open: true,
          message: `"${row.productName}" deleted from all Price Maps and Retail Sales`,
          severity: 'success',
        });
      },
    });
  };

  // Save rates specifically for the chosen shop (Save button in Step 2)
  const handleSaveShopRates = async () => {
    if (!selectedPriceMap) {
      setToast({ open: true, message: 'Please choose a shop first', severity: 'error' });
      return;
    }

    setLoading(true)
    try {
      const ratesToSave: PriceMapRateItem[] = tableRows.map((r) => ({
        productId: r.productId,
        code: r.code,
        productName: r.productName,
        quantity: r.quantity,
        rate: r.estimateRate,
        estimateRate: r.estimateRate,
        wholesaleRate: r.wholesaleRate,
      }));

      // Update specifically this shop's rates without altering other shops
      let updatedMaps = priceMaps.map((m) => {
        if (m.name.toLowerCase() === selectedPriceMap.toLowerCase()) {
          return {
            ...m,
            rates: ratesToSave,
          };
        }
        return m;
      });

      if (!updatedMaps.some((m) => m.name.toLowerCase() === selectedPriceMap.toLowerCase())) {
        updatedMaps.push({
          name: selectedPriceMap,
          year: selectedYear,
          rates: ratesToSave,
        });
      }

      setPriceMaps(updatedMaps);
      await syncPriceMaps(updatedMaps, selectedYear, selectedPriceMap);
      window.dispatchEvent(new Event('thulasi_products_updated'));

      setToast({
        open: true,
        message: `Rates for shop '${selectedPriceMap}' saved successfully!`,
        severity: 'success',
      });
    } catch (err: any) {
      console.error('Error saving price map rates:', err);
      setToast({
        open: true,
        message: err.message || 'Failed to save rates',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  // Add new shop in Step 1
  const handleConfirmAddShop = async () => {
    const trimmed = newShopName.trim();
    if (!trimmed) {
      setToast({ open: true, message: 'Please enter a shop name', severity: 'error' });
      return;
    }

    if (allShopNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())) {
      setToast({ open: true, message: `Shop '${trimmed}' already exists`, severity: 'error' });
      return;
    }

    const newRecord: PriceMapRecord = {
      name: trimmed,
      year: selectedYear,
      rates: retailProducts.map((p) => {
        const k = String(p.name || '').trim().toLowerCase();
        return {
          productId: p._id || p.id,
          code: p.slNo,
          productName: p.name,
          quantity: Object.prototype.hasOwnProperty.call(godownStockMap, k)
            ? Math.max(0, Number(godownStockMap[k]) || 0)
            : 0,
          rate: p.rate || 0,
          estimateRate: p.rate || 0,
          wholesaleRate: p.rate || 0,
        };
      }),
    };

    const updated = [...priceMaps, newRecord];
    setPriceMaps(updated);
    setSelectedShopIndex(updated.length - 1);
    setOpenAddShopDialog(false);
    await syncPriceMaps(updated, selectedYear);
    setToast({ open: true, message: `Shop '${trimmed}' added`, severity: 'success' });
  };

  // Bulk Upload Handlers for Product Price Map
  const handleOpenBulkUpload = () => {
    setPreviewItems([]);
    setUploadFileName('');
    setUpdateExistingMatches(true);
    setBulkUploadOpen(true);
  };

  const handleDownloadSampleExcel = () => {
    const shopLabel = selectedPriceMap || 'PriceMap';
    const sampleData = [
      {
        'S.No': 1,
        'Product Name': '28 Chorsa Crackers',
        Quantity: 10,
        'Estimate Rate': 25,
        'Wholesale Rate': 20,
      },
      {
        'S.No': 2,
        'Product Name': 'Ground Chakkar Special',
        Quantity: 15,
        'Estimate Rate': 60,
        'Wholesale Rate': 50,
      },
      {
        'S.No': 3,
        'Product Name': 'Flower Pots Giant',
        Quantity: 20,
        'Estimate Rate': 95,
        'Wholesale Rate': 80,
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PriceMap Template');
    XLSX.writeFile(wb, `Thulasi_${shopLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}_PriceMap_Template.xlsx`);
  };

  const handleFileChosen = (file: File) => {
    if (!file) return;
    const fileExt = file.name.split('.').pop()?.toLowerCase();
    if (!['xlsx', 'xls', 'csv'].includes(fileExt || '')) {
      setToast({ open: true, message: 'Please upload an Excel (.xlsx, .xls) or CSV (.csv) file.', severity: 'error' });
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const parsedList: Array<{
          slNo: number;
          name: string;
          category: string;
          unit: string;
          qty: number;
          estimateRate: number;
          wholesaleRate: number;
        }> = [];
        const baseSl = tableRows.reduce((max, r) => Math.max(max, Number(r.code) || 0), 0);

        for (const sheetName of workbook.SheetNames) {
          const worksheet = workbook.Sheets[sheetName];
          if (!worksheet) continue;
          const rawRows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
          if (!rawRows || rawRows.length === 0) continue;

          const matched = matchSpreadsheetHeaders(rawRows);
          const { headerRowIdx, slCol, nameCol, qtyCol, caseCol, estCol, whCol, rateCol, catCol, unitCol } = matched;

          const startIdx = headerRowIdx !== -1 ? headerRowIdx + 1 : 0;

          for (let r = startIdx; r < rawRows.length; r++) {
            const row = rawRows[r];
            if (!row || !Array.isArray(row) || row.every((c) => String(c || '').trim() === '')) continue;

            let pName = '';
            let pSlNo = baseSl + parsedList.length + 1;
            let pQty = 1;
            let pEst = 0;
            let pWh = 0;
            let pCat = 'General';
            let pUnit = 'Box';

            if (nameCol !== -1 && row[nameCol] !== undefined && String(row[nameCol]).trim() !== '') {
              pName = String(row[nameCol]).trim();
              if (slCol !== -1 && row[slCol] !== undefined && String(row[slCol]).trim() !== '') {
                const s = parseInt(String(row[slCol]).replace(/[^\d]/g, ''), 10);
                if (s > 0) pSlNo = s;
              }
              if (qtyCol !== -1) {
                const rawQtyVal = String(row[qtyCol] ?? '').trim();
                const parsedQty = parseFirstNumber(rawQtyVal, Number.NaN);
                if (!Number.isNaN(parsedQty)) {
                  pQty = Math.max(0, parsedQty);
                } else if (rawQtyVal && unitCol === -1) {
                  pUnit = rawQtyVal;
                }
              }
              if (caseCol !== -1 && caseCol !== qtyCol && unitCol === -1 && row[caseCol]) {
                const caseText = String(row[caseCol]).trim();
                if (caseText && Number.isNaN(Number(caseText))) {
                  pUnit = caseText;
                }
              }
              const fallbackRate = rateCol !== -1 ? parseFirstNumber(row[rateCol], 0) : 0;
              pEst = estCol !== -1 ? parseFirstNumber(row[estCol], fallbackRate) : fallbackRate;
              pWh = whCol !== -1 ? parseFirstNumber(row[whCol], pEst) : pEst;
              if (catCol !== -1 && row[catCol] && String(row[catCol]).trim()) pCat = String(row[catCol]).trim();
              if (unitCol !== -1 && row[unitCol] && String(row[unitCol]).trim()) pUnit = String(row[unitCol]).trim();
            } else if (headerRowIdx === -1) {
              const textCells = row.map((c) => String(c || '').trim()).filter((x) => x.length > 0 && isNaN(Number(x)));
              const numCells = row
                .map((c) => parseFloat(String(c || '').replace(/[₹,Rs\s]/gi, '')))
                .filter((n) => !isNaN(n) && n >= 0);
              if (textCells.length > 0) {
                pName = textCells[0];
                if (numCells.length >= 3) {
                  pQty = numCells[0];
                  pEst = numCells[1];
                  pWh = numCells[2];
                } else if (numCells.length === 2) {
                  pEst = numCells[0];
                  pWh = numCells[1];
                } else if (numCells.length === 1) {
                  pEst = numCells[0];
                  pWh = numCells[0];
                }
              }
            }

            const lowerName = pName.toLowerCase();
            const isSummaryNoise =
              lowerName === 'total' ||
              lowerName === 'grand total' ||
              lowerName === 'sub total' ||
              lowerName === 'product name' ||
              lowerName === 'name of the product';

            if (pName && pName.length >= 2 && !isSummaryNoise) {
              parsedList.push({
                slNo: pSlNo,
                name: pName,
                category: pCat,
                unit: pUnit,
                qty: pQty,
                estimateRate: pEst,
                wholesaleRate: pWh,
              });
            }
          }

          if (parsedList.length > 0) break;
        }

        if (parsedList.length === 0) {
          setToast({ open: true, message: 'Could not find valid products in the uploaded file.', severity: 'error' });
          return;
        }

        setPreviewItems(parsedList);
        setUploadFileName(file.name);
      } catch (err) {
        console.error('File parsing error:', err);
        setToast({ open: true, message: 'Failed to parse file. Please check Excel/CSV format.', severity: 'error' });
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const executeBulkImport = async () => {
    if (previewItems.length === 0) return;
    setUploading(true);
    try {
      const existingByName = new Map<string, any>();
      retailProducts.forEach((p) => {
        const key = String(p.name || '').trim().toLowerCase();
        if (key) existingByName.set(key, p);
      });

      const newProductsToInsert: any[] = [];
      const matchedUpdates: Array<{
        prodId: string;
        slNo: number;
        name: string;
        qty: number;
        estimateRate: number;
        wholesaleRate: number;
      }> = [];

      for (const item of previewItems) {
        const key = item.name.trim().toLowerCase();
        const existing = existingByName.get(key);
        if (existing) {
          matchedUpdates.push({
            prodId: String(existing._id || existing.id || ''),
            slNo: Number(existing.slNo) || item.slNo,
            name: String(existing.name || item.name).trim(),
            qty: item.qty,
            estimateRate: item.estimateRate,
            wholesaleRate: item.wholesaleRate,
          });
        } else {
          newProductsToInsert.push({
            slNo: item.slNo,
            name: item.name,
            category: item.category,
            unit: item.unit,
            qty: 0,
            rate: item.estimateRate,
            mrp: Math.round(item.estimateRate * 1.25),
            estimateRate: item.estimateRate,
            wholesaleRate: item.wholesaleRate,
            productType: 'Both',
            year: Number(selectedYear),
          });
        }
      }

      if (newProductsToInsert.length > 0) {
        await ProductsApi.bulkImport({
          items: newProductsToInsert,
          defaultType: 'Both',
          replaceExisting: false,
        });
        await Promise.all(
          newProductsToInsert.map((np) =>
            InventoryApi.updateStock({
              productName: np.name,
              location: 'Godown',
              stockValue: Math.max(0, Number(previewItems.find((pi) => pi.name.trim().toLowerCase() === np.name.trim().toLowerCase())?.qty) || 0),
            }).catch(() => null)
          )
        );
      }

      if (updateExistingMatches && matchedUpdates.length > 0) {
        await Promise.all(
          matchedUpdates.map((u) =>
            InventoryApi.updateStock({
              productId: u.prodId && !u.prodId.startsWith('prod-') && !u.prodId.startsWith('inv-') ? u.prodId : undefined,
              productName: u.name,
              location: 'Godown',
              stockValue: u.qty,
            }).catch(() => null)
          )
        );
      }

      // Refresh latest products & price maps from DB, then apply rates to selected shop
      const [freshMaps, freshProds] = await Promise.all([
        fetchPriceMaps(selectedYear),
        ProductsApi.getAll(undefined, selectedYear),
      ]);

      const normalizedFreshProds = (Array.isArray(freshProds) ? freshProds : []).map((p: any, idx: number) => ({
        _id: String(p._id || p.id || `prod-${idx + 1}`),
        id: String(p._id || p.id || `prod-${idx + 1}`),
        slNo: Number(p.slNo) || idx + 1,
        name: String(p.name || '').trim(),
        qty: typeof p.qty === 'number' && p.qty >= 0 ? p.qty : 0,
        rate: typeof p.rate === 'number' ? p.rate : parseFloat(p.rate) || 0,
      }));

      const prodLookup = new Map<string, any>();
      normalizedFreshProds.forEach((p) => {
        prodLookup.set(p.name.toLowerCase(), p);
      });

      const importByName = new Map<string, (typeof previewItems)[number]>();
      previewItems.forEach((it) => {
        importByName.set(it.name.trim().toLowerCase(), it);
      });

      const updatedMaps = freshMaps.map((m) => {
        const isCurrentShop = selectedPriceMap && m.name.toLowerCase() === selectedPriceMap.toLowerCase();
        const currentRates = [...(m.rates || [])];

        if (isCurrentShop) {
          importByName.forEach((item, key) => {
            const matchedProd = prodLookup.get(key);
            const pId = matchedProd ? String(matchedProd._id || matchedProd.id) : '';
            const idx = currentRates.findIndex(
              (r) =>
                (pId && r.productId && String(r.productId) === pId) ||
                (r.productName && r.productName.trim().toLowerCase() === key)
            );
            if (idx !== -1) {
              if (updateExistingMatches) {
                currentRates[idx] = {
                  ...currentRates[idx],
                  productId: pId || currentRates[idx].productId,
                  quantity: item.qty,
                  rate: item.estimateRate,
                  estimateRate: item.estimateRate,
                  wholesaleRate: item.wholesaleRate,
                };
              }
            } else if (matchedProd) {
              currentRates.push({
                productId: pId,
                code: matchedProd.slNo,
                productName: matchedProd.name,
                quantity: item.qty,
                rate: item.estimateRate,
                estimateRate: item.estimateRate,
                wholesaleRate: item.wholesaleRate,
              });
            }
          });
        }

        currentRates.sort((a, b) => Number(a.code) - Number(b.code));
        return { ...m, rates: currentRates };
      });

      if (updatedMaps.length > 0) {
        await syncPriceMaps(updatedMaps, selectedYear, selectedPriceMap);
      }

      setBulkUploadOpen(false);
      setPreviewItems([]);
      setUploadFileName('');
      await loadAllData(selectedYear);
      window.dispatchEvent(new Event('thulasi_products_updated'));
      setToast({
        open: true,
        message: `Bulk upload complete! Added ${newProductsToInsert.length} new product(s)${updateExistingMatches && matchedUpdates.length > 0 ? ` and updated ${matchedUpdates.length} existing` : ''}.`,
        severity: 'success',
      });
    } catch (err: any) {
      console.error('PriceMap bulk import failed:', err);
      setToast({ open: true, message: err?.message || 'Failed to bulk import price map products.', severity: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmBulkImport = () => {
    if (previewItems.length === 0) return;
    const currentSystemYear = new Date().getFullYear();
    if (Number(selectedYear) !== currentSystemYear) {
      triggerYearRestrictionDialog({
        selectedYear: String(selectedYear),
        onProceed: () => executeBulkImport(),
      });
      return;
    }
    executeBulkImport();
  };

  // 2. User requirement: Delete shop with custom dialog instead of localhost alert
  const handleDeleteShop = () => {
    if (allShopNames.length <= 1) {
      setToast({ open: true, message: 'Cannot delete the only remaining shop', severity: 'error' });
      return;
    }

    const shopToDelete = allShopNames[selectedShopIndex];
    if (!shopToDelete) return;

    setDeleteConfirmDialog({
      open: true,
      title: 'Delete Shop',
      message: `Are you sure you want to delete shop "${shopToDelete}"? This cannot be undone.`,
      onConfirm: async () => {
        const updated = priceMaps.filter((m) => m.name.toLowerCase() !== shopToDelete.toLowerCase());
        setPriceMaps(updated);
        setSelectedShopIndex((prev) => Math.max(0, prev - 1));
        await syncPriceMaps(updated, selectedYear);
        setDeleteConfirmDialog((prev) => ({ ...prev, open: false }));
        setToast({ open: true, message: `Shop "${shopToDelete}" deleted successfully`, severity: 'success' });
      },
    });
  };

  // Save shop list in Step 1
  const handleSaveShopList = async () => {
    setLoading(true);
    try {
      await syncPriceMaps(priceMaps, selectedYear);
      setToast({ open: true, message: 'Price Map shop list saved!', severity: 'success' });
    } catch (err: any) {
      setToast({ open: true, message: err.message || 'Error saving shop list', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  // Filtered rows for search in Step 2
  const filteredRows = useMemo(() => {
    if (!searchTerm.trim()) return tableRows;
    const term = searchTerm.toLowerCase();
    return tableRows.filter(
      (r) =>
        String(r.code).toLowerCase().includes(term) ||
        r.productName.toLowerCase().includes(term)
    );
  }, [tableRows, searchTerm]);

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      {/* Outer ERP Window Card */}
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #9BB3CC',
          borderRadius: '4px',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.1)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          mb: 2,
        }}
      >
        {/* Module Subpage Navigation Dropdown Header */}
        <ProductSubPageHeader
          currentSubPage={propSubPage}
          onSubPageChange={onSubPageChange}
          year={selectedYear}
          extraRightContent={
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {viewMode === 'products' ? (
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<ArrowBackRoundedIcon sx={{ fontSize: 14 }} />}
                  onClick={() => setViewMode('shop-list')}
                  sx={{
                    height: '28px',
                    color: '#0055EA',
                    borderColor: '#7F9DB9',
                    bgcolor: '#FFFFFF',
                    fontSize: '11px',
                    fontWeight: 700,
                    px: 1,
                    borderRadius: '3px',
                    textTransform: 'none',
                    '&:hover': { bgcolor: '#EBF3FB', borderColor: '#0055EA' },
                  }}
                >
                  ← Back to Price Map List
                </Button>
              ) : (
                <Button
                  variant="contained"
                  size="small"
                  onClick={() => handleSelectShop(allShopNames[selectedShopIndex] || 'Thulasi')}
                  sx={{
                    height: '28px',
                    bgcolor: '#0855DA',
                    color: '#FFFFFF',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    px: 1.2,
                    borderRadius: '3px',
                    textTransform: 'none',
                    '&:hover': { bgcolor: '#0045BF' },
                  }}
                >
                  Open Products for {allShopNames[selectedShopIndex] || 'Thulasi'} ▶
                </Button>
              )}

              <Tooltip title="Refresh data" arrow>
                <IconButton
                  size="small"
                  onClick={() => loadAllData(selectedYear)}
                  sx={{ p: 0.4, border: '1px solid #CBD5E1', bgcolor: '#F8FAFC' }}
                >
                  <RefreshRoundedIcon sx={{ fontSize: 16, color: '#1E3A8A' }} />
                </IconButton>
              </Tooltip>
            </Box>
          }
        />

        {/* Content Body */}
        <Box
          sx={{
            p: { xs: 1, sm: viewMode === 'shop-list' ? 2.5 : 1.5 },
            bgcolor: '#E4ECF5',
            display: 'flex',
            justifyContent: viewMode === 'shop-list' ? 'center' : 'stretch',
            alignItems: 'flex-start',
            minHeight: '520px',
            width: '100%',
          }}
        >
          {/* =====================================================================
              STEP 1: CHOOSE SHOP FIRST (Exact Window from Reference Image 1)
             ===================================================================== */}
          {viewMode === 'shop-list' ? (
            <Box
              sx={{
                width: { xs: '100%', sm: '460px', md: '500px' },
                bgcolor: '#ECE9D8',
                border: '1px solid #7F9DB9',
                borderRadius: '6px',
                boxShadow: '0 4px 16px rgba(0, 0, 0, 0.1)',
                p: 2,
                display: 'flex',
                flexDirection: 'column',
                gap: 1.2,
              }}
            >
              {/* Header Label: "Price Map list" (Exact as Reference Image 1) */}
              <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#000000' }}>
                Price Map list
              </Typography>

                {/* DataGridView Container (Matching Reference Image 1) */}
                <TableContainer
                  component={Paper}
                  elevation={0}
                  sx={{
                    border: '1px solid #7F9DB9',
                    borderRadius: 0,
                    bgcolor: '#9AAEC4',
                    height: '240px',
                    maxHeight: '240px',
                    overflowY: 'auto',
                  }}
                >
                  <Table size="small" stickyHeader sx={{ borderCollapse: 'collapse' }}>
                    <TableHead>
                      <TableRow>
                        {/* Left Indicator Column Header */}
                        <TableCell
                          sx={{
                            width: '26px',
                            minWidth: '26px',
                            p: 0,
                            bgcolor: '#ECE9D8',
                            borderRight: '1px solid #999999',
                            borderBottom: '1px solid #999999',
                          }}
                        />
                        {/* PriceMapName Header */}
                        <TableCell
                          sx={{
                            bgcolor: '#ECE9D8',
                            color: '#000000',
                            fontWeight: 500,
                            fontSize: '11.5px',
                            py: 0.4,
                            px: 1,
                            borderBottom: '1px solid #999999',
                            borderRight: '1px solid #D4D0C8',
                          }}
                        >
                          PriceMapName
                        </TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {allShopNames.map((shopName, idx) => {
                        const isSelected = selectedShopIndex === idx;

                        return (
                          <TableRow
                            key={shopName + idx}
                            onClick={() => {
                              setSelectedShopIndex(idx);
                              handleSelectShop(shopName);
                            }}
                            onDoubleClick={() => handleSelectShop(shopName)}
                            sx={{
                              cursor: 'pointer',
                              bgcolor: isSelected ? '#3399FF' : '#FFFFFF',
                              '&:hover': {
                                bgcolor: isSelected ? '#3399FF' : '#F5F5F5',
                              },
                            }}
                          >
                            {/* Row Indicator Cell with Arrow ▶ */}
                            <TableCell
                              sx={{
                                width: '26px',
                                minWidth: '26px',
                                p: 0,
                                textAlign: 'center',
                                bgcolor: '#ECE9D8',
                                borderRight: '1px solid #999999',
                                borderBottom: '1px solid #E0E0E0',
                                height: '22px',
                              }}
                            >
                              {isSelected && (
                                <PlayArrowRoundedIcon
                                  sx={{
                                    fontSize: 12,
                                    color: '#000000',
                                    verticalAlign: 'middle',
                                  }}
                                />
                              )}
                            </TableCell>

                            {/* PriceMapName Value Cell */}
                            <TableCell
                              sx={{
                                py: 0.3,
                                px: 1,
                                fontSize: '11.5px',
                                fontWeight: 500,
                                color: isSelected ? '#FFFFFF' : '#000000',
                                borderBottom: '1px solid #E0E0E0',
                                borderRight: '1px solid #E0E0E0',
                                height: '22px',
                                userSelect: 'none',
                              }}
                            >
                              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <span>{shopName}</span>
                                {isSelected && (
                                  <Typography sx={{ fontSize: '9.5px', color: '#DCEBFA', fontStyle: 'italic', pr: 0.5 }}>
                                    (Double-click to open products)
                                  </Typography>
                                )}
                              </Box>
                            </TableCell>
                          </TableRow>
                        );
                      })}

                      {/* Empty Fill Area to replicate Windows DataGridView look */}
                      {Array.from({ length: Math.max(0, 7 - allShopNames.length) }).map((_, i) => (
                        <TableRow key={`empty-${i}`}>
                          <TableCell sx={{ width: '26px', bgcolor: '#ECE9D8', borderRight: '1px solid #999999', borderBottom: '1px solid #E0E0E0', height: '22px' }} />
                          <TableCell sx={{ bgcolor: '#9AAEC4', borderBottom: '1px solid #8FA3BA', height: '22px' }} />
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>

                {/* Action Buttons Row: Add New | Save | Delete (Matching Image 1) */}
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 1.5,
                    pt: 1,
                    pb: 0.5,
                  }}
                >
                  <Button
                    variant="outlined"
                    onClick={() => {
                      setNewShopName('');
                      setOpenAddShopDialog(true);
                    }}
                    sx={{
                      minWidth: '78px',
                      height: '24px',
                      fontSize: '11px',
                      fontWeight: 500,
                      color: '#000000',
                      background: 'linear-gradient(180deg, #F6F6F6 0%, #EAEAEA 50%, #DFDFDF 51%, #D2D2D2 100%)',
                      border: '1px solid #707070',
                      borderRadius: '2px',
                      textTransform: 'none',
                      '&:hover': { background: 'linear-gradient(180deg, #FFFFFF 0%, #F0F0F0 100%)', borderColor: '#3399FF' },
                    }}
                  >
                    Add New
                  </Button>

                  <Button
                    variant="outlined"
                    onClick={handleSaveShopList}
                    disabled={loading}
                    sx={{
                      minWidth: '78px',
                      height: '24px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#000000',
                      background: 'linear-gradient(180deg, #F6F6F6 0%, #EAEAEA 50%, #DFDFDF 51%, #D2D2D2 100%)',
                      border: '1.5px solid #3399FF',
                      borderRadius: '2px',
                      textTransform: 'none',
                      boxShadow: '0 0 2px #3399FF',
                      outline: '1px dotted #333333',
                      outlineOffset: '-4px',
                      '&:hover': { background: 'linear-gradient(180deg, #FFFFFF 0%, #F0F0F0 100%)', borderColor: '#0055EA' },
                    }}
                  >
                    Save
                  </Button>

                  <Button
                    variant="outlined"
                    onClick={handleDeleteShop}
                    disabled={allShopNames.length <= 1}
                    sx={{
                      minWidth: '78px',
                      height: '24px',
                      fontSize: '11px',
                      fontWeight: 500,
                      color: '#000000',
                      background: 'linear-gradient(180deg, #F6F6F6 0%, #EAEAEA 50%, #DFDFDF 51%, #D2D2D2 100%)',
                      border: '1px solid #707070',
                      borderRadius: '2px',
                      textTransform: 'none',
                      '&:hover': { background: 'linear-gradient(180deg, #FFFFFF 0%, #F0F0F0 100%)', borderColor: '#DC2626', color: '#DC2626' },
                    }}
                  >
                    Delete
                  </Button>
                </Box>

                {/* Primary Button to choose the highlighted shop and load products */}
                <Box sx={{ display: 'flex', justifyContent: 'center', pt: 0.5 }}>
                  <Button
                    variant="contained"
                    fullWidth
                    onClick={() => handleSelectShop(allShopNames[selectedShopIndex] || 'Thulasi')}
                    sx={{
                      height: '32px',
                      fontSize: '12px',
                      fontWeight: 700,
                      bgcolor: '#0855DA',
                      color: '#FFFFFF',
                      textTransform: 'none',
                      borderRadius: '3px',
                      boxShadow: '0 2px 4px rgba(0, 85, 234, 0.3)',
                      '&:hover': { bgcolor: '#0045BF' },
                    }}
                  >
                    👉 Choose "{allShopNames[selectedShopIndex] || 'Thulasi'}" &amp; Show Products
                  </Button>
                </Box>
              </Box>
          ) : (
            /* =====================================================================
                STEP 2: RETAIL PRODUCTS ONLY FOR CHOSEN SHOP (Customer Directory Style)
               ===================================================================== */
            <Box
              sx={{
                width: '100%',
                bgcolor: '#FFFFFF',
                border: '1px solid #B0C4DE',
                borderRadius: '4px',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
                display: 'flex',
                flexDirection: 'column',
                p: { xs: 1.5, sm: 2 },
                gap: 1.5,
              }}
            >
              {/* Header & Controls Row: Customer Directory Style */}
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 1.5,
                }}
              >
                {/* Left: Shop Name & Search */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>
                    Shop:
                  </Typography>

                  {/* Shop Name Display Badge */}
                  <Box
                    sx={{
                      height: '26px',
                      px: 1.2,
                      bgcolor: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                      borderRadius: '3px',
                      display: 'flex',
                      alignItems: 'center',
                      userSelect: 'none',
                    }}
                  >
                    <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#1E40AF' }}>
                      {selectedPriceMap}
                    </Typography>
                  </Box>

                  {/* Change Shop button */}
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<ArrowBackRoundedIcon sx={{ fontSize: 13 }} />}
                    onClick={() => setViewMode('shop-list')}
                    sx={{
                      height: '26px',
                      fontSize: '11px',
                      fontWeight: 700,
                      px: 1,
                      py: 0,
                      color: '#0F172A',
                      bgcolor: '#EDF4FB',
                      border: '1px solid #94A3B8',
                      borderRadius: '3px',
                      textTransform: 'none',
                      '&:hover': { bgcolor: '#D9E4F2' },
                    }}
                  >
                    Change Shop
                  </Button>

                  {/* Search Product Box */}
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      bgcolor: '#FFFFFF',
                      border: '1px solid #CBD5E1',
                      borderRadius: '3px',
                      px: 0.8,
                      height: '26px',
                    }}
                  >
                    <SearchRoundedIcon sx={{ fontSize: 14, color: '#64748B', mr: 0.5 }} />
                    <input
                      type="text"
                      placeholder="Search product..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      style={{
                        border: 'none',
                        outline: 'none',
                        fontSize: '11.5px',
                        width: '130px',
                        backgroundColor: 'transparent',
                      }}
                    />
                  </Box>
                </Box>

                {/* Right: Records count, + Add Product, and Save Rates */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Typography sx={{ fontSize: '12px', fontWeight: 500, color: '#475569' }}>
                    Records count : <span style={{ fontWeight: 800, color: '#0F172A' }}>{filteredRows.length}</span>
                  </Typography>

                  {/* Bulk Upload Button (matching Product - Retail sales) */}
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<CloudUploadRoundedIcon sx={{ fontSize: 15, color: '#16A34A' }} />}
                    onClick={handleOpenBulkUpload}
                    sx={{
                      height: '26px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      px: 1.2,
                      py: 0,
                      color: '#15803D',
                      bgcolor: '#F0FDF4',
                      border: '1px solid #86EFAC',
                      borderRadius: '3px',
                      textTransform: 'none',
                      '&:hover': { bgcolor: '#DCFCE7', borderColor: '#4ADE80' },
                    }}
                  >
                    Bulk Upload
                  </Button>

                  {/* Add New Product Button (matching maroon Customer Directory + Add Customer button) */}
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<AddRoundedIcon sx={{ fontSize: 15 }} />}
                    onClick={handleOpenAddProductDialog}
                    sx={{
                      height: '26px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      px: 1.5,
                      py: 0,
                      color: '#FFFFFF',
                      bgcolor: '#741748',
                      borderRadius: '3px',
                      textTransform: 'none',
                      boxShadow: 'none',
                      '&:hover': { bgcolor: '#580e34' },
                    }}
                  >
                    + Add Product
                  </Button>

                  {/* Save Rates Button */}
                  <Button
                    size="small"
                    variant="contained"
                    onClick={handleSaveShopRates}
                    disabled={loading}
                    sx={{
                      height: '26px',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      px: 1.5,
                      py: 0,
                      color: '#FFFFFF',
                      bgcolor: '#0855DA',
                      borderRadius: '3px',
                      textTransform: 'none',
                      boxShadow: 'none',
                      '&:hover': { bgcolor: '#0045BF' },
                    }}
                  >
                    Save Rates
                  </Button>
                </Box>
              </Box>

                {/* Products Table matching Customer Directory cell size & styling */}
                <Box
                  sx={{
                    bgcolor: '#FFFFFF',
                    border: '1px solid #B0C4DE',
                    borderRadius: '3px',
                    overflow: 'hidden',
                    width: '100%',
                  }}
                >
                  <TableContainer sx={{ maxHeight: 'calc(100vh - 230px)', minHeight: '380px', overflowY: 'auto' }}>
                    <Table size="small" stickyHeader>
                      <TableHead>
                        <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                          <TableCell sx={{ width: '80px', fontWeight: 700, bgcolor: '#DCE7F5', color: '#0F172A', fontSize: '12px' }}>
                            ID
                          </TableCell>
                          <TableCell sx={{ fontWeight: 700, bgcolor: '#DCE7F5', color: '#0F172A', fontSize: '12px' }}>
                            Product Name
                          </TableCell>
                          <TableCell align="center" sx={{ width: '110px', fontWeight: 700, bgcolor: '#DCE7F5', color: '#0F172A', fontSize: '12px' }}>
                            Quantity
                          </TableCell>
                          <TableCell align="right" sx={{ width: '140px', fontWeight: 700, bgcolor: '#DCE7F5', color: '#15803D', fontSize: '12px' }}>
                            Estimate Rate (₹)
                          </TableCell>
                          <TableCell align="right" sx={{ width: '145px', fontWeight: 700, bgcolor: '#DCE7F5', color: '#7C3AED', fontSize: '12px' }}>
                            Wholesale Rate (₹)
                          </TableCell>
                          <TableCell align="center" sx={{ width: '130px', fontWeight: 700, bgcolor: '#DCE7F5', color: '#0F172A', fontSize: '12px' }}>
                            Actions
                          </TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {filteredRows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6} align="center" sx={{ py: 5, color: '#64748B', fontSize: '12px' }}>
                              {searchTerm ? 'No products match your search criteria.' : `No products found in ${selectedPriceMap}.`}
                            </TableCell>
                          </TableRow>
                        ) : (
                          filteredRows.map((row, idx) => {
                            const isSelected = selectedRowIndex === idx;

                            return (
                              <TableRow
                                key={String(row.code) + row.productName + idx}
                                onClick={() => setSelectedRowIndex(idx)}
                                sx={{
                                  cursor: 'pointer',
                                  bgcolor: isSelected ? '#EFF6FF' : '#FFFFFF',
                                  '&:hover': { bgcolor: '#F1F7FD' },
                                  '& td': { borderBottom: '1px solid #E2E8F0', py: 0.4 },
                                }}
                              >
                                {/* ID */}
                                <TableCell sx={{ fontSize: '12px', fontWeight: 700, color: '#1E40AF' }}>
                                  #{String(row.code).padStart(4, '0')}
                                </TableCell>

                                {/* Product Name */}
                                <TableCell sx={{ fontSize: '12.5px', fontWeight: 700, color: isSelected ? '#1E40AF' : '#0F172A' }}>
                                  {row.productName}
                                </TableCell>

                                {/* Quantity (Editable directly & synced with Retail Sales) */}
                                <TableCell align="center">
                                  <input
                                    type="number"
                                    min="0"
                                    defaultValue={Math.max(0, Number(row.quantity) || 0)}
                                    key={`pm-qty-${row.code}-${row.productName}-${row.quantity}`}
                                    onClick={(e) => e.stopPropagation()}
                                    onBlur={(e) => handleInlineQtyCommit(row, e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        (e.target as HTMLElement).blur();
                                      }
                                    }}
                                    style={{
                                      width: '62px',
                                      height: '24px',
                                      textAlign: 'center',
                                      fontSize: '12px',
                                      fontWeight: 800,
                                      padding: '1px 4px',
                                      border: Number(row.quantity) <= 0 ? '1px solid #FECACA' : '1px solid #BBF7D0',
                                      borderRadius: '3px',
                                      backgroundColor: Number(row.quantity) <= 0 ? '#FEE2E2' : '#F0FDF4',
                                      color: Number(row.quantity) <= 0 ? '#DC2626' : '#16A34A',
                                      outline: 'none',
                                    }}
                                    title="Edit Qty (syncs with Product Retail Sales)"
                                  />
                                </TableCell>

                                {/* Estimate Rate */}
                                <TableCell align="right">
                                  <input
                                    type="number"
                                    value={row.estimateRate === 0 ? '' : row.estimateRate}
                                    placeholder="0"
                                    onChange={(e) => handleRateChange(row.code, row.productName, 'estimateRate', e.target.value)}
                                    onClick={(e) => e.stopPropagation()}
                                    style={{
                                      width: '85px',
                                      height: '24px',
                                      textAlign: 'right',
                                      fontSize: '12px',
                                      fontWeight: 700,
                                      padding: '1px 6px',
                                      border: isSelected ? '1px solid #16A34A' : '1px solid #CBD5E1',
                                      borderRadius: '2px',
                                      backgroundColor: '#FFFFFF',
                                      color: '#15803D',
                                      outline: 'none',
                                    }}
                                  />
                                </TableCell>

                                {/* Wholesale Rate */}
                                <TableCell align="right">
                                  <input
                                    type="number"
                                    value={row.wholesaleRate === 0 ? '' : row.wholesaleRate}
                                    placeholder="0"
                                    onChange={(e) => handleRateChange(row.code, row.productName, 'wholesaleRate', e.target.value)}
                                    onClick={(e) => e.stopPropagation()}
                                    style={{
                                      width: '85px',
                                      height: '24px',
                                      textAlign: 'right',
                                      fontSize: '12px',
                                      fontWeight: 700,
                                      padding: '1px 6px',
                                      border: isSelected ? '1px solid #7C3AED' : '1px solid #CBD5E1',
                                      borderRadius: '2px',
                                      backgroundColor: '#FFFFFF',
                                      color: '#6D28D9',
                                      outline: 'none',
                                    }}
                                  />
                                </TableCell>

                                {/* Actions */}
                                <TableCell align="center">
                                  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                                    {/* Edit Button */}
                                    <Button
                                      size="small"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenEditDialog(row);
                                      }}
                                      sx={{
                                        height: '24px',
                                        px: 1,
                                        py: 0,
                                        bgcolor: '#EDF4FB',
                                        border: '1px solid #94A3B8',
                                        color: '#0F172A',
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        textTransform: 'none',
                                        borderRadius: '2px',
                                        '&:hover': { bgcolor: '#D9E4F2' },
                                      }}
                                    >
                                      Edit
                                    </Button>

                                    {/* Delete Button */}
                                    <IconButton
                                      size="small"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteProductRow(row);
                                      }}
                                      sx={{
                                        color: '#DC2626',
                                        bgcolor: '#FEF2F2',
                                        border: '1px solid #FECACA',
                                        borderRadius: '2px',
                                        p: 0.3,
                                        '&:hover': { bgcolor: '#DC2626', color: '#FFFFFF' },
                                      }}
                                    >
                                      <DeleteOutlineRoundedIcon sx={{ fontSize: 14 }} />
                                    </IconButton>
                                  </Box>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Box>

                {/* Helper info */}
                <Box sx={{ textAlign: 'center', pt: 0.5 }}>
                  <Typography sx={{ fontSize: '11px', color: '#64748B' }}>
                    Rates configured for shop: <b>{selectedPriceMap}</b>. Edit rates directly or click <b>Edit</b>, then click <b>Save Rates</b>.
                  </Typography>
                </Box>
              </Box>
          )}
        </Box>
      </Box>

      {/* Add New Shop Dialog (in Step 1) */}
      <Dialog
        open={openAddShopDialog}
        onClose={() => setOpenAddShopDialog(false)}
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: '4px', border: '2px solid #0055EA' } } }}
      >
        <DialogTitle sx={{ py: 1, px: 1.5, fontSize: '13px', fontWeight: 700, background: 'linear-gradient(180deg, #3A83F1 0%, #0855DA 100%)', color: '#FFFFFF' }}>
          Add New Shop / Price Map
        </DialogTitle>
        <DialogContent sx={{ pt: 2, pb: 1, px: 2 }}>
          <Typography sx={{ fontSize: '12px', mb: 1, color: '#334155' }}>
            Enter new shop / price map name:
          </Typography>
          <TextField
            autoFocus
            fullWidth
            size="small"
            placeholder="Shop / PriceMapName"
            value={newShopName}
            onChange={(e) => setNewShopName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirmAddShop();
            }}
            sx={{ '& input': { fontSize: '12.5px', py: 0.8 } }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 1.5, pt: 0.5, bgcolor: '#F8FAFC' }}>
          <Button size="small" onClick={() => setOpenAddShopDialog(false)} sx={{ fontSize: '11px', textTransform: 'none' }}>
            Cancel
          </Button>
          <Button size="small" variant="contained" onClick={handleConfirmAddShop} sx={{ fontSize: '11px', textTransform: 'none', bgcolor: '#0855DA', '&:hover': { bgcolor: '#0045BF' } }}>
            Add Shop
          </Button>
        </DialogActions>
      </Dialog>

      {/* 1. User requirement: Add New Product Dialog in Step 2 */}
      <Dialog
        open={openAddProductDialog}
        onClose={() => setOpenAddProductDialog(false)}
        maxWidth="xs"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: '4px', border: '2px solid #16A34A' } } }}
      >
        <DialogTitle
          sx={{
            py: 1,
            px: 1.5,
            fontSize: '13px',
            fontWeight: 700,
            background: 'linear-gradient(180deg, #22C55E 0%, #16A34A 100%)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>Add New Product to {selectedPriceMap}</span>
          <Chip size="small" label={selectedPriceMap} sx={{ bgcolor: '#FFFFFF', color: '#16A34A', fontWeight: 800, height: '20px' }} />
        </DialogTitle>
        <DialogContent sx={{ pt: 2, pb: 1, px: 2 }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <Box>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                Product Code:
              </Typography>
              <TextField
                size="small"
                fullWidth
                value={newProductCode}
                onChange={(e) => setNewProductCode(e.target.value)}
                sx={{ '& input': { fontSize: '12px', py: 0.6 } }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                Product Name: *
              </Typography>
              <TextField
                autoFocus
                size="small"
                fullWidth
                placeholder={'e.g. 5" Special Flower Pot'}
                value={newProductName}
                onChange={(e) => setNewProductName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmAddProduct();
                }}
                sx={{ '& input': { fontSize: '12.5px', py: 0.6 } }}
              />
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 1 }}>
              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                  Quantity:
                </Typography>
                <TextField
                  type="number"
                  size="small"
                  fullWidth
                  value={newProductQuantity}
                  onChange={(e) => setNewProductQuantity(Math.max(0, Number(e.target.value) || 0))}
                  sx={{ '& input': { fontSize: '12px', py: 0.6, textAlign: 'center' } }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#15803D', mb: 0.3 }}>
                  Estimate Rate (₹): *
                </Typography>
                <TextField
                  type="number"
                  size="small"
                  fullWidth
                  placeholder="0"
                  value={newProductEstimateRate}
                  onChange={(e) => setNewProductEstimateRate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmAddProduct();
                  }}
                  sx={{ '& input': { fontSize: '12.5px', py: 0.6, fontWeight: 700, color: '#16A34A' } }}
                />
              </Box>

              <Box>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#6D28D9', mb: 0.3 }}>
                  Wholesale Rate (₹): *
                </Typography>
                <TextField
                  type="number"
                  size="small"
                  fullWidth
                  placeholder="0"
                  value={newProductWholesaleRate}
                  onChange={(e) => setNewProductWholesaleRate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmAddProduct();
                  }}
                  sx={{ '& input': { fontSize: '12.5px', py: 0.6, fontWeight: 700, color: '#6D28D9' } }}
                />
              </Box>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 1.5, pt: 0.5, bgcolor: '#F8FAFC' }}>
          <Button size="small" onClick={() => setOpenAddProductDialog(false)} sx={{ fontSize: '11px', textTransform: 'none' }}>
            Cancel
          </Button>
          <Button size="small" variant="contained" onClick={handleConfirmAddProduct} sx={{ fontSize: '11px', textTransform: 'none', bgcolor: '#16A34A', '&:hover': { bgcolor: '#15803D' } }}>
            Add Product
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Product Rate Modal Dialog (in Step 2) */}
      <Dialog
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        maxWidth="xs"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '4px',
              border: '2px solid #0055EA',
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            py: 1,
            px: 1.5,
            fontSize: '13px',
            fontWeight: 700,
            background: 'linear-gradient(180deg, #3A83F1 0%, #0855DA 100%)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>Edit Product</span>
          {selectedPriceMap && (
            <Chip
              size="small"
              label={`Shop: ${selectedPriceMap}`}
              sx={{ height: '20px', fontSize: '10px', fontWeight: 800, bgcolor: '#FFFFFF', color: '#0855DA' }}
            />
          )}
        </DialogTitle>

        <DialogContent sx={{ pt: 2, pb: 1, px: 2 }}>
          {editingRow && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mt: 0.5 }}>
              <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 700 }}>
                Product Code #{editingRow.code}
              </Typography>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: 1.2 }}>
                <Box>
                  <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A', mb: 0.5 }}>
                    Product Name:
                  </Typography>
                  <TextField
                    autoFocus
                    fullWidth
                    size="small"
                    value={editNameValue}
                    onChange={(e) => setEditNameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmEditRate();
                    }}
                    slotProps={{
                      input: {
                        sx: {
                          fontSize: '13px',
                          fontWeight: 700,
                          color: '#0F172A',
                        },
                      },
                    }}
                  />
                </Box>

                <Box>
                  <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A', mb: 0.5 }}>
                    Qty:
                  </Typography>
                  <TextField
                    fullWidth
                    type="number"
                    size="small"
                    value={editQtyValue}
                    onChange={(e) => setEditQtyValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmEditRate();
                    }}
                    slotProps={{
                      input: {
                        sx: {
                          fontSize: '13px',
                          fontWeight: 700,
                          color: '#16A34A',
                        },
                      },
                    }}
                  />
                </Box>
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                <Box>
                  <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#15803D', mb: 0.5 }}>
                    Estimate Rate (₹):
                  </Typography>
                  <TextField
                    fullWidth
                    type="number"
                    size="small"
                    value={editEstimateRateValue}
                    onChange={(e) => setEditEstimateRateValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmEditRate();
                    }}
                    slotProps={{
                      input: {
                        sx: {
                          fontSize: '14px',
                          fontWeight: 800,
                          color: '#15803D',
                        },
                      },
                    }}
                  />
                </Box>

                <Box>
                  <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#6D28D9', mb: 0.5 }}>
                    Wholesale Rate (₹):
                  </Typography>
                  <TextField
                    fullWidth
                    type="number"
                    size="small"
                    value={editWholesaleRateValue}
                    onChange={(e) => setEditWholesaleRateValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmEditRate();
                    }}
                    slotProps={{
                      input: {
                        sx: {
                          fontSize: '14px',
                          fontWeight: 800,
                          color: '#6D28D9',
                        },
                      },
                    }}
                  />
                </Box>
              </Box>
            </Box>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 2, pb: 1.5, pt: 0.5, bgcolor: '#F8FAFC' }}>
          <Button
            size="small"
            onClick={() => setEditModalOpen(false)}
            sx={{ fontSize: '11px', textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={handleConfirmEditRate}
            sx={{
              fontSize: '11px',
              textTransform: 'none',
              bgcolor: '#0855DA',
              '&:hover': { bgcolor: '#0045BF' },
            }}
          >
            Save Changes
          </Button>
        </DialogActions>
      </Dialog>

      {/* 2. User requirement: Custom Delete Confirmation Dialog (replacing window.confirm localhost alert) */}
      <Dialog
        open={deleteConfirmDialog.open}
        onClose={() => setDeleteConfirmDialog((prev) => ({ ...prev, open: false }))}
        maxWidth="xs"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '4px',
              border: '2px solid #DC2626',
              boxShadow: '0 8px 24px rgba(220, 38, 38, 0.25)',
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            py: 1,
            px: 1.5,
            fontSize: '13px',
            fontWeight: 700,
            background: 'linear-gradient(180deg, #EF4444 0%, #DC2626 100%)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            gap: 1,
          }}
        >
          <WarningAmberRoundedIcon sx={{ fontSize: 18 }} />
          <span>{deleteConfirmDialog.title}</span>
        </DialogTitle>
        <DialogContent sx={{ pt: 2, pb: 1, px: 2 }}>
          <Typography sx={{ fontSize: '12.5px', color: '#1E293B', fontWeight: 500, my: 1 }}>
            {deleteConfirmDialog.message}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 1.5, pt: 0.5, bgcolor: '#F8FAFC' }}>
          <Button
            size="small"
            onClick={() => setDeleteConfirmDialog((prev) => ({ ...prev, open: false }))}
            sx={{ fontSize: '11px', textTransform: 'none', color: '#64748B' }}
          >
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={deleteConfirmDialog.onConfirm}
            sx={{
              fontSize: '11px',
              textTransform: 'none',
              bgcolor: '#DC2626',
              '&:hover': { bgcolor: '#B91C1C' },
            }}
          >
            Yes, Delete
          </Button>
        </DialogActions>
      </Dialog>

      {/* Bulk Upload Modal (Product Price Map) */}
      <Dialog
        open={bulkUploadOpen}
        onClose={() => !uploading && setBulkUploadOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              border: '1px solid #9BB3CC',
              borderRadius: '4px',
              boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            py: 1,
            px: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CloudUploadRoundedIcon sx={{ color: '#0284C7', fontSize: 20 }} />
            <Typography sx={{ fontSize: '13.5px', fontWeight: 700, color: '#0F172A' }}>
              Bulk Upload — Price Map ({selectedPriceMap || 'All Shops'})
            </Typography>
          </Box>
          <Button
            size="small"
            onClick={handleDownloadSampleExcel}
            startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 14 }} />}
            sx={{
              fontSize: '11px',
              fontWeight: 700,
              textTransform: 'none',
              color: '#0284C7',
              bgcolor: '#E0F2FE',
              '&:hover': { bgcolor: '#BAE6FD' },
            }}
          >
            Download Price Map Excel Template
          </Button>
        </DialogTitle>

        <DialogContent sx={{ p: 2, bgcolor: '#F8FAFC' }}>
          {/* Upload Drop Zone */}
          <Box
            onDragOver={(e: DragEvent) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e: DragEvent) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileChosen(file);
            }}
            sx={{
              border: `2px dashed ${isDragging ? '#0284C7' : '#94A3B8'}`,
              bgcolor: isDragging ? '#E0F2FE' : '#FFFFFF',
              borderRadius: '4px',
              p: 3,
              textAlign: 'center',
              cursor: 'pointer',
              transition: 'all 0.2s',
            }}
          >
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              id="bulk-pricemap-file-input"
              style={{ display: 'none' }}
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                if (file) handleFileChosen(file);
                e.target.value = '';
              }}
            />
            <label htmlFor="bulk-pricemap-file-input" style={{ cursor: 'pointer', display: 'block' }}>
              <CloudUploadRoundedIcon sx={{ fontSize: 36, color: '#0284C7', mb: 1 }} />
              <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                {uploadFileName ? `Selected: ${uploadFileName}` : 'Click here or Drag & Drop Excel/CSV File'}
              </Typography>
              <Typography sx={{ fontSize: '11px', color: '#64748B', mt: 0.5 }}>
                Supports .xlsx, .xls, .csv columns (1-word match supported): S.No, Product Name / Name of the Product, Quantity / Case / Case Content, Estimate Rate, Wholesale Rate
              </Typography>
            </label>
          </Box>

          {/* Preview Table */}
          {previewItems.length > 0 && (
            <Box sx={{ mt: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.8 }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>
                  Parsed Price Map Preview ({previewItems.length} items ready):
                </Typography>
                <Chip
                  label={`Target Shop: ${selectedPriceMap || 'All Maps'}`}
                  size="small"
                  sx={{ bgcolor: '#0284C7', color: '#FFFFFF', fontWeight: 700, fontSize: '11px' }}
                />
              </Box>

              <TableContainer sx={{ maxHeight: '220px', border: '1px solid #CBD5E1', borderRadius: '3px', bgcolor: '#FFFFFF' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                      <TableCell sx={{ fontSize: '11px', fontWeight: 700, width: '50px' }}>ID</TableCell>
                      <TableCell sx={{ fontSize: '11px', fontWeight: 700 }}>Product Name</TableCell>
                      <TableCell align="center" sx={{ fontSize: '11px', fontWeight: 700, width: '70px' }}>Qty</TableCell>
                      <TableCell align="right" sx={{ fontSize: '11px', fontWeight: 700, width: '105px', color: '#15803D' }}>Estimate (₹)</TableCell>
                      <TableCell align="right" sx={{ fontSize: '11px', fontWeight: 700, width: '115px', color: '#7C3AED' }}>Wholesale (₹)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {previewItems.slice(0, 50).map((item, idx) => (
                      <TableRow key={idx} sx={{ '& td': { py: 0.35, fontSize: '11px' } }}>
                        <TableCell sx={{ fontWeight: 700, color: '#1E3A8A' }}>#{item.slNo}</TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{item.name}</TableCell>
                        <TableCell align="center" sx={{ fontWeight: 700 }}>{item.qty}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: '#15803D' }}>₹{item.estimateRate}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: '#7C3AED' }}>₹{item.wholesaleRate}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              {previewItems.length > 50 && (
                <Typography sx={{ fontSize: '11px', color: '#64748B', mt: 0.5, textAlign: 'center' }}>
                  Showing first 50 items of {previewItems.length} total products.
                </Typography>
              )}
            </Box>
          )}

          {/* Update Existing Checkbox */}
          <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
            <Checkbox
              size="small"
              checked={updateExistingMatches}
              onChange={(e) => setUpdateExistingMatches(e.target.checked)}
              sx={{ p: 0.2 }}
            />
            <Typography sx={{ fontSize: '11.5px', color: '#475569' }}>
              Update Qty &amp; Rates for matching existing products (new products are also added to <b>Retail Sales</b>)
            </Typography>
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 2, pb: 1.5, pt: 0.8, bgcolor: '#EDF2F7', borderTop: '1px solid #CBD5E1' }}>
          <Button
            size="small"
            onClick={() => setBulkUploadOpen(false)}
            disabled={uploading}
            sx={{ fontSize: '11.5px', textTransform: 'none', color: '#64748B' }}
          >
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={handleConfirmBulkImport}
            disabled={uploading || previewItems.length === 0}
            sx={{
              fontSize: '11.5px',
              textTransform: 'none',
              fontWeight: 700,
              bgcolor: '#15803D',
              '&:hover': { bgcolor: '#166534' },
            }}
          >
            {uploading ? <CircularProgress size={16} color="inherit" /> : `Import ${previewItems.length || ''} Products`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Toast Feedback */}
      <Snackbar
        open={toast.open}
        autoHideDuration={3000}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
          severity={toast.severity}
          sx={{ width: '100%', fontSize: '12px' }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
