import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Typography,
  Tabs,
  Tab,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
  Chip,
} from '@mui/material';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import AddShoppingCartRoundedIcon from '@mui/icons-material/AddShoppingCartRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import {
  CustomersApi,
  AccountsApi,
  ParticularsApi,
  InventoryApi,
  type InventoryItemRecord,
  type PurchaseEntryRecord,
  type StockTransferRecord,
} from '../services/api';
import {
  getActiveBillingYear,
  setActiveBillingYear,
  getStandardYearOptions,
  YEAR_CHANGE_EVENT,
} from '../utils/yearContext';
import {
  printCustomerListDirectly,
  printParticularsListDirectly,
} from '../utils/printUtils';

type ReportTabKey = 'outstanding' | 'sales' | 'purchases' | 'stock';

export const ReportsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ReportTabKey>('outstanding');
  const [selectedYear, setSelectedYear] = useState<number | string>(() => getActiveBillingYear());
  const yearOptions = useMemo(() => getStandardYearOptions(), []);

  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DUE' | 'SETTLED'>('ALL');
  const [salesTypeFilter, setSalesTypeFilter] = useState<'ALL' | 'REGULAR' | 'GST' | 'WHOLESALE'>('ALL');

  const [customers, setCustomers] = useState<any[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<any[]>([]);
  const [particulars, setParticulars] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<PurchaseEntryRecord[]>([]);
  const [transfers, setTransfers] = useState<StockTransferRecord[]>([]);
  const [inventorySummary, setInventorySummary] = useState<InventoryItemRecord[]>([]);

  const loadReports = async (yearVal: number | string = selectedYear) => {
    setLoading(true);
    try {
      const yArg = yearVal === 'ALL' ? undefined : yearVal;
      const [custRes, accRes, partRes, purchRes, trfRes, invRes] = await Promise.all([
        CustomersApi.getAll(yArg).catch(() => []),
        AccountsApi.getAll().catch(() => []),
        ParticularsApi.getAll(undefined, 'ALL', yArg).catch(() => []),
        InventoryApi.getPurchases(yearVal).catch(() => []),
        InventoryApi.getTransfers(yearVal).catch(() => []),
        InventoryApi.getSummary(yearVal).catch(() => []),
      ]);
      setCustomers(Array.isArray(custRes) ? custRes : []);
      setLedgerEntries(Array.isArray(accRes) ? accRes : []);
      setParticulars(Array.isArray(partRes) ? partRes : []);
      setPurchases(Array.isArray(purchRes) ? purchRes : []);
      setTransfers(Array.isArray(trfRes) ? trfRes : []);
      setInventorySummary(Array.isArray(invRes) ? invRes : []);
    } catch (err) {
      console.error('Failed to load report data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports(selectedYear);
    const onYearChange = (e: any) => {
      if (e?.detail?.year) {
        setSelectedYear(e.detail.year);
        loadReports(e.detail.year);
      }
    };
    window.addEventListener(YEAR_CHANGE_EVENT, onYearChange);
    return () => window.removeEventListener(YEAR_CHANGE_EVENT, onYearChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build Customer Outstanding / Ledger summary
  const customerLedgerSummary = useMemo(() => {
    const ledgerByName = new Map<string, { debit: number; credit: number; lastDate: string }>();
    for (const entry of ledgerEntries) {
      const key = String(entry.customerName || '').trim().toLowerCase();
      if (!key) continue;
      const cur = ledgerByName.get(key) || { debit: 0, credit: 0, lastDate: '' };
      cur.debit += parseFloat(String(entry.debit || '0').replace(/,/g, '')) || 0;
      cur.credit += parseFloat(String(entry.credit || '0').replace(/,/g, '')) || 0;
      if (entry.date) cur.lastDate = entry.date;
      ledgerByName.set(key, cur);
    }

    const rows = customers.map((c: any) => {
      const key = String(c.name || '').trim().toLowerCase();
      const agg = ledgerByName.get(key);
      const totalDebit = agg ? agg.debit : Number(c.totalBilled || 0);
      const totalCredit = agg ? agg.credit : Number(c.totalPaid || 0);
      const balance = totalDebit - totalCredit;
      return {
        id: c._id || c.id || key,
        idCode: c.idCode || '-',
        name: c.name || 'Customer',
        mobile: c.mobile || c.phone || '-',
        address: c.address || '-',
        totalDebit,
        totalCredit,
        balance,
        lastDate: agg?.lastDate || c.lastTransactionDate || '-',
        status: balance > 0.01 ? 'DUE' : balance < -0.01 ? 'ADVANCE' : 'SETTLED',
      };
    });

    const term = searchTerm.toLowerCase().trim();
    return rows
      .filter((r) => {
        if (statusFilter === 'DUE' && r.balance <= 0.01) return false;
        if (statusFilter === 'SETTLED' && r.balance > 0.01) return false;
        if (!term) return true;
        return (
          r.name.toLowerCase().includes(term) ||
          r.mobile.toLowerCase().includes(term) ||
          r.idCode.toLowerCase().includes(term)
        );
      })
      .sort((a, b) => b.balance - a.balance);
  }, [customers, ledgerEntries, searchTerm, statusFilter]);

  const outstandingTotals = useMemo(() => {
    return customerLedgerSummary.reduce(
      (acc, r) => {
        acc.debit += r.totalDebit;
        acc.credit += r.totalCredit;
        if (r.balance > 0) acc.due += r.balance;
        return acc;
      },
      { debit: 0, credit: 0, due: 0 }
    );
  }, [customerLedgerSummary]);

  const filteredSales = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    return particulars.filter((b: any) => {
      if (b.billType === 'QUOTATION') return false;
      if (salesTypeFilter === 'GST' && b.billType !== 'GST') return false;
      if (salesTypeFilter === 'WHOLESALE' && b.billType !== 'WHOLESALE') return false;
      if (salesTypeFilter === 'REGULAR' && (b.billType === 'GST' || b.billType === 'WHOLESALE')) return false;
      if (!term) return true;
      return (
        String(b.billNo || '').toLowerCase().includes(term) ||
        String(b.customerName || '').toLowerCase().includes(term)
      );
    });
  }, [particulars, searchTerm, salesTypeFilter]);

  const salesTotals = useMemo(() => {
    return filteredSales.reduce(
      (acc, b: any) => {
        const amt = parseFloat(String(b.total || b.amount || '0').replace(/,/g, '')) || 0;
        acc.total += amt;
        if (b.billType === 'GST') acc.gst += amt;
        else if (b.billType === 'WHOLESALE') acc.wholesale += amt;
        else acc.estimate += amt;
        return acc;
      },
      { total: 0, gst: 0, estimate: 0, wholesale: 0 }
    );
  }, [filteredSales]);

  const filteredPurchases = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return purchases;
    return purchases.filter(
      (p) =>
        p.purchaseNo.toLowerCase().includes(term) ||
        p.supplierName.toLowerCase().includes(term) ||
        (p.invoiceNo || '').toLowerCase().includes(term)
    );
  }, [purchases, searchTerm]);

  const filteredInventory = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return inventorySummary;
    return inventorySummary.filter(
      (i) =>
        i.productName.toLowerCase().includes(term) ||
        (i.category || '').toLowerCase().includes(term)
    );
  }, [inventorySummary, searchTerm]);

  const exportCsv = (filename: string, headers: string[], rows: (string | number)[][]) => {
    const csv =
      'data:text/csv;charset=utf-8,' +
      encodeURIComponent([headers.join(','), ...rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n'));
    const a = document.createElement('a');
    a.href = csv;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleExportActiveCsv = () => {
    if (activeTab === 'outstanding') {
      exportCsv(
        `Customer_Outstanding_Report_${selectedYear}.csv`,
        ['ID', 'Customer Name', 'Mobile', 'Total Debit', 'Total Credit', 'Outstanding Balance', 'Status', 'Last Txn'],
        customerLedgerSummary.map((r) => [
          r.idCode,
          r.name,
          r.mobile,
          r.totalDebit.toFixed(2),
          r.totalCredit.toFixed(2),
          r.balance.toFixed(2),
          r.status,
          r.lastDate,
        ])
      );
    } else if (activeTab === 'sales') {
      exportCsv(
        `Sales_Report_${selectedYear}.csv`,
        ['Bill No', 'Date', 'Type', 'Customer Name', 'Total Amount', 'Payment Status'],
        filteredSales.map((b: any) => [
          b.billNo || '',
          b.date || '',
          b.billType || 'REGULAR',
          b.customerName || '',
          b.total || b.amount || '0',
          b.paymentStatus || 'UNPAID',
        ])
      );
    } else if (activeTab === 'purchases') {
      exportCsv(
        `Purchase_Report_${selectedYear}.csv`,
        ['Purchase No', 'Date', 'Supplier', 'Invoice No', 'Destination', 'Items', 'Total Amount'],
        filteredPurchases.map((p) => [
          p.purchaseNo,
          p.date,
          p.supplierName,
          p.invoiceNo || '-',
          p.destination,
          p.items.length,
          p.totalAmount.toFixed(2),
        ])
      );
    } else {
      exportCsv(
        `Stock_Location_Report_${selectedYear}.csv`,
        ['Sl No', 'Product Name', 'Category', 'Unit', 'Godown Stock', 'Shop Stock', 'Total Stock'],
        filteredInventory.map((i) => [
          i.slNo || '',
          i.productName,
          i.category || 'General',
          i.unit || 'Box',
          i.godownStock,
          i.shopStock,
          i.totalStock,
        ])
      );
    }
  };

  const handlePrintActive = () => {
    if (activeTab === 'outstanding') {
      printCustomerListDirectly(
        customerLedgerSummary.map((r) => ({
          idCode: r.idCode,
          name: r.name,
          mobile: r.mobile,
          address: r.address,
          totalDebit: r.totalDebit,
          totalCredit: r.totalCredit,
          pendingDue: r.balance,
        })),
        'CUSTOMER OUTSTANDING & LEDGER REPORT',
        `Year: ${selectedYear}`
      );
    } else if (activeTab === 'sales') {
      printParticularsListDirectly(filteredSales, `Sales Report - Year ${selectedYear}`);
    } else {
      window.print();
    }
  };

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
        {/* Header Bar */}
        <Box
          sx={{
            background: 'linear-gradient(180deg, #FBFEFA 0%, #E2EFE0 100%)',
            borderBottom: '1px solid #C7DEC0',
            px: 2,
            py: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AssessmentRoundedIcon sx={{ fontSize: 21, color: '#2F6B3B' }} />
            <Typography sx={{ fontSize: '14px', fontWeight: 800, color: '#1B4324' }}>
              Business Reports &amp; Ledger Analytics
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                bgcolor: '#EBF4E7',
                border: '1px solid #A3CFA0',
                borderRadius: '8px',
                px: 1,
                py: 0.25,
              }}
            >
              <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#1F4E29' }}>Year:</Typography>
              <select
                value={selectedYear}
                onChange={(e) => {
                  const val = e.target.value === 'ALL' ? 'ALL' : Number(e.target.value);
                  setSelectedYear(val);
                  if (typeof val === 'number') setActiveBillingYear(val);
                  loadReports(val);
                }}
                style={{
                  fontSize: '11.5px',
                  fontWeight: 800,
                  color: '#1B4324',
                  backgroundColor: 'transparent',
                  border: 'none',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="ALL">All Years</option>
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </Box>

            <Button
              size="small"
              startIcon={<FileDownloadRoundedIcon sx={{ fontSize: 15 }} />}
              onClick={handleExportActiveCsv}
              sx={{ bgcolor: '#E6F1E2', border: '1px solid #C7DEC0', color: '#1F4E29', height: '28px' }}
            >
              Export CSV
            </Button>

            <Button
              size="small"
              startIcon={<PrintOutlinedIcon sx={{ fontSize: 15 }} />}
              onClick={handlePrintActive}
              sx={{ bgcolor: '#E6F1E2', border: '1px solid #C7DEC0', color: '#1F4E29', height: '28px' }}
            >
              Print
            </Button>

            <Button
              size="small"
              startIcon={<RefreshRoundedIcon sx={{ fontSize: 15 }} />}
              onClick={() => loadReports(selectedYear)}
              sx={{ bgcolor: '#2F6B3B', color: '#FFFFFF', '&:hover': { bgcolor: '#1F4E29' }, height: '28px' }}
            >
              Refresh
            </Button>
          </Box>
        </Box>

        {/* Report Section Tabs */}
        <Box sx={{ bgcolor: '#FBFEFA', borderBottom: '1px solid #C7DEC0', px: 1.5 }}>
          <Tabs
            value={activeTab}
            onChange={(_, val: ReportTabKey) => setActiveTab(val)}
            variant="scrollable"
            scrollButtons="auto"
            sx={{
              minHeight: '42px',
              '& .MuiTab-root': {
                minHeight: '42px',
                textTransform: 'none',
                fontSize: '12.5px',
                fontWeight: 700,
                color: '#57534E',
              },
              '& .Mui-selected': { color: '#2F6B3B !important' },
              '& .MuiTabs-indicator': { backgroundColor: '#2F6B3B', height: '3px' },
            }}
          >
            <Tab
              value="outstanding"
              icon={<PeopleAltRoundedIcon sx={{ fontSize: 17 }} />}
              iconPosition="start"
              label="Customer Outstanding / Ledger"
            />
            <Tab
              value="sales"
              icon={<ReceiptLongRoundedIcon sx={{ fontSize: 17 }} />}
              iconPosition="start"
              label="Sales & Estimate Summary"
            />
            <Tab
              value="purchases"
              icon={<AddShoppingCartRoundedIcon sx={{ fontSize: 17 }} />}
              iconPosition="start"
              label="Purchase Entry Report"
            />
            <Tab
              value="stock"
              icon={<SwapHorizRoundedIcon sx={{ fontSize: 17 }} />}
              iconPosition="start"
              label="Godown / Shop Stock & Transfers"
            />
          </Tabs>
        </Box>

        {/* Body */}
        <Box sx={{ p: { xs: 1.2, sm: 1.8 }, bgcolor: '#EBF4E7' }}>
          {/* Search & Sub-filter bar */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1,
              mb: 1.5,
              p: 1,
              bgcolor: '#FFFFFF',
              border: '1px solid #C7DEC0',
              borderRadius: '10px',
            }}
          >
            <input
              type="text"
              className="erp-input"
              placeholder="Search customer, bill #, supplier, product..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ width: '300px', maxWidth: '100%' }}
            />

            {activeTab === 'outstanding' && (
              <Box sx={{ display: 'flex', gap: 0.6 }}>
                {(['ALL', 'DUE', 'SETTLED'] as const).map((st) => (
                  <Chip
                    key={st}
                    size="small"
                    label={st === 'ALL' ? 'All Customers' : st === 'DUE' ? 'Pending Due' : 'Settled'}
                    onClick={() => setStatusFilter(st)}
                    sx={{
                      cursor: 'pointer',
                      fontWeight: 700,
                      bgcolor: statusFilter === st ? '#2F6B3B' : '#F3F8F1',
                      color: statusFilter === st ? '#FFFFFF' : '#1F4E29',
                      border: '1px solid #C7DEC0',
                    }}
                  />
                ))}
              </Box>
            )}

            {activeTab === 'sales' && (
              <Box sx={{ display: 'flex', gap: 0.6 }}>
                {(['ALL', 'GST', 'REGULAR', 'WHOLESALE'] as const).map((t) => (
                  <Chip
                    key={t}
                    size="small"
                    label={t === 'ALL' ? 'All' : t === 'GST' ? 'Sales Invoice' : t === 'REGULAR' ? 'Estimate' : 'Wholesale'}
                    onClick={() => setSalesTypeFilter(t)}
                    sx={{
                      cursor: 'pointer',
                      fontWeight: 700,
                      bgcolor: salesTypeFilter === t ? '#2F6B3B' : '#F3F8F1',
                      color: salesTypeFilter === t ? '#FFFFFF' : '#1F4E29',
                      border: '1px solid #C7DEC0',
                    }}
                  />
                ))}
              </Box>
            )}
          </Box>

          {loading ? (
            <Box sx={{ py: 5, textAlign: 'center', bgcolor: '#FFFFFF', borderRadius: '10px', border: '1px solid #C7DEC0' }}>
              <CircularProgress size={26} sx={{ color: '#2F6B3B' }} />
            </Box>
          ) : activeTab === 'outstanding' ? (
            <>
              {/* KPI Summary Strip */}
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.2, mb: 1.5 }}>
                <Box sx={{ p: 1.3, bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E' }}>TOTAL BILLED (DEBIT)</Typography>
                  <Typography sx={{ fontSize: '18px', fontWeight: 800, color: '#1B4324' }}>
                    ₹{outstandingTotals.debit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
                <Box sx={{ p: 1.3, bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E' }}>TOTAL COLLECTED (CREDIT)</Typography>
                  <Typography sx={{ fontSize: '18px', fontWeight: 800, color: '#15803D' }}>
                    ₹{outstandingTotals.credit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
                <Box sx={{ p: 1.3, bgcolor: '#FFFBEB', border: '1px solid #FCD34D', borderRadius: '10px' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#92400E' }}>TOTAL OUTSTANDING DUE</Typography>
                  <Typography sx={{ fontSize: '18px', fontWeight: 800, color: '#B45309' }}>
                    ₹{outstandingTotals.due.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
              </Box>

              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px', maxHeight: '480px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>ID</TableCell>
                      <TableCell>Customer Name</TableCell>
                      <TableCell>Mobile</TableCell>
                      <TableCell align="right">Billed (₹)</TableCell>
                      <TableCell align="right">Paid (₹)</TableCell>
                      <TableCell align="right">Outstanding (₹)</TableCell>
                      <TableCell align="center">Status</TableCell>
                      <TableCell>Last Txn</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {customerLedgerSummary.map((r) => (
                      <TableRow key={r.id} hover>
                        <TableCell sx={{ fontWeight: 700, color: '#57534E' }}>{r.idCode}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{r.name}</TableCell>
                        <TableCell>{r.mobile}</TableCell>
                        <TableCell align="right">₹{r.totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</TableCell>
                        <TableCell align="right" sx={{ color: '#15803D', fontWeight: 700 }}>
                          ₹{r.totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: r.balance > 0.01 ? '#B45309' : '#1F4E29' }}>
                          ₹{r.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="center">
                          <Chip
                            size="small"
                            label={r.status}
                            sx={{
                              height: '20px',
                              fontSize: '10.5px',
                              fontWeight: 800,
                              bgcolor: r.status === 'DUE' ? '#FEF3C7' : '#DCFCE7',
                              color: r.status === 'DUE' ? '#92400E' : '#166534',
                            }}
                          />
                        </TableCell>
                        <TableCell>{r.lastDate}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          ) : activeTab === 'sales' ? (
            <>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(4, 1fr)' }, gap: 1.2, mb: 1.5 }}>
                <Box sx={{ p: 1.2, bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E' }}>TOTAL SALES</Typography>
                  <Typography sx={{ fontSize: '17px', fontWeight: 800, color: '#1B4324' }}>
                    ₹{salesTotals.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
                <Box sx={{ p: 1.2, bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E' }}>SALES INVOICE (GST)</Typography>
                  <Typography sx={{ fontSize: '17px', fontWeight: 800, color: '#2F6B3B' }}>
                    ₹{salesTotals.gst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
                <Box sx={{ p: 1.2, bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E' }}>ESTIMATE BILLS</Typography>
                  <Typography sx={{ fontSize: '17px', fontWeight: 800, color: '#1F4E29' }}>
                    ₹{salesTotals.estimate.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
                <Box sx={{ p: 1.2, bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px' }}>
                  <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#57534E' }}>WHOLESALE BILLS</Typography>
                  <Typography sx={{ fontSize: '17px', fontWeight: 800, color: '#B45309' }}>
                    ₹{salesTotals.wholesale.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Typography>
                </Box>
              </Box>

              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px', maxHeight: '480px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Bill #</TableCell>
                      <TableCell>Date</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell>Customer Name</TableCell>
                      <TableCell align="right">Total (₹)</TableCell>
                      <TableCell align="center">Payment</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredSales.map((b: any) => (
                      <TableRow key={b._id || b.billNo} hover>
                        <TableCell sx={{ fontWeight: 800, color: '#2F6B3B' }}>#{b.billNo}</TableCell>
                        <TableCell>{b.date}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={b.billType === 'GST' ? 'Sales Invoice' : b.billType === 'WHOLESALE' ? 'Wholesale' : 'Estimate'}
                            sx={{ height: '20px', fontSize: '10.5px', fontWeight: 700, bgcolor: '#EBF4E7', color: '#1F4E29' }}
                          />
                        </TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{b.customerName}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>
                          ₹{Number(b.total || b.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell align="center">{b.paymentStatus || 'UNPAID'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          ) : activeTab === 'purchases' ? (
            <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px', maxHeight: '500px' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Purchase #</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Supplier</TableCell>
                    <TableCell>Invoice #</TableCell>
                    <TableCell align="center">Destination</TableCell>
                    <TableCell align="center">Items</TableCell>
                    <TableCell align="right">Total (₹)</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredPurchases.map((p) => (
                    <TableRow key={p._id || p.purchaseNo} hover>
                      <TableCell sx={{ fontWeight: 800, color: '#2F6B3B' }}>{p.purchaseNo}</TableCell>
                      <TableCell>{p.date}</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>{p.supplierName}</TableCell>
                      <TableCell>{p.invoiceNo || '-'}</TableCell>
                      <TableCell align="center">{p.destination}</TableCell>
                      <TableCell align="center">{p.items.length}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 800 }}>
                        ₹{Number(p.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px', maxHeight: '340px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Sl No</TableCell>
                      <TableCell>Product Name</TableCell>
                      <TableCell>Category</TableCell>
                      <TableCell align="center">Unit</TableCell>
                      <TableCell align="right">Godown Stock</TableCell>
                      <TableCell align="right">Shop Stock</TableCell>
                      <TableCell align="right">Total Stock</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredInventory.map((inv) => (
                      <TableRow key={inv.productId} hover>
                        <TableCell>{inv.slNo || '-'}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{inv.productName}</TableCell>
                        <TableCell>{inv.category || 'General'}</TableCell>
                        <TableCell align="center">{inv.unit || 'Box'}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: '#92400E' }}>{inv.godownStock}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, color: '#1F4E29' }}>{inv.shopStock}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>{inv.totalStock}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <TableContainer sx={{ bgcolor: '#FFFFFF', border: '1px solid #C7DEC0', borderRadius: '10px', maxHeight: '280px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Transfer #</TableCell>
                      <TableCell>Date</TableCell>
                      <TableCell>Direction</TableCell>
                      <TableCell>Product</TableCell>
                      <TableCell align="right">Qty</TableCell>
                      <TableCell>Remarks</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {transfers.map((t) => (
                      <TableRow key={t._id || t.transferNo} hover>
                        <TableCell sx={{ fontWeight: 800, color: '#2F6B3B' }}>{t.transferNo}</TableCell>
                        <TableCell>{t.date}</TableCell>
                        <TableCell>{t.direction === 'GODOWN_TO_SHOP' ? 'Godown to Shop' : 'Shop to Godown'}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{t.productName}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800 }}>{t.quantity}</TableCell>
                        <TableCell>{t.remarks || '-'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default ReportsPage;
