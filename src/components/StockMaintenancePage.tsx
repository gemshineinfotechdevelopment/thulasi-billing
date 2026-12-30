import { useState, useEffect, useMemo, useCallback, type FC } from 'react';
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
} from '@mui/material';
import WarehouseRoundedIcon from '@mui/icons-material/WarehouseRounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import * as XLSX from 'xlsx';

import { InventoryApi, type StockMaintenanceRow } from '../services/api';
import { getActiveBillingYear, YEAR_CHANGE_EVENT } from '../utils/yearContext';
import { getStoredSettings } from './SettingsPage';
import { triggerBrowserPrint } from '../utils/printUtils';

type StockLocationMode = 'Godown' | 'Shop';
type StockFilterStatus = 'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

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

  // Transfer Godown (Case) -> Shop (Pcs) Modal
  const [transferModalOpen, setTransferModalOpen] = useState<boolean>(false);
  const [transferTarget, setTransferTarget] = useState<StockMaintenanceRow | null>(null);
  const [casesToMove, setCasesToMove] = useState<string>('1');
  const [pcsPerCaseInput, setPcsPerCaseInput] = useState<string>('1');
  const [transferring, setTransferring] = useState<boolean>(false);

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

    const handleYearChange = (e: any) => {
      if (e?.detail?.year) {
        setSelectedYear(Number(e.detail.year));
      }
      fetchInventory('ALL');
    };
    const handleRefresh = () => fetchInventory('ALL');

    window.addEventListener(YEAR_CHANGE_EVENT, handleYearChange);
    window.addEventListener('thulasi_products_updated', handleRefresh);
    window.addEventListener('thulasi_bill_saved', handleRefresh);
    return () => {
      window.removeEventListener(YEAR_CHANGE_EVENT, handleYearChange);
      window.removeEventListener('thulasi_products_updated', handleRefresh);
      window.removeEventListener('thulasi_bill_saved', handleRefresh);
    };
  }, [fetchInventory]);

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

  const handleOpenTransferModal = (row: StockMaintenanceRow) => {
    setTransferTarget(row);
    setCasesToMove('1');
    setPcsPerCaseInput(String(row.pcs && row.pcs > 0 ? row.pcs : 1));
    setTransferModalOpen(true);
  };

  const handleConfirmTransfer = async () => {
    if (!transferTarget) return;
    const casesNum = Math.max(0, parseFloat(casesToMove) || 0);
    const pcsMult = Math.max(1, parseFloat(pcsPerCaseInput) || 1);

    if (casesNum <= 0) {
      setToast({ open: true, message: 'Enter valid number of Cases to move.', severity: 'warning' });
      return;
    }

    setTransferring(true);
    try {
      const updated = await InventoryApi.transferStock({
        productId: transferTarget.productId,
        productName: transferTarget.productName,
        casesToTransfer: casesNum,
        pcsPerCase: pcsMult,
      });

      setRows((prev) =>
        prev.map((item) =>
          item.productId === transferTarget.productId
            ? {
                ...item,
                pcs: pcsMult,
                godownStock: updated.godownStock,
                shopStock: updated.shopStock,
                totalStock: updated.totalStock,
              }
            : item
        )
      );
      setTransferModalOpen(false);
      window.dispatchEvent(new Event('thulasi_products_updated'));
      setToast({
        open: true,
        message: `Moved ${casesNum} Case(s) (${casesNum * pcsMult} Pcs) from Godown to Shop for "${transferTarget.productName}".`,
        severity: 'success',
      });
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to transfer stock from Godown to Shop',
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

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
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
                              disabled={row.godownStock <= 0}
                              onClick={() => handleOpenTransferModal(row)}
                              sx={{
                                height: '24px',
                                fontSize: '11px',
                                fontWeight: 700,
                                textTransform: 'none',
                                px: 1,
                                borderColor: '#0284C7',
                                color: '#0284C7',
                                '&:hover': { bgcolor: '#E0F2FE', borderColor: '#0369A1' },
                              }}
                            >
                              Move to Shop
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

      {/* Transfer Godown (Case) -> Shop (Pcs) Modal */}
      <Dialog
        open={transferModalOpen}
        onClose={() => !transferring && setTransferModalOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ bgcolor: '#E6F0FA', borderBottom: '1px solid #A8C2DC', py: 1, px: 2, fontSize: '14px', fontWeight: 800 }}>
          Move Stock: Godown (Case) → Shop (Pcs)
        </DialogTitle>
        <DialogContent sx={{ pt: 2, pb: 1, px: 2 }}>
          {transferTarget && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.3, mt: 0.5 }}>
              <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
                {transferTarget.productName}
              </Typography>
              <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#1E40AF' }}>
                Available in Godown: {transferTarget.godownStock} Case(s) • Shop: {transferTarget.shopStock} Pcs
              </Typography>

              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                <Box>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                    Cases to Move *
                  </Typography>
                  <input
                    type="number"
                    min="1"
                    max={transferTarget.godownStock}
                    className="erp-input"
                    value={casesToMove}
                    onChange={(e) => setCasesToMove(e.target.value)}
                    style={{ width: '100%', fontWeight: 800 }}
                  />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                    Pcs per Case *
                  </Typography>
                  <input
                    type="number"
                    min="1"
                    className="erp-input"
                    value={pcsPerCaseInput}
                    onChange={(e) => setPcsPerCaseInput(e.target.value)}
                    style={{ width: '100%', fontWeight: 800 }}
                  />
                </Box>
              </Box>

              <Box sx={{ p: 1, bgcolor: '#F0FDF4', border: '1px solid #86EFAC', borderRadius: '4px' }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#15803D' }}>
                  Adds {(parseFloat(casesToMove) || 0) * (parseFloat(pcsPerCaseInput) || 1)} Pcs to Shop
                </Typography>
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 1.5, pt: 1, bgcolor: '#F8FAFC', borderTop: '1px solid #E2E8F0' }}>
          <Button size="small" onClick={() => setTransferModalOpen(false)} disabled={transferring} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            onClick={handleConfirmTransfer}
            disabled={transferring}
            sx={{ bgcolor: '#1E40AF', textTransform: 'none', fontWeight: 700 }}
          >
            {transferring ? <CircularProgress size={16} color="inherit" /> : 'Transfer Stock'}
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
