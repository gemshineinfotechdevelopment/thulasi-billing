import { useState, useEffect, useMemo, useCallback, useRef, type FC } from 'react';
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
  CircularProgress,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Snackbar,
  Alert,
  IconButton,
  Tooltip,
  Autocomplete,
  TextField,
} from '@mui/material';
import WarehouseRoundedIcon from '@mui/icons-material/WarehouseRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import * as XLSX from 'xlsx';

import { InventoryApi, type StockMaintenanceRow, type PriceMapRecord } from '../services/api';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';
import { getStoredSettings } from './SettingsPage';
import { triggerBrowserPrint } from '../utils/printUtils';
import { fetchPriceMaps, PRICEMAP_CHANGE_EVENT } from '../utils/priceMapStorage';

type StockLocationMode = 'Godown' | 'Shop';
type StockFilterStatus = 'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
type TransferDirection = 'GODOWN_TO_SHOP' | 'SHOP_TO_GODOWN';

interface TransferDraftItem {
  productId: string;
  productName: string;
  godownAvail: number;
  shopAvail: number;
  pcsPerCase: number;
  casesToTransfer: number;
  pcsToTransfer: number;
  entryMode: 'CASE' | 'PCS' | 'BOTH';
}

const escapeHtml = (str: string): string =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const StockMaintenancePage: FC = () => {
  const [selectedYear, setSelectedYear] = useState<number>(() => getActiveBillingYear() || new Date().getFullYear());
  const [locationMode, setLocationMode] = useState<StockLocationMode>('Godown');
  const [rows, setRows] = useState<StockMaintenanceRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StockFilterStatus>('ALL');

  // Stock Transfer Modal (Godown <-> Shop + Add Product List + Target Master)
  const [transferModalOpen, setTransferModalOpen] = useState<boolean>(false);
  const [transferDirection, setTransferDirection] = useState<TransferDirection>('GODOWN_TO_SHOP');
  const [draftProductId, setDraftProductId] = useState<string>('');
  const [draftCases, setDraftCases] = useState<string>('');
  const [draftPcs, setDraftPcs] = useState<string>('');
  const [transferItems, setTransferItems] = useState<TransferDraftItem[]>([]);
  const [transferMasterTarget, setTransferMasterTarget] = useState<'RETAIL_SALES' | 'PRICE_MAP' | 'BOTH'>('RETAIL_SALES');
  const [selectedPriceMapName, setSelectedPriceMapName] = useState<string>('ALL');
  const [priceMaps, setPriceMaps] = useState<PriceMapRecord[]>([]);
  const [transferring, setTransferring] = useState<boolean>(false);

  const draftProductInputRef = useRef<HTMLInputElement | null>(null);
  const draftCasesInputRef = useRef<HTMLInputElement | null>(null);
  const draftPcsInputRef = useRef<HTMLInputElement | null>(null);

  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' | 'warning' | 'info' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const isGodown = locationMode === 'Godown';
  const unitLabel = isGodown ? 'Case' : 'Pcs';

  const fetchInventory = useCallback(async (yr: number | string = 'ALL') => {
    setLoading(true);
    try {
      const data = await InventoryApi.getSummary(yr);
      setRows(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Failed to fetch inventory summary:', err);
      setToast({
        open: true,
        message: err?.message || 'Failed to load stock data',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInventory('ALL');
    fetchPriceMaps(selectedYear).then((maps) => setPriceMaps(Array.isArray(maps) ? maps : [])).catch(() => {});

    const handleYearChange = (e: any) => {
      if (e?.detail?.year) {
        const nextYr = Number(e.detail.year);
        setSelectedYear(nextYr);
        fetchPriceMaps(nextYr).then((maps) => setPriceMaps(Array.isArray(maps) ? maps : [])).catch(() => {});
      }
      fetchInventory('ALL');
    };
    const handleRefresh = () => {
      fetchInventory('ALL');
      fetchPriceMaps(selectedYear).then((maps) => setPriceMaps(Array.isArray(maps) ? maps : [])).catch(() => {});
    };

    window.addEventListener(YEAR_CHANGE_EVENT, handleYearChange);
    window.addEventListener('thulasi_products_updated', handleRefresh);
    window.addEventListener('thulasi_bill_saved', handleRefresh);
    window.addEventListener(PRICEMAP_CHANGE_EVENT, handleRefresh);
    return () => {
      window.removeEventListener(YEAR_CHANGE_EVENT, handleYearChange);
      window.removeEventListener('thulasi_products_updated', handleRefresh);
      window.removeEventListener('thulasi_bill_saved', handleRefresh);
      window.removeEventListener(PRICEMAP_CHANGE_EVENT, handleRefresh);
    };
  }, [fetchInventory, selectedYear]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.category && r.category.trim()) set.add(r.category.trim());
    });
    return Array.from(set).sort();
  }, [rows]);

  const getActiveQty = (r: StockMaintenanceRow): number =>
    isGodown ? Number(r.godownStock) || 0 : Number(r.shopStock) || 0;

  const filteredRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      if (selectedCategory !== 'ALL' && (r.category || 'General') !== selectedCategory) return false;
      const val = isGodown ? Number(r.godownStock) || 0 : Number(r.shopStock) || 0;
      if (statusFilter === 'IN_STOCK' && val <= 0) return false;
      if (statusFilter === 'LOW_STOCK' && (val <= 0 || val > 5)) return false;
      if (statusFilter === 'OUT_OF_STOCK' && val > 0) return false;

      if (term) {
        const hay = `${r.productName} ${r.category} ${r.sku || ''} ${r.slNo}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [rows, selectedCategory, statusFilter, searchTerm, isGodown]);

  const summary = useMemo(() => {
    let totalStockUnits = 0;
    let inStockCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    rows.forEach((r) => {
      const val = isGodown ? Number(r.godownStock) || 0 : Number(r.shopStock) || 0;
      totalStockUnits += val;
      if (val <= 0) outOfStockCount += 1;
      else {
        inStockCount += 1;
        if (val <= 5) lowStockCount += 1;
      }
    });

    return {
      totalProducts: rows.length,
      totalStockUnits: Math.round(totalStockUnits * 100) / 100,
      inStockCount,
      lowStockCount,
      outOfStockCount,
    };
  }, [rows, isGodown]);

  const handleInlineStockCommit = async (row: StockMaintenanceRow, rawVal: string) => {
    const nextVal = Math.max(0, parseFloat(rawVal) || 0);
    const currentVal = getActiveQty(row);
    if (nextVal === currentVal) return;

    try {
      const updated = await InventoryApi.updateStock({
        productId: row.productId,
        productName: row.productName,
        location: locationMode,
        stockValue: nextVal,
      });

      setRows((prev) =>
        prev.map((item) =>
          item.productId === row.productId
            ? {
                ...item,
                godownStock: updated.godownStock,
                shopStock: updated.shopStock,
                totalStock: updated.totalStock,
              }
            : item
        )
      );
      window.dispatchEvent(new Event('thulasi_products_updated'));
      setToast({
        open: true,
        message: `${row.productName} — ${locationMode} stock updated to ${nextVal} ${unitLabel}`,
        severity: nextVal === 0 ? 'warning' : 'success',
      });
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to update stock value',
        severity: 'error',
      });
    }
  };

  const draftProduct = useMemo(
    () => rows.find((r) => r.productId === draftProductId) || null,
    [rows, draftProductId]
  );

  const sortedTransferProductOptions = useMemo(() => {
    return [...rows].sort((a, b) => {
      const stockDiff =
        transferDirection === 'GODOWN_TO_SHOP'
          ? (b.godownStock || 0) - (a.godownStock || 0)
          : (b.shopStock || 0) - (a.shopStock || 0);
      if (stockDiff !== 0) return stockDiff;
      return (a.productName || '').localeCompare(b.productName || '');
    });
  }, [rows, transferDirection]);

  const handleOpenTransferModal = (row?: StockMaintenanceRow, defaultDir?: TransferDirection) => {
    const dir: TransferDirection =
      defaultDir || (locationMode === 'Shop' && row ? 'SHOP_TO_GODOWN' : 'GODOWN_TO_SHOP');
    setTransferDirection(dir);
    const chosen = row || null;
    setDraftProductId(chosen?.productId || '');
    if (dir === 'GODOWN_TO_SHOP') {
      setDraftCases('');
      setDraftPcs('');
    } else {
      setDraftCases('1');
      setDraftPcs(chosen ? String(chosen.pcs && chosen.pcs > 0 ? chosen.pcs : 1) : '1');
    }
    setTransferItems([]);
    setTransferMasterTarget('RETAIL_SALES');
    setSelectedPriceMapName('ALL');
    fetchPriceMaps(selectedYear).then((maps) => setPriceMaps(Array.isArray(maps) ? maps : [])).catch(() => {});
    setTransferModalOpen(true);
  };

  const handleSwitchTransferDirection = (nextDir: TransferDirection) => {
    if (nextDir === transferDirection) return;
    setTransferDirection(nextDir);
    setDraftProductId('');
    setDraftCases(nextDir === 'GODOWN_TO_SHOP' ? '' : '1');
    setDraftPcs(nextDir === 'GODOWN_TO_SHOP' ? '' : '1');
    setTransferItems([]);
  };

  const handleSelectDraftProduct = (chosen: StockMaintenanceRow | null) => {
    if (!chosen) {
      setDraftProductId('');
      setDraftCases(transferDirection === 'GODOWN_TO_SHOP' ? '' : '1');
      setDraftPcs(transferDirection === 'GODOWN_TO_SHOP' ? '' : '1');
      return;
    }
    setDraftProductId(chosen.productId);
    if (transferDirection === 'GODOWN_TO_SHOP') {
      setDraftCases('');
      setDraftPcs('');
    } else {
      setDraftCases('1');
      setDraftPcs(String(chosen.pcs && chosen.pcs > 0 ? chosen.pcs : 1));
    }
  };

  const handleDraftCasesChange = (val: string) => {
    setDraftCases(val);
    if (transferDirection === 'GODOWN_TO_SHOP' && val.trim() !== '') {
      setDraftPcs('');
    }
  };

  const handleDraftPcsChange = (val: string) => {
    setDraftPcs(val);
    if (transferDirection === 'GODOWN_TO_SHOP' && val.trim() !== '') {
      setDraftCases('');
    }
  };

  const handleAddDraftProduct = () => {
    if (!draftProduct) {
      setToast({ open: true, message: 'Please select a product to add.', severity: 'warning' });
      return;
    }
    const casesNum = Math.max(0, parseFloat(draftCases) || 0);
    const pcsNum = Math.max(0, parseFloat(draftPcs) || 0);
    const pcsMult = draftProduct.pcs && draftProduct.pcs > 0 ? draftProduct.pcs : 1;

    if (transferDirection === 'GODOWN_TO_SHOP') {
      if (casesNum <= 0 && pcsNum <= 0) {
        setToast({ open: true, message: 'Enter either Cases (Godown) or No. of Pcs (Shop) greater than 0.', severity: 'warning' });
        return;
      }
    } else if (casesNum <= 0 || pcsNum <= 0) {
      setToast({ open: true, message: 'Enter valid Cases and Pcs (greater than 0).', severity: 'warning' });
      return;
    }

    const existingAddedCases =
      transferItems.find((it) => it.productId === draftProduct.productId)?.casesToTransfer || 0;
    const existingAddedPcs =
      transferItems.find((it) => it.productId === draftProduct.productId)?.pcsToTransfer || 0;

    if (
      transferDirection === 'GODOWN_TO_SHOP' &&
      casesNum > 0 &&
      casesNum + existingAddedCases > (Number(draftProduct.godownStock) || 0)
    ) {
      setToast({
        open: true,
        message: `Only ${draftProduct.godownStock} Case(s) available in Godown for "${draftProduct.productName}".`,
        severity: 'warning',
      });
      return;
    }

    if (
      transferDirection === 'SHOP_TO_GODOWN' &&
      pcsNum + existingAddedPcs > (Number(draftProduct.shopStock) || 0)
    ) {
      setToast({
        open: true,
        message: `Only ${draftProduct.shopStock} Pcs available in Shop for "${draftProduct.productName}".`,
        severity: 'warning',
      });
      return;
    }

    const mode: 'CASE' | 'PCS' | 'BOTH' =
      transferDirection === 'GODOWN_TO_SHOP' ? (casesNum > 0 ? 'CASE' : 'PCS') : 'BOTH';

    setTransferItems((prev) => {
      const idx = prev.findIndex((it) => it.productId === draftProduct.productId);
      if (idx !== -1) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          casesToTransfer: Math.round((updated[idx].casesToTransfer + casesNum) * 100) / 100,
          pcsToTransfer: Math.round((updated[idx].pcsToTransfer + pcsNum) * 100) / 100,
          entryMode: updated[idx].entryMode === mode ? mode : 'BOTH',
        };
        return updated;
      }
      return [
        ...prev,
        {
          productId: draftProduct.productId,
          productName: draftProduct.productName,
          godownAvail: Number(draftProduct.godownStock) || 0,
          shopAvail: Number(draftProduct.shopStock) || 0,
          pcsPerCase: pcsMult,
          casesToTransfer: casesNum,
          pcsToTransfer: pcsNum,
          entryMode: mode,
        },
      ];
    });

    setDraftProductId('');
    setDraftCases(transferDirection === 'GODOWN_TO_SHOP' ? '' : '1');
    setDraftPcs(transferDirection === 'GODOWN_TO_SHOP' ? '' : '1');
    setTimeout(() => draftProductInputRef.current?.focus(), 40);
  };

  const handleUpdateTransferItemRow = (
    productId: string,
    field: 'casesToTransfer' | 'pcsToTransfer',
    rawVal: string
  ) => {
    const val = Math.max(0, parseFloat(rawVal) || 0);
    setTransferItems((prev) =>
      prev.map((it) => (it.productId === productId ? { ...it, [field]: val } : it))
    );
  };

  const handleRemoveTransferItemRow = (productId: string) => {
    setTransferItems((prev) => prev.filter((it) => it.productId !== productId));
  };

  const handleConfirmTransfer = async () => {
    // Allow direct transfer if user filled draft bar without clicking "+ Add Product"
    let itemsToSubmit: TransferDraftItem[] = [...transferItems];
    if (itemsToSubmit.length === 0 && draftProduct) {
      const casesNum = Math.max(0, parseFloat(draftCases) || 0);
      const pcsNum = Math.max(0, parseFloat(draftPcs) || 0);
      const pcsMult = draftProduct.pcs && draftProduct.pcs > 0 ? draftProduct.pcs : 1;
      const canSubmitDraft =
        transferDirection === 'GODOWN_TO_SHOP' ? casesNum > 0 || pcsNum > 0 : casesNum > 0 && pcsNum > 0;
      if (canSubmitDraft) {
        itemsToSubmit = [
          {
            productId: draftProduct.productId,
            productName: draftProduct.productName,
            godownAvail: Number(draftProduct.godownStock) || 0,
            shopAvail: Number(draftProduct.shopStock) || 0,
            pcsPerCase: pcsMult,
            casesToTransfer: casesNum,
            pcsToTransfer: pcsNum,
            entryMode: transferDirection === 'GODOWN_TO_SHOP' ? (casesNum > 0 ? 'CASE' : 'PCS') : 'BOTH',
          },
        ];
      }
    }

    if (itemsToSubmit.length === 0) {
      setToast({
        open: true,
        message: 'Add at least one product to transfer.',
        severity: 'warning',
      });
      return;
    }

    for (const item of itemsToSubmit) {
      if (transferDirection === 'GODOWN_TO_SHOP') {
        if (item.casesToTransfer <= 0 && item.pcsToTransfer <= 0) {
          setToast({
            open: true,
            message: `Enter Cases or Pcs greater than 0 for "${item.productName}".`,
            severity: 'warning',
          });
          return;
        }
        if (item.casesToTransfer > item.godownAvail) {
          setToast({
            open: true,
            message: `Only ${item.godownAvail} Case(s) available in Godown for "${item.productName}".`,
            severity: 'warning',
          });
          return;
        }
      } else {
        if (item.casesToTransfer <= 0 || item.pcsToTransfer <= 0) {
          setToast({
            open: true,
            message: `Cases and Pcs must be greater than 0 for "${item.productName}".`,
            severity: 'warning',
          });
          return;
        }
        if (item.pcsToTransfer > item.shopAvail) {
          setToast({
            open: true,
            message: `Only ${item.shopAvail} Pcs available in Shop for "${item.productName}".`,
            severity: 'warning',
          });
          return;
        }
      }
    }

    setTransferring(true);
    try {
      await InventoryApi.transferStock({
        direction: transferDirection,
        updateTarget: transferDirection === 'GODOWN_TO_SHOP' ? transferMasterTarget : 'NONE',
        targetPriceMapName: selectedPriceMapName,
        year: selectedYear,
        items: itemsToSubmit.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          casesToTransfer: it.casesToTransfer,
          pcsToTransfer: it.pcsToTransfer,
          pcsPerCase: it.pcsPerCase,
        })),
      });

      setTransferModalOpen(false);
      await fetchInventory('ALL');
      await fetchPriceMaps(selectedYear).catch(() => {});
      window.dispatchEvent(new Event('thulasi_products_updated'));
      window.dispatchEvent(new Event(PRICEMAP_CHANGE_EVENT));

      const totalCases = itemsToSubmit.reduce((s, it) => s + it.casesToTransfer, 0);
      const totalPcs = itemsToSubmit.reduce(
        (s, it) => s + (it.pcsToTransfer > 0 ? it.pcsToTransfer : it.casesToTransfer * it.pcsPerCase),
        0
      );
      const targetDesc =
        transferMasterTarget === 'RETAIL_SALES'
          ? 'Product - Retail Sales'
          : transferMasterTarget === 'PRICE_MAP'
          ? `Product - Wholesale (${selectedPriceMapName === 'ALL' ? 'All Maps' : selectedPriceMapName})`
          : `Retail Sales & Product - Wholesale (${selectedPriceMapName === 'ALL' ? 'All Maps' : selectedPriceMapName})`;

      setToast({
        open: true,
        message:
          transferDirection === 'GODOWN_TO_SHOP'
            ? `Moved ${itemsToSubmit.length} product(s) (${totalCases} Case / ${totalPcs} Pcs) to Shop & updated ${targetDesc}!`
            : `Moved ${itemsToSubmit.length} product(s) (${totalPcs} Pcs → ${totalCases} Case) from Shop to Godown!`,
        severity: 'success',
      });
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to transfer stock',
        severity: 'error',
      });
    } finally {
      setTransferring(false);
    }
  };

  const handleExportExcel = () => {
    const data = filteredRows.map((r, i) => ({
      'S.No': i + 1,
      Code: r.slNo || r.sku || i + 1,
      'Product Name': r.productName,
      Category: r.category || 'General',
      ...(isGodown
        ? { 'Godown Stock (Case)': r.godownStock, Unit: 'Case' }
        : { 'Shop Stock (Pcs)': r.shopStock, Unit: 'Pcs' }),
      Status: getActiveQty(r) <= 0 ? 'Out of Stock' : getActiveQty(r) <= 5 ? 'Low Stock' : 'In Stock',
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${locationMode}_Stock`);
    XLSX.writeFile(wb, `Thulasi_${locationMode}_Stock_${unitLabel}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handlePrintStock = () => {
    const settings = getStoredSettings();
    const compName = (settings.companyName || 'THULASI CRACKERS').toUpperCase();
    const todayStr = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');

    const rowsHtml = filteredRows
      .map((r, i) => {
        const val = getActiveQty(r);
        const statusText = val <= 0 ? 'Out of Stock' : val <= 5 ? 'Low Stock' : 'In Stock';
        const statusColor = val <= 0 ? '#DC2626' : val <= 5 ? '#D97706' : '#15803D';
        return `
          <tr>
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center; font-weight:700;">#${escapeHtml(String(r.slNo || i + 1))}</td>
            <td style="font-weight:700;">${escapeHtml(r.productName)}</td>
            <td>${escapeHtml(r.category || 'General')}</td>
            <td style="text-align:right; font-weight:800; color:#1E40AF;">${val} ${unitLabel}</td>
            <td style="text-align:center; font-weight:700; color:${statusColor};">${statusText}</td>
          </tr>
        `;
      })
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Stock Maintenance (${locationMode} - ${unitLabel})</title>
  <style>
    @page { size: A4 portrait; margin: 10mm 8mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, sans-serif; color: #0F172A; font-size: 11px; margin: 0 auto; max-width: 794px; padding: 8px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0F172A; padding-bottom: 6px; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #94A3B8; padding: 5px 6px; }
    th { background: #E2E8F0; font-weight: 800; text-align: left; }
    .tot td { background: #F1F5F9; font-weight: 800; border-top: 2px solid #0F172A; }
    @media print { body { max-width: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="font-size:19px; font-weight:900; color:#1E40AF;">${escapeHtml(compName)}</div>
      <div style="font-size:13px; font-weight:800; margin-top:2px;">STOCK MAINTENANCE — ${locationMode.toUpperCase()} (${unitLabel.toUpperCase()})</div>
    </div>
    <div style="text-align:right; font-weight:700;">
      <div>Date: ${todayStr}</div>
      <div>Items: ${filteredRows.length} | Total: ${filteredRows.reduce((s, r) => s + getActiveQty(r), 0)} ${unitLabel}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="text-align:center; width:36px;">S.No</th>
        <th style="text-align:center; width:65px;">Code</th>
        <th>Product Name</th>
        <th style="width:130px;">Category</th>
        <th style="text-align:right; width:125px;">${locationMode} Stock (${unitLabel})</th>
        <th style="text-align:center; width:95px;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="6" style="text-align:center; padding:18px;">No stock records found.</td></tr>'}
    </tbody>
    <tfoot>
      <tr class="tot">
        <td colspan="4" style="text-align:right;">TOTAL (${filteredRows.length} Products):</td>
        <td style="text-align:right; color:#1E40AF;">${filteredRows.reduce((s, r) => s + getActiveQty(r), 0)} ${unitLabel}</td>
        <td></td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;

    triggerBrowserPrint(html);
  };

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      <Paper
        elevation={0}
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #9BB3CC',
          borderRadius: '4px',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)',
          overflow: 'hidden',
        }}
      >
        {/* Top Window Bar with Godown (Case) / Shop (Pcs) Switcher */}
        <Box
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            px: 2,
            py: 1,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.2,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            {isGodown ? (
              <WarehouseRoundedIcon sx={{ fontSize: 20, color: '#1E40AF' }} />
            ) : (
              <StorefrontRoundedIcon sx={{ fontSize: 20, color: '#741748' }} />
            )}
            <Typography sx={{ fontSize: '14.5px', fontWeight: 800, color: '#0F172A' }}>
              Stock Maintenance — {selectedYear}
            </Typography>
            <Chip
              size="small"
              label={isGodown ? 'Godown Mode (Case)' : 'Shop Mode (Pcs)'}
              sx={{
                bgcolor: isGodown ? '#1E40AF' : '#741748',
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: '11px',
                height: '22px',
              }}
            />
          </Box>

          {/* Prominent Godown / Shop Option Toggle */}
          <Box
            sx={{
              display: 'inline-flex',
              bgcolor: '#FFFFFF',
              border: '1.5px solid #94A3B8',
              borderRadius: '6px',
              p: 0.35,
              gap: 0.5,
            }}
          >
            <Button
              size="small"
              startIcon={<WarehouseRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={() => setLocationMode('Godown')}
              sx={{
                height: '30px',
                px: 1.8,
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'none',
                borderRadius: '4px',
                bgcolor: isGodown ? '#1E40AF' : 'transparent',
                color: isGodown ? '#FFFFFF' : '#334155',
                '&:hover': { bgcolor: isGodown ? '#1E3A8A' : '#EFF6FF' },
              }}
            >
              Godown (Case)
            </Button>
            <Button
              size="small"
              startIcon={<StorefrontRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={() => setLocationMode('Shop')}
              sx={{
                height: '30px',
                px: 1.8,
                fontSize: '12px',
                fontWeight: 800,
                textTransform: 'none',
                borderRadius: '4px',
                bgcolor: !isGodown ? '#741748' : 'transparent',
                color: !isGodown ? '#FFFFFF' : '#334155',
                '&:hover': { bgcolor: !isGodown ? '#580e34' : '#FDF2F8' },
              }}
            >
              Shop (Pcs)
            </Button>
          </Box>
        </Box>

        <Box sx={{ p: { xs: 1.2, sm: 1.8 }, bgcolor: '#F0F5FA', display: 'flex', flexDirection: 'column', gap: 1.4 }}>
          {/* Summary KPI Row */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
              gap: 1.2,
            }}
          >
            <Box
              onClick={() => setStatusFilter('ALL')}
              sx={{
                bgcolor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderLeft: '4px solid #1E40AF',
                borderRadius: '4px',
                p: 1.2,
                cursor: 'pointer',
              }}
            >
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                Total Products
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#1E3A8A', mt: 0.2 }}>
                {summary.totalProducts}
              </Typography>
            </Box>

            <Box
              sx={{
                bgcolor: '#FFFFFF',
                border: `1px solid ${isGodown ? '#93C5FD' : '#FBCFE8'}`,
                borderLeft: `4px solid ${isGodown ? '#1E40AF' : '#741748'}`,
                borderRadius: '4px',
                p: 1.2,
              }}
            >
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                {isGodown ? 'Total Godown Stock (Cases)' : 'Total Shop Stock (Pcs)'}
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: isGodown ? '#1E40AF' : '#741748', mt: 0.2 }}>
                {summary.totalStockUnits.toLocaleString('en-IN')} {unitLabel}
              </Typography>
            </Box>

            <Box
              onClick={() => setStatusFilter('IN_STOCK')}
              sx={{
                bgcolor: statusFilter === 'IN_STOCK' ? '#ECFDF5' : '#FFFFFF',
                border: `1px solid ${statusFilter === 'IN_STOCK' ? '#15803D' : '#86EFAC'}`,
                borderLeft: '4px solid #15803D',
                borderRadius: '4px',
                p: 1.2,
                cursor: 'pointer',
              }}
            >
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#15803D', textTransform: 'uppercase' }}>
                In Stock ({unitLabel} &gt; 0)
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#15803D', mt: 0.2 }}>
                {summary.inStockCount} Products
              </Typography>
            </Box>

            <Box
              onClick={() => setStatusFilter('OUT_OF_STOCK')}
              sx={{
                bgcolor: statusFilter === 'OUT_OF_STOCK' ? '#FEF2F2' : '#FFFFFF',
                border: `1px solid ${statusFilter === 'OUT_OF_STOCK' ? '#DC2626' : '#FCA5A5'}`,
                borderLeft: '4px solid #DC2626',
                borderRadius: '4px',
                p: 1.2,
                cursor: 'pointer',
              }}
            >
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#DC2626', textTransform: 'uppercase' }}>
                Out of Stock (0 {unitLabel})
              </Typography>
              <Typography sx={{ fontSize: '19px', fontWeight: 900, color: '#DC2626', mt: 0.2 }}>
                {summary.outOfStockCount} Products
              </Typography>
            </Box>
          </Box>

          {/* Controls Bar */}
          <Box
            sx={{
              bgcolor: '#FFFFFF',
              border: '1px solid #B0C4DE',
              borderRadius: '4px',
              p: 1,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, flex: 1 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  bgcolor: '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  borderRadius: '4px',
                  px: 1,
                  height: '30px',
                  minWidth: '220px',
                  flex: 1,
                  maxWidth: '300px',
                }}
              >
                <SearchRoundedIcon sx={{ fontSize: 16, color: '#64748B', mr: 0.5 }} />
                <input
                  type="text"
                  placeholder={`Search product in ${locationMode}...`}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '12px' }}
                />
              </Box>

              <select
                className="erp-input"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                style={{ height: '30px', fontSize: '12px', fontWeight: 600 }}
              >
                <option value="ALL">All Categories ({categories.length})</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <Box sx={{ display: 'inline-flex', gap: 0.5, flexWrap: 'wrap' }}>
                {(
                  [
                    { id: 'ALL', label: 'All', color: '#1E3A8A', bg: '#EFF6FF' },
                    { id: 'IN_STOCK', label: 'In Stock', color: '#15803D', bg: '#DCFCE7' },
                    { id: 'LOW_STOCK', label: 'Low (≤5)', color: '#B45309', bg: '#FEF3C7' },
                    { id: 'OUT_OF_STOCK', label: 'Out of Stock', color: '#DC2626', bg: '#FEE2E2' },
                  ] as const
                ).map((pill) => {
                  const active = statusFilter === pill.id;
                  return (
                    <Button
                      key={pill.id}
                      size="small"
                      onClick={() => setStatusFilter(pill.id)}
                      sx={{
                        height: '28px',
                        px: 1.1,
                        fontSize: '11px',
                        fontWeight: 800,
                        textTransform: 'none',
                        bgcolor: active ? pill.color : pill.bg,
                        color: active ? '#FFFFFF' : pill.color,
                        border: `1px solid ${pill.color}`,
                      }}
                    >
                      {pill.label}
                    </Button>
                  );
                })}
              </Box>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant="contained"
                startIcon={<SwapHorizRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={() => handleOpenTransferModal()}
                sx={{
                  height: '28px',
                  bgcolor: '#741748',
                  color: '#FFFFFF',
                  fontSize: '11.5px',
                  fontWeight: 800,
                  textTransform: 'none',
                  px: 1.5,
                  '&:hover': { bgcolor: '#580e34' },
                }}
              >
                Stock Transfer
              </Button>
              <Button
                size="small"
                startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 15 }} />}
                onClick={handleExportExcel}
                sx={{
                  height: '28px',
                  bgcolor: '#F0FDF4',
                  border: '1px solid #86EFAC',
                  color: '#15803D',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  textTransform: 'none',
                }}
              >
                Export Excel ({unitLabel})
              </Button>
              <Button
                size="small"
                startIcon={<PrintOutlinedIcon sx={{ fontSize: 15 }} />}
                onClick={handlePrintStock}
                sx={{
                  height: '28px',
                  bgcolor: '#EDF4FB',
                  border: '1px solid #94A3B8',
                  color: '#0F172A',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  textTransform: 'none',
                }}
              >
                Print ({unitLabel})
              </Button>
              <Tooltip title="Refresh Stock">
                <IconButton size="small" onClick={() => fetchInventory('ALL')} sx={{ color: '#1E3A8A' }}>
                  <RefreshRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            </Box>
          </Box>

          {/* Main Stock Table */}
          <Paper elevation={0} sx={{ border: '1px solid #B0C4DE', borderRadius: '4px', overflow: 'hidden' }}>
            <TableContainer sx={{ maxHeight: 'calc(100vh - 330px)', minHeight: '320px' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '12px', width: '52px', textAlign: 'center' }}>
                      S.No
                    </TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '12px', width: '75px', textAlign: 'center' }}>
                      Code
                    </TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '12px' }}>
                      Product Name
                    </TableCell>
                    <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '12px', width: '160px' }}>
                      Category
                    </TableCell>
                    <TableCell
                      align="center"
                      sx={{
                        bgcolor: '#DCE7F5',
                        fontWeight: 800,
                        fontSize: '12px',
                        width: '175px',
                        color: isGodown ? '#1E40AF' : '#741748',
                      }}
                    >
                      {isGodown ? 'Godown Stock (Case)' : 'Shop Stock (Pcs)'}
                    </TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '12px', width: '80px' }}>
                      Unit
                    </TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '12px', width: '120px' }}>
                      Status
                    </TableCell>
                    <TableCell align="center" sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '12px', width: '155px' }}>
                      Actions
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                        <CircularProgress size={26} sx={{ color: '#1E40AF' }} />
                      </TableCell>
                    </TableRow>
                  ) : filteredRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 5, color: '#64748B', fontSize: '12.5px' }}>
                        No products match the selected filter in {locationMode}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredRows.map((row, idx) => {
                      const val = getActiveQty(row);
                      const isOut = val <= 0;
                      const isLow = val > 0 && val <= 5;
                      return (
                        <TableRow
                          key={row.productId || idx}
                          sx={{
                            bgcolor: isOut ? '#FFF5F5' : '#FFFFFF',
                            '&:hover': { bgcolor: '#F1F7FD' },
                          }}
                        >
                          <TableCell align="center" sx={{ fontSize: '12px', fontWeight: 700, color: '#64748B' }}>
                            {idx + 1}
                          </TableCell>
                          <TableCell align="center" sx={{ fontSize: '12px', fontWeight: 800, color: '#1E40AF' }}>
                            #{row.slNo || idx + 1}
                          </TableCell>
                          <TableCell sx={{ fontSize: '12.5px', fontWeight: 700, color: isOut ? '#991B1B' : '#0F172A' }}>
                            {row.productName}
                          </TableCell>
                          <TableCell sx={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
                            {row.category || 'General'}
                          </TableCell>
                          <TableCell align="center">
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
                              <input
                                type="number"
                                min="0"
                                step="1"
                                defaultValue={val}
                                key={`${locationMode}-${row.productId}-${val}`}
                                onBlur={(e) => handleInlineStockCommit(row, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    (e.target as HTMLElement).blur();
                                  }
                                }}
                                style={{
                                  width: '74px',
                                  height: '26px',
                                  textAlign: 'center',
                                  fontSize: '12.5px',
                                  fontWeight: 800,
                                  color: isOut ? '#DC2626' : isGodown ? '#1E40AF' : '#741748',
                                  backgroundColor: isOut ? '#FEE2E2' : isGodown ? '#EFF6FF' : '#FDF2F8',
                                  border: `1px solid ${isOut ? '#FECACA' : isGodown ? '#93C5FD' : '#FBCFE8'}`,
                                  borderRadius: '4px',
                                  outline: 'none',
                                }}
                                title={`Edit ${locationMode} stock (${unitLabel})`}
                              />
                              <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#475569' }}>
                                {unitLabel}
                              </Typography>
                            </Box>
                          </TableCell>
                          <TableCell align="center">
                            <Chip
                              size="small"
                              label={unitLabel}
                              sx={{
                                height: '20px',
                                fontSize: '11px',
                                fontWeight: 800,
                                bgcolor: isGodown ? '#DBEAFE' : '#FCE7F3',
                                color: isGodown ? '#1E40AF' : '#741748',
                              }}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <Chip
                              size="small"
                              label={isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                              sx={{
                                height: '22px',
                                fontSize: '11px',
                                fontWeight: 800,
                                bgcolor: isOut ? '#FEE2E2' : isLow ? '#FEF3C7' : '#DCFCE7',
                                color: isOut ? '#DC2626' : isLow ? '#B45309' : '#15803D',
                                border: `1px solid ${isOut ? '#FCA5A5' : isLow ? '#FCD34D' : '#86EFAC'}`,
                              }}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<SwapHorizRoundedIcon sx={{ fontSize: 14 }} />}
                              disabled={isGodown ? row.godownStock <= 0 : row.shopStock <= 0}
                              onClick={() =>
                                handleOpenTransferModal(
                                  row,
                                  isGodown ? 'GODOWN_TO_SHOP' : 'SHOP_TO_GODOWN'
                                )
                              }
                              sx={{
                                height: '24px',
                                fontSize: '11px',
                                fontWeight: 700,
                                textTransform: 'none',
                                px: 1,
                                borderColor: isGodown ? '#0284C7' : '#741748',
                                color: isGodown ? '#0284C7' : '#741748',
                                '&:hover': {
                                  bgcolor: isGodown ? '#E0F2FE' : '#FDF2F8',
                                  borderColor: isGodown ? '#0369A1' : '#580e34',
                                },
                              }}
                            >
                              {isGodown ? 'Move to Shop' : 'Move to Godown'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Box>
      </Paper>

      {/* Stock Transfer Modal: Transfer To (Shop / Godown) -> Add Products -> Target Master */}
      <Dialog
        open={transferModalOpen}
        onClose={() => !transferring && setTransferModalOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle
          sx={{
            bgcolor: '#E6F0FA',
            borderBottom: '1px solid #A8C2DC',
            py: 1.1,
            px: 2,
            fontSize: '14.5px',
            fontWeight: 800,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <SwapHorizRoundedIcon sx={{ fontSize: 20, color: '#741748' }} />
            <span>Stock Transfer</span>
          </Box>
          <Chip
            size="small"
            label={
              transferDirection === 'GODOWN_TO_SHOP'
                ? 'Godown (Case) → Shop (Pcs)'
                : 'Shop (Pcs) → Godown (Case)'
            }
            sx={{
              bgcolor: transferDirection === 'GODOWN_TO_SHOP' ? '#741748' : '#1E40AF',
              color: '#FFFFFF',
              fontWeight: 800,
              fontSize: '11px',
              height: '22px',
            }}
          />
        </DialogTitle>

        <DialogContent sx={{ pt: 1.8, pb: 1.5, px: 2 }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mt: 0.4 }}>
            {/* Step 1: Transfer To (Godown or Shop) */}
            <Box
              sx={{
                p: 1.2,
                bgcolor: '#F8FAFC',
                border: '1px solid #CBD5E1',
                borderRadius: '6px',
              }}
            >
              <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A', mb: 0.8 }}>
                1. Transfer To: *
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}>
                <Box
                  onClick={() => handleSwitchTransferDirection('GODOWN_TO_SHOP')}
                  sx={{
                    p: 1,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    bgcolor: transferDirection === 'GODOWN_TO_SHOP' ? '#FDF2F8' : '#FFFFFF',
                    border: `2px solid ${transferDirection === 'GODOWN_TO_SHOP' ? '#741748' : '#CBD5E1'}`,
                  }}
                >
                  <StorefrontRoundedIcon
                    sx={{ fontSize: 22, color: transferDirection === 'GODOWN_TO_SHOP' ? '#741748' : '#64748B' }}
                  />
                  <Box>
                    <Typography
                      sx={{
                        fontSize: '12.5px',
                        fontWeight: 800,
                        color: transferDirection === 'GODOWN_TO_SHOP' ? '#741748' : '#0F172A',
                      }}
                    >
                      Transfer to Shop (Godown → Shop)
                    </Typography>
                    <Typography sx={{ fontSize: '11px', color: '#64748B' }}>
                      Deduct Cases from Godown & add Pcs to Shop
                    </Typography>
                  </Box>
                </Box>

                <Box
                  onClick={() => handleSwitchTransferDirection('SHOP_TO_GODOWN')}
                  sx={{
                    p: 1,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    bgcolor: transferDirection === 'SHOP_TO_GODOWN' ? '#EFF6FF' : '#FFFFFF',
                    border: `2px solid ${transferDirection === 'SHOP_TO_GODOWN' ? '#1E40AF' : '#CBD5E1'}`,
                  }}
                >
                  <WarehouseRoundedIcon
                    sx={{ fontSize: 22, color: transferDirection === 'SHOP_TO_GODOWN' ? '#1E40AF' : '#64748B' }}
                  />
                  <Box>
                    <Typography
                      sx={{
                        fontSize: '12.5px',
                        fontWeight: 800,
                        color: transferDirection === 'SHOP_TO_GODOWN' ? '#1E40AF' : '#0F172A',
                      }}
                    >
                      Transfer to Godown (Shop → Godown)
                    </Typography>
                    <Typography sx={{ fontSize: '11px', color: '#64748B' }}>
                      Deduct Pcs from Shop & add Cases to Godown
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </Box>

            {/* Step 2: Add Product Entry Row */}
            <Box
              sx={{
                p: 1.2,
                bgcolor: transferDirection === 'GODOWN_TO_SHOP' ? '#FFF8FA' : '#F4F8FF',
                border: `1px solid ${transferDirection === 'GODOWN_TO_SHOP' ? '#F3C6D7' : '#BFDBFE'}`,
                borderRadius: '6px',
              }}
            >
              <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A', mb: 0.8 }}>
                2. Add Product ({transferDirection === 'GODOWN_TO_SHOP' ? 'Godown → Shop' : 'Shop → Godown'})
              </Typography>

              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: '2.4fr 1fr 1fr auto' },
                  gap: 1,
                  alignItems: 'end',
                }}
              >
                {/* Product Autocomplete */}
                <Box>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155', mb: 0.3 }}>
                    Select Product *
                  </Typography>
                  <Autocomplete
                    size="small"
                    options={sortedTransferProductOptions}
                    value={draftProduct}
                    onChange={(_, val) => {
                      handleSelectDraftProduct(val);
                      if (val) {
                        setTimeout(() => {
                          if (transferDirection === 'GODOWN_TO_SHOP') {
                            draftCasesInputRef.current?.focus();
                            draftCasesInputRef.current?.select();
                          } else {
                            draftPcsInputRef.current?.focus();
                            draftPcsInputRef.current?.select();
                          }
                        }, 30);
                      }
                    }}
                    getOptionLabel={(opt) => opt.productName || ''}
                    renderOption={(props, opt) => (
                      <li {...props} key={opt.productId}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 1 }}>
                          <Typography sx={{ fontSize: '12px', fontWeight: 700 }}>{opt.productName}</Typography>
                          <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                            Godown: {opt.godownStock} Case | Shop: {opt.shopStock} Pcs
                          </Typography>
                        </Box>
                      </li>
                    )}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        inputRef={draftProductInputRef}
                        placeholder="Search & select product..."
                        sx={{
                          bgcolor: '#FFFFFF',
                          '& .MuiInputBase-root': { height: '34px', fontSize: '12px', fontWeight: 700 },
                        }}
                      />
                    )}
                  />
                </Box>

                {transferDirection === 'GODOWN_TO_SHOP' ? (
                  <>
                    {/* Godown Cases (disables Pcs when entered) */}
                    <Box>
                      <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF', mb: 0.3 }}>
                        Cases (Godown)
                      </Typography>
                      <input
                        ref={draftCasesInputRef}
                        type="number"
                        min="1"
                        max={draftProduct ? draftProduct.godownStock : undefined}
                        disabled={draftPcs.trim() !== ''}
                        placeholder={draftPcs.trim() !== '' ? 'Disabled' : 'Enter Cases'}
                        className="erp-input"
                        value={draftCases}
                        onChange={(e) => handleDraftCasesChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddDraftProduct();
                          }
                        }}
                        style={{
                          width: '100%',
                          height: '34px',
                          fontWeight: 800,
                          backgroundColor: draftPcs.trim() !== '' ? '#E2E8F0' : '#FFFFFF',
                          color: draftPcs.trim() !== '' ? '#94A3B8' : '#0F172A',
                          cursor: draftPcs.trim() !== '' ? 'not-allowed' : 'text',
                        }}
                      />
                    </Box>

                    {/* Shop Pcs (disables Cases when entered) */}
                    <Box>
                      <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#741748', mb: 0.3 }}>
                        No. of Pcs (Shop)
                      </Typography>
                      <input
                        ref={draftPcsInputRef}
                        type="number"
                        min="1"
                        disabled={draftCases.trim() !== ''}
                        placeholder={draftCases.trim() !== '' ? 'Disabled' : 'Enter Pcs'}
                        className="erp-input"
                        value={draftPcs}
                        onChange={(e) => handleDraftPcsChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddDraftProduct();
                          }
                        }}
                        style={{
                          width: '100%',
                          height: '34px',
                          fontWeight: 800,
                          backgroundColor: draftCases.trim() !== '' ? '#E2E8F0' : '#FFFFFF',
                          color: draftCases.trim() !== '' ? '#94A3B8' : '#0F172A',
                          cursor: draftCases.trim() !== '' ? 'not-allowed' : 'text',
                        }}
                      />
                    </Box>
                  </>
                ) : (
                  <>
                    {/* Shop Pcs */}
                    <Box>
                      <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#741748', mb: 0.3 }}>
                        No. of Pcs (Shop) *
                      </Typography>
                      <input
                        ref={draftPcsInputRef}
                        type="number"
                        min="1"
                        max={draftProduct ? draftProduct.shopStock : undefined}
                        className="erp-input"
                        value={draftPcs}
                        onChange={(e) => setDraftPcs(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            draftCasesInputRef.current?.focus();
                            draftCasesInputRef.current?.select();
                          }
                        }}
                        style={{ width: '100%', height: '34px', fontWeight: 800, backgroundColor: '#FFFFFF' }}
                      />
                    </Box>

                    {/* Godown Cases */}
                    <Box>
                      <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1E40AF', mb: 0.3 }}>
                        Cases (Godown) *
                      </Typography>
                      <input
                        ref={draftCasesInputRef}
                        type="number"
                        min="1"
                        className="erp-input"
                        value={draftCases}
                        onChange={(e) => setDraftCases(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddDraftProduct();
                          }
                        }}
                        style={{ width: '100%', height: '34px', fontWeight: 800, backgroundColor: '#FFFFFF' }}
                      />
                    </Box>
                  </>
                )}

                <Button
                  size="small"
                  variant="contained"
                  startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
                  onClick={handleAddDraftProduct}
                  sx={{
                    height: '34px',
                    px: 1.5,
                    bgcolor: transferDirection === 'GODOWN_TO_SHOP' ? '#741748' : '#1E40AF',
                    color: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 800,
                    textTransform: 'none',
                    whiteSpace: 'nowrap',
                    '&:hover': {
                      bgcolor: transferDirection === 'GODOWN_TO_SHOP' ? '#580e34' : '#1E3A8A',
                    },
                  }}
                >
                  Add Product
                </Button>
              </Box>

              {draftProduct && (
                <Box
                  sx={{
                    mt: 0.9,
                    px: 1,
                    py: 0.6,
                    bgcolor: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '4px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                  }}
                >
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#1E40AF' }}>
                    Godown Avail: <b>{draftProduct.godownStock} Case</b>
                  </Typography>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#741748' }}>
                    Shop Avail: <b>{draftProduct.shopStock} Pcs</b>
                  </Typography>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>
                    {transferDirection === 'GODOWN_TO_SHOP'
                      ? (parseFloat(draftCases) || 0) > 0
                        ? `Moving ${parseFloat(draftCases) || 0} Case from Godown → +${
                            (parseFloat(draftCases) || 0) * (draftProduct.pcs && draftProduct.pcs > 0 ? draftProduct.pcs : 1)
                          } Pcs into Shop`
                        : (parseFloat(draftPcs) || 0) > 0
                        ? `Adding +${parseFloat(draftPcs) || 0} Pcs into Shop (Godown Case unchanged)`
                        : 'Enter either Cases (Godown) OR No. of Pcs (Shop)'
                      : `Moving ${parseFloat(draftPcs) || 0} Pcs → +${parseFloat(draftCases) || 0} Case into Godown`}
                  </Typography>
                </Box>
              )}
            </Box>

            {/* Added Products Table */}
            <Paper elevation={0} sx={{ border: '1px solid #B0C4DE', borderRadius: '6px', overflow: 'hidden' }}>
              <TableContainer sx={{ maxHeight: '190px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '11.5px', width: '44px', textAlign: 'center' }}>
                        S.No
                      </TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '11.5px' }}>
                        Product Name
                      </TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '11.5px', width: '145px', textAlign: 'center' }}>
                        Current Stock
                      </TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '11.5px', width: '115px', textAlign: 'center', color: '#1E40AF' }}>
                        {transferDirection === 'GODOWN_TO_SHOP' ? 'Cases (From Godown)' : 'Cases (Into Godown)'}
                      </TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '11.5px', width: '115px', textAlign: 'center', color: '#741748' }}>
                        {transferDirection === 'GODOWN_TO_SHOP' ? 'Pcs (Into Shop)' : 'Pcs (From Shop)'}
                      </TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 800, fontSize: '11.5px', width: '50px', textAlign: 'center' }}>
                        Del
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {transferItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} align="center" sx={{ py: 2, fontSize: '11.5px', color: '#64748B' }}>
                          No products added yet. Select a product above and click <b>Add Product</b>.
                        </TableCell>
                      </TableRow>
                    ) : (
                      transferItems.map((it, idx) => {
                        const disableRowCases = transferDirection === 'GODOWN_TO_SHOP' && it.entryMode === 'PCS';
                        const disableRowPcs = transferDirection === 'GODOWN_TO_SHOP' && it.entryMode === 'CASE';
                        return (
                        <TableRow key={it.productId} sx={{ '&:hover': { bgcolor: '#F8FAFC' } }}>
                          <TableCell align="center" sx={{ fontSize: '11.5px', fontWeight: 700, color: '#64748B' }}>
                            {idx + 1}
                          </TableCell>
                          <TableCell sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>
                            {it.productName}
                          </TableCell>
                          <TableCell align="center" sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                            G: {it.godownAvail} Case | S: {it.shopAvail} Pcs
                          </TableCell>
                          <TableCell align="center">
                            <input
                              type="number"
                              min="1"
                              disabled={disableRowCases}
                              value={disableRowCases ? '' : it.casesToTransfer}
                              placeholder={disableRowCases ? '—' : undefined}
                              onChange={(e) =>
                                handleUpdateTransferItemRow(it.productId, 'casesToTransfer', e.target.value)
                              }
                              style={{
                                width: '70px',
                                height: '26px',
                                textAlign: 'center',
                                fontWeight: 800,
                                fontSize: '12px',
                                color: disableRowCases ? '#94A3B8' : '#1E40AF',
                                border: `1px solid ${disableRowCases ? '#CBD5E1' : '#93C5FD'}`,
                                borderRadius: '4px',
                                backgroundColor: disableRowCases ? '#E2E8F0' : '#EFF6FF',
                                cursor: disableRowCases ? 'not-allowed' : 'text',
                              }}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <input
                              type="number"
                              min="1"
                              disabled={disableRowPcs}
                              value={disableRowPcs ? '' : it.pcsToTransfer}
                              placeholder={
                                disableRowPcs
                                  ? `+${it.casesToTransfer * it.pcsPerCase} Auto`
                                  : undefined
                              }
                              onChange={(e) =>
                                handleUpdateTransferItemRow(it.productId, 'pcsToTransfer', e.target.value)
                              }
                              style={{
                                width: '78px',
                                height: '26px',
                                textAlign: 'center',
                                fontWeight: 800,
                                fontSize: '11.5px',
                                color: disableRowPcs ? '#64748B' : '#741748',
                                border: `1px solid ${disableRowPcs ? '#CBD5E1' : '#FBCFE8'}`,
                                borderRadius: '4px',
                                backgroundColor: disableRowPcs ? '#E2E8F0' : '#FDF2F8',
                                cursor: disableRowPcs ? 'not-allowed' : 'text',
                              }}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <IconButton
                              size="small"
                              onClick={() => handleRemoveTransferItemRow(it.productId)}
                              sx={{ color: '#DC2626', p: 0.4 }}
                            >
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
              {transferItems.length > 0 && (
                <Box
                  sx={{
                    px: 1.5,
                    py: 0.7,
                    bgcolor: '#F0FDF4',
                    borderTop: '1px solid #86EFAC',
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                  }}
                >
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#15803D' }}>
                    Total Products: {transferItems.length}
                  </Typography>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#1E40AF' }}>
                    Total Cases: {transferItems.reduce((s, it) => s + it.casesToTransfer, 0)} Case
                  </Typography>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#741748' }}>
                    Total Pcs:{' '}
                    {transferItems.reduce(
                      (s, it) => s + (it.pcsToTransfer > 0 ? it.pcsToTransfer : it.casesToTransfer * it.pcsPerCase),
                      0
                    )}{' '}
                    Pcs
                  </Typography>
                </Box>
              )}
            </Paper>

            {/* Step 3: Choose Master Destination (Godown -> Shop only) */}
            {transferDirection === 'GODOWN_TO_SHOP' && (
            <Box sx={{ p: 1.2, bgcolor: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '6px' }}>
              <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#0F172A', mb: 0.8 }}>
                3. Update / Store Transferred Product Into: *
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 0.8 }}>
                {(
                  [
                    {
                      id: 'RETAIL_SALES',
                      title: 'Product - Retail Sales',
                      desc: 'Updates qty in Master → Product - Retail sales',
                    },
                    {
                      id: 'PRICE_MAP',
                      title: 'Product - Wholesale',
                      desc: 'Stores / updates qty inside Product - Wholesale',
                    },
                    {
                      id: 'BOTH',
                      title: 'Both (Retail Sales & Wholesale)',
                      desc: 'Updates both Retail sales & Product - Wholesale',
                    },
                  ] as const
                ).map((opt) => {
                  const active = transferMasterTarget === opt.id;
                  return (
                    <Box
                      key={opt.id}
                      onClick={() => setTransferMasterTarget(opt.id)}
                      sx={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 0.8,
                        p: 0.9,
                        borderRadius: '5px',
                        cursor: 'pointer',
                        bgcolor: active ? '#EFF6FF' : '#FFFFFF',
                        border: `1.5px solid ${active ? '#1E40AF' : '#CBD5E1'}`,
                      }}
                    >
                      <input
                        type="radio"
                        checked={active}
                        onChange={() => setTransferMasterTarget(opt.id)}
                        style={{ cursor: 'pointer', marginTop: '3px' }}
                      />
                      <Box>
                        <Typography sx={{ fontSize: '12px', fontWeight: 800, color: active ? '#1E40AF' : '#0F172A' }}>
                          {opt.title}
                        </Typography>
                        <Typography sx={{ fontSize: '10.5px', color: '#64748B', lineHeight: 1.3 }}>
                          {opt.desc}
                        </Typography>
                      </Box>
                    </Box>
                  );
                })}
              </Box>

              {(transferMasterTarget === 'PRICE_MAP' || transferMasterTarget === 'BOTH') && (
                <Box sx={{ mt: 1 }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                    Select Price Map Shop
                  </Typography>
                  <select
                    className="erp-input"
                    value={selectedPriceMapName}
                    onChange={(e) => setSelectedPriceMapName(e.target.value)}
                    style={{ width: '100%', height: '30px', fontWeight: 700, fontSize: '12px', backgroundColor: '#FFFFFF' }}
                  >
                    <option value="ALL">All Price Maps ({priceMaps.length})</option>
                    {priceMaps.map((pm) => (
                      <option key={pm._id || pm.name} value={pm.name}>
                        {pm.name}
                      </option>
                    ))}
                  </select>
                </Box>
              )}
            </Box>
            )}
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 2, pb: 1.5, pt: 1, bgcolor: '#F8FAFC', borderTop: '1px solid #E2E8F0' }}>
          <Button size="small" onClick={() => setTransferModalOpen(false)} disabled={transferring} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={handleConfirmTransfer}
            disabled={transferring || (transferItems.length === 0 && !draftProduct)}
            sx={{
              bgcolor: transferDirection === 'GODOWN_TO_SHOP' ? '#741748' : '#1E40AF',
              textTransform: 'none',
              fontWeight: 800,
              px: 2,
              '&:hover': {
                bgcolor: transferDirection === 'GODOWN_TO_SHOP' ? '#580e34' : '#1E3A8A',
              },
            }}
          >
            {transferring ? (
              <CircularProgress size={16} color="inherit" />
            ) : transferItems.length > 0 ? (
              `${transferDirection === 'GODOWN_TO_SHOP' ? 'Transfer & Update Stock' : 'Transfer Stock'} (${transferItems.length} Product${transferItems.length > 1 ? 's' : ''})`
            ) : transferDirection === 'GODOWN_TO_SHOP' ? (
              'Transfer & Update Stock'
            ) : (
              'Transfer Stock'
            )}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={toast.open}
        autoHideDuration={3500}
        onClose={() => setToast((t) => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={toast.severity} onClose={() => setToast((t) => ({ ...t, open: false }))} sx={{ fontWeight: 700 }}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default StockMaintenancePage;
