import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  CircularProgress,
  IconButton,
  Tooltip,
  Chip,
  Alert,
} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import PersonAddAlt1RoundedIcon from '@mui/icons-material/PersonAddAlt1Rounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import {
  ChitsApi,
  type ChitMonthlyOverviewResponse,
  type ChitMonthlyOverviewRow,
  type ChitSchemeCardSummary,
  type ChitCustomerItem,
  type ChitAllocationItem,
  type ChitPaymentItem,
  type ChitReceiptItem,
} from '../../services/chitApi';
import { AddChitCustomerModal, type PreselectedSchemeOption } from './AddChitCustomerModal';
import { ChitCustomerDetailsModal } from './ChitCustomerDetailsModal';
import { RecordChitPaymentModal } from './RecordChitPaymentModal';
import { ChitReceiptModal } from './ChitReceiptModal';
import { type ChitReceiptData } from './ChitReceiptTemplate';

interface ChitAmountOverviewTabProps {
  refreshKey?: number;
  onRefreshDashboard?: () => void;
}

const getCurrentMonthYm = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const getTodayYmd = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const formatInr = (val: number) => `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;

export const ChitAmountOverviewTab: React.FC<ChitAmountOverviewTabProps> = ({
  refreshKey = 0,
  onRefreshDashboard,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthYm);
  const [selectedAmountFilter, setSelectedAmountFilter] = useState<number | 'ALL'>('ALL');
  const [activeSchemeKey, setActiveSchemeKey] = useState<string | null>(null);
  const [schemeSearch, setSchemeSearch] = useState<string>('');

  // Inside-scheme member filters
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'ALL' | 'PAID' | 'UNPAID'>('ALL');
  const [memberSearch, setMemberSearch] = useState<string>('');

  // Inline Add Scheme form state (right at top of Chit Scheme page)
  const [addFormOpen, setAddFormOpen] = useState<boolean>(true);
  const [schemeName, setSchemeName] = useState<string>('');
  const [monthlyAmount, setMonthlyAmount] = useState<string>('');
  const [durationMonths, setDurationMonths] = useState<string>('10');
  const [startDate, setStartDate] = useState<string>(getTodayYmd);
  const [dueDay, setDueDay] = useState<string>('10');
  const [creatingScheme, setCreatingScheme] = useState<boolean>(false);
  const [schemeFormError, setSchemeFormError] = useState<string>('');
  const [schemeFormSuccess, setSchemeFormSuccess] = useState<string>('');

  // Data state
  const [overview, setOverview] = useState<ChitMonthlyOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Add Member modal (preselected to clicked scheme)
  const [addMemberOpen, setAddMemberOpen] = useState<boolean>(false);
  const [preselectedScheme, setPreselectedScheme] = useState<PreselectedSchemeOption | null>(null);

  // Details & Payment modals
  const [detailsModalOpen, setDetailsModalOpen] = useState<boolean>(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  const [payModalOpen, setPayModalOpen] = useState<boolean>(false);
  const [payTargetCustomer, setPayTargetCustomer] = useState<ChitCustomerItem | null>(null);
  const [payTargetAllocations, setPayTargetAllocations] = useState<ChitAllocationItem[]>([]);
  const [payPreselectAllocId, setPayPreselectAllocId] = useState<string | undefined>(undefined);
  const [payPreselectInstNum, setPayPreselectInstNum] = useState<number | undefined>(undefined);

  const [receiptModalOpen, setReceiptModalOpen] = useState<boolean>(false);
  const [activeReceipt, setActiveReceipt] = useState<ChitReceiptData | null>(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ChitsApi.getMonthlyOverview(selectedMonth);
      if (res) {
        setOverview(res);
      }
    } catch (err) {
      console.error('Failed to fetch chit schemes overview:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview, refreshKey]);

  const schemes = overview?.schemes || [];
  const allRows = overview?.rows || [];

  // Unique amounts across all schemes for Amount-Wise filter tabs
  const distinctSchemeAmounts = useMemo(() => {
    const map = new Map<number, number>();
    schemes.forEach((s) => {
      map.set(s.monthlyAmount, (map.get(s.monthlyAmount) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([amount, count]) => ({ amount, count }));
  }, [schemes]);

  const filteredSchemes = useMemo(() => {
    const term = schemeSearch.trim().toLowerCase();
    return schemes
      .filter((s) => {
        if (selectedAmountFilter !== 'ALL' && s.monthlyAmount !== selectedAmountFilter) return false;
        if (term && !s.schemeName.toLowerCase().includes(term) && !s.schemeId.toLowerCase().includes(term)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.monthlyAmount - b.monthlyAmount);
  }, [schemes, selectedAmountFilter, schemeSearch]);

  const activeScheme = useMemo(() => {
    if (!activeSchemeKey) return null;
    return (
      schemes.find((s) => s.schemeName.trim().toLowerCase() === activeSchemeKey) || null
    );
  }, [schemes, activeSchemeKey]);

  // All members inside the clicked scheme
  const activeSchemeMembers = useMemo(() => {
    if (!activeSchemeKey) return [];
    const term = memberSearch.trim().toLowerCase();
    return allRows.filter((r) => {
      const key = (r.schemeKey || r.schemeName || '').trim().toLowerCase();
      if (key !== activeSchemeKey) return false;
      if (paymentStatusFilter === 'PAID' && r.monthStatus !== 'Paid') return false;
      if (paymentStatusFilter === 'UNPAID' && r.monthStatus === 'Paid') return false;
      if (term) {
        const hay = `${r.customerName} ${r.mobile} ${r.chitCustomerId} ${r.city || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [allRows, activeSchemeKey, paymentStatusFilter, memberSearch]);

  const activeSchemeAllMembers = useMemo(() => {
    if (!activeSchemeKey) return [];
    return allRows.filter((r) => (r.schemeKey || r.schemeName || '').trim().toLowerCase() === activeSchemeKey);
  }, [allRows, activeSchemeKey]);

  const activeSchemeStats = useMemo(() => {
    const totalMembers = activeSchemeAllMembers.length;
    const dueMembers = activeSchemeAllMembers.filter((r) => r.inSelectedMonth !== false);
    const paidMembers = dueMembers.filter((r) => r.monthStatus === 'Paid');
    const partialMembers = dueMembers.filter((r) => r.monthStatus === 'Partial');
    const unpaidMembers = dueMembers.filter((r) => r.monthStatus === 'Unpaid');
    const notDueCount = activeSchemeAllMembers.filter((r) => r.inSelectedMonth === false).length;

    const totalTarget = dueMembers.reduce((s, r) => s + r.monthDue, 0);
    const totalCollected = dueMembers.reduce((s, r) => s + r.monthPaid, 0);
    const totalPending = dueMembers.reduce((s, r) => s + r.monthRemaining, 0);

    return {
      totalMembers,
      dueCount: dueMembers.length,
      paidCount: paidMembers.length,
      partialCount: partialMembers.length,
      unpaidCount: unpaidMembers.length,
      notPaidCount: unpaidMembers.length + partialMembers.length,
      notDueCount,
      totalTarget,
      totalCollected,
      totalPending,
    };
  }, [activeSchemeAllMembers]);

  const handleCreateScheme = async (e: React.FormEvent) => {
    e.preventDefault();
    setSchemeFormError('');
    setSchemeFormSuccess('');

    if (!schemeName.trim()) {
      setSchemeFormError('Please enter Scheme Name');
      return;
    }
    const amt = Number(monthlyAmount);
    if (!amt || amt <= 0) {
      setSchemeFormError('Monthly Amount must be greater than 0');
      return;
    }
    const dur = Math.max(1, Number(durationMonths) || 10);
    const day = Math.min(Math.max(1, Number(dueDay) || 10), 28);

    setCreatingScheme(true);
    try {
      await ChitsApi.createScheme({
        schemeName: schemeName.trim(),
        startDate: startDate || getTodayYmd(),
        durationMonths: dur,
        monthlyAmount: amt,
        dueDay: day,
        status: 'Active',
      });
      setSchemeFormSuccess(`Scheme "${schemeName.trim()}" (${formatInr(amt)}/mo) created!`);
      setSchemeName('');
      setMonthlyAmount('');
      await fetchOverview();
      if (onRefreshDashboard) onRefreshDashboard();
      setTimeout(() => setSchemeFormSuccess(''), 3500);
    } catch (err: any) {
      setSchemeFormError(err?.message || 'Failed to add scheme');
    } finally {
      setCreatingScheme(false);
    }
  };

  const handleDeleteScheme = async (s: ChitSchemeCardSummary) => {
    if (s.schemeId.startsWith('CUSTOM-')) return;
    if (!window.confirm(`Delete scheme "${s.schemeName}"?`)) return;
    try {
      await ChitsApi.deleteScheme(s.schemeId);
      if (activeSchemeKey === s.schemeName.trim().toLowerCase()) {
        setActiveSchemeKey(null);
      }
      await fetchOverview();
      if (onRefreshDashboard) onRefreshDashboard();
    } catch (err: any) {
      alert(err?.message || 'Failed to delete scheme');
    }
  };

  const handleOpenAddMember = (schemeCard?: ChitSchemeCardSummary) => {
    if (schemeCard) {
      setPreselectedScheme({
        schemeId: schemeCard.schemeId.startsWith('CUSTOM-') ? 'custom' : schemeCard.schemeId,
        schemeName: schemeCard.schemeName,
        monthlyAmount: schemeCard.monthlyAmount,
        durationMonths: schemeCard.durationMonths || 10,
        dueDay: schemeCard.dueDay || 10,
        startDate: schemeCard.startDate || getCurrentMonthYm(),
      });
    } else {
      setPreselectedScheme(null);
    }
    setAddMemberOpen(true);
  };

  const handleOpenQuickPay = async (row: ChitMonthlyOverviewRow) => {
    try {
      const details = await ChitsApi.getCustomerCollectionDetails(row.chitCustomerId);
      setPayTargetCustomer(details.customer);
      setPayTargetAllocations(details.allocations || []);
      setPayPreselectAllocId(row.allocationId);
      setPayPreselectInstNum(row.installmentNumber || undefined);
      setPayModalOpen(true);
    } catch (err) {
      console.error('Failed to open payment modal:', err);
      alert('Could not load member scheme schedule.');
    }
  };

  const handlePaymentSuccess = (_payment: ChitPaymentItem, receipt: ChitReceiptItem) => {
    fetchOverview();
    if (onRefreshDashboard) onRefreshDashboard();
    if (receipt && receipt.receiptDataSnapshot) {
      setActiveReceipt(receipt.receiptDataSnapshot as ChitReceiptData);
      setReceiptModalOpen(true);
    }
  };

  const summary = overview?.summary;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {/* ================================================================= */}
      {/* VIEW 2: INSIDE A CLICKED SCHEME -> ADD MEMBER + MEMBERS PAID LIST */}
      {/* ================================================================= */}
      {activeScheme ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* Scheme Detail Top Bar */}
          <Box
            sx={{
              bgcolor: '#FFFFFF',
              border: '1px solid #93C5FD',
              borderRadius: '4px',
              p: 1.3,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.2,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant="outlined"
                startIcon={<ArrowBackRoundedIcon sx={{ fontSize: 15 }} />}
                onClick={() => {
                  setActiveSchemeKey(null);
                  setPaymentStatusFilter('ALL');
                  setMemberSearch('');
                }}
                sx={{
                  height: '30px',
                  fontSize: '12px',
                  fontWeight: 700,
                  textTransform: 'none',
                  borderColor: '#94A3B8',
                  color: '#0F172A',
                  bgcolor: '#F8FAFC',
                }}
              >
                All Schemes
              </Button>

              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Typography sx={{ fontSize: '16px', fontWeight: 900, color: '#0F172A' }}>
                    {activeScheme.schemeName}
                  </Typography>
                  <Chip
                    size="small"
                    label={`${formatInr(activeScheme.monthlyAmount)} / Month`}
                    sx={{ bgcolor: '#1E40AF', color: '#FFFFFF', fontWeight: 800, fontSize: '11.5px', height: '22px' }}
                  />
                  <Chip
                    size="small"
                    label={`${activeScheme.durationMonths} Months`}
                    sx={{ bgcolor: '#EFF6FF', color: '#1E40AF', border: '1px solid #93C5FD', fontWeight: 700, fontSize: '11px', height: '22px' }}
                  />
                </Box>
                <Typography sx={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                  Total Chit Value: {formatInr(activeScheme.totalValue || activeScheme.monthlyAmount * activeScheme.durationMonths)} • Due Day: {activeScheme.dueDay}th of month
                </Typography>
              </Box>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              {/* Month Picker */}
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.6,
                  bgcolor: '#EFF6FF',
                  border: '1px solid #93C5FD',
                  borderRadius: '4px',
                  px: 1,
                  py: 0.3,
                }}
              >
                <CalendarMonthRoundedIcon sx={{ fontSize: 16, color: '#1E40AF' }} />
                <input
                  type="month"
                  value={selectedMonth === 'ALL' ? '' : selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value || getCurrentMonthYm())}
                  style={{
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    fontSize: '12px',
                    fontWeight: 800,
                    color: '#0F172A',
                  }}
                />
              </Box>

              <Button
                size="small"
                onClick={() => setSelectedMonth(getCurrentMonthYm())}
                sx={{
                  height: '28px',
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'none',
                  bgcolor: selectedMonth === getCurrentMonthYm() ? '#1E40AF' : '#F8FAFC',
                  color: selectedMonth === getCurrentMonthYm() ? '#FFFFFF' : '#334155',
                  border: '1px solid #CBD5E1',
                }}
              >
                This Month
              </Button>
              <Button
                size="small"
                onClick={() => setSelectedMonth('ALL')}
                sx={{
                  height: '28px',
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'none',
                  bgcolor: selectedMonth === 'ALL' ? '#1E40AF' : '#F8FAFC',
                  color: selectedMonth === 'ALL' ? '#FFFFFF' : '#334155',
                  border: '1px solid #CBD5E1',
                }}
              >
                All Months
              </Button>

              <Button
                variant="contained"
                size="small"
                startIcon={<PersonAddAlt1RoundedIcon sx={{ fontSize: 16 }} />}
                onClick={() => handleOpenAddMember(activeScheme)}
                sx={{
                  height: '32px',
                  bgcolor: '#741748',
                  color: '#FFFFFF',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  textTransform: 'none',
                  px: 2,
                  '&:hover': { bgcolor: '#580e34' },
                }}
              >
                + Add Member
              </Button>
            </Box>
          </Box>

          {/* 4 KPI Summary Cards: Total Members | Month Target | Paid Count | Not Paid Count */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
              gap: 1.2,
            }}
          >
            <Box
              onClick={() => setPaymentStatusFilter('ALL')}
              sx={{
                bgcolor: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderLeft: '4px solid #741748',
                borderRadius: '4px',
                p: 1.2,
                cursor: 'pointer',
              }}
            >
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                Total Members
              </Typography>
              <Typography sx={{ fontSize: '20px', fontWeight: 900, color: '#741748', mt: 0.2 }}>
                {activeSchemeStats.totalMembers} Members
              </Typography>
            </Box>

            <Box
              sx={{
                bgcolor: '#FFFFFF',
                border: '1px solid #93C5FD',
                borderLeft: '4px solid #1E40AF',
                borderRadius: '4px',
                p: 1.2,
              }}
            >
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                {summary?.selectedMonthLabel || 'This Month'} — Scheme Total
              </Typography>
              <Typography sx={{ fontSize: '20px', fontWeight: 900, color: '#1E3A8A', mt: 0.2 }}>
                {formatInr(activeSchemeStats.totalTarget)}
              </Typography>
            </Box>

            <Box
              onClick={() => setPaymentStatusFilter('PAID')}
              sx={{
                bgcolor: paymentStatusFilter === 'PAID' ? '#ECFDF5' : '#FFFFFF',
                border: `1.5px solid ${paymentStatusFilter === 'PAID' ? '#15803D' : '#86EFAC'}`,
                borderLeft: '4px solid #15803D',
                borderRadius: '4px',
                p: 1.2,
                cursor: 'pointer',
              }}
            >
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#15803D', textTransform: 'uppercase' }}>
                Paid (Amount Kattirukanga)
              </Typography>
              <Typography sx={{ fontSize: '20px', fontWeight: 900, color: '#15803D', mt: 0.2 }}>
                {activeSchemeStats.paidCount} Members • {formatInr(activeSchemeStats.totalCollected)}
              </Typography>
            </Box>

            <Box
              onClick={() => setPaymentStatusFilter('UNPAID')}
              sx={{
                bgcolor: paymentStatusFilter === 'UNPAID' ? '#FEF2F2' : '#FFFFFF',
                border: `1.5px solid ${paymentStatusFilter === 'UNPAID' ? '#DC2626' : '#FCA5A5'}`,
                borderLeft: '4px solid #DC2626',
                borderRadius: '4px',
                p: 1.2,
                cursor: 'pointer',
              }}
            >
              <Typography sx={{ fontSize: '10.5px', fontWeight: 700, color: '#DC2626', textTransform: 'uppercase' }}>
                Not Paid (Ino Kattala)
              </Typography>
              <Typography sx={{ fontSize: '20px', fontWeight: 900, color: '#DC2626', mt: 0.2 }}>
                {activeSchemeStats.notPaidCount} Members • {formatInr(activeSchemeStats.totalPending)}
              </Typography>
            </Box>
          </Box>

          {/* Search & Paid/Unpaid Filter Bar */}
          <Box
            sx={{
              bgcolor: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '4px',
              p: 1,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
            }}
          >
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
                maxWidth: '340px',
              }}
            >
              <SearchRoundedIcon sx={{ fontSize: 16, color: '#64748B', mr: 0.5 }} />
              <input
                type="text"
                placeholder="Search member name, mobile, ID..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '12px' }}
              />
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
              {(
                [
                  { id: 'ALL', label: `All (${activeSchemeStats.totalMembers})`, color: '#1E3A8A', bg: '#EFF6FF' },
                  { id: 'PAID', label: `Paid (${activeSchemeStats.paidCount})`, color: '#15803D', bg: '#DCFCE7' },
                  { id: 'UNPAID', label: `Not Paid (${activeSchemeStats.notPaidCount})`, color: '#DC2626', bg: '#FEE2E2' },
                ] as const
              ).map((pill) => {
                const active = paymentStatusFilter === pill.id;
                return (
                  <Button
                    key={pill.id}
                    size="small"
                    onClick={() => setPaymentStatusFilter(pill.id)}
                    sx={{
                      height: '28px',
                      px: 1.3,
                      fontSize: '11.5px',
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

              <Tooltip title="Refresh Members">
                <IconButton size="small" onClick={fetchOverview} sx={{ color: '#1E3A8A' }}>
                  <RefreshRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
            </Box>
          </Box>

          {/* Members Table inside Selected Scheme */}
          <Paper elevation={0} sx={{ border: '1px solid #94A3B8', borderRadius: '4px', overflow: 'hidden' }}>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                    <TableCell sx={{ fontSize: '11.5px', fontWeight: 800, width: '44px', textAlign: 'center' }}>#</TableCell>
                    <TableCell sx={{ fontSize: '11.5px', fontWeight: 800, width: '85px' }}>ID</TableCell>
                    <TableCell sx={{ fontSize: '11.5px', fontWeight: 800 }}>Member Name &amp; Mobile</TableCell>
                    <TableCell sx={{ fontSize: '11.5px', fontWeight: 800 }}>Month / Schedule</TableCell>
                    <TableCell align="center" sx={{ fontSize: '11.5px', fontWeight: 800, width: '75px' }}>Persons</TableCell>
                    <TableCell align="right" sx={{ fontSize: '11.5px', fontWeight: 800, width: '115px', color: '#1E3A8A' }}>Due (₹)</TableCell>
                    <TableCell align="right" sx={{ fontSize: '11.5px', fontWeight: 800, width: '115px', color: '#15803D' }}>Paid (₹)</TableCell>
                    <TableCell align="right" sx={{ fontSize: '11.5px', fontWeight: 800, width: '115px', color: '#DC2626' }}>Balance (₹)</TableCell>
                    <TableCell align="center" sx={{ fontSize: '11.5px', fontWeight: 800, width: '115px' }}>Status</TableCell>
                    <TableCell align="center" sx={{ fontSize: '11.5px', fontWeight: 800, width: '165px' }}>Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={10} align="center" sx={{ py: 5 }}>
                        <CircularProgress size={26} sx={{ color: '#741748' }} />
                      </TableCell>
                    </TableRow>
                  ) : activeSchemeMembers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} align="center" sx={{ py: 5 }}>
                        <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#64748B', mb: 1 }}>
                          {activeSchemeStats.totalMembers === 0
                            ? `No members added to "${activeScheme.schemeName}" yet.`
                            : 'No members match the selected filter.'}
                        </Typography>
                        {activeSchemeStats.totalMembers === 0 && (
                          <Button
                            size="small"
                            variant="contained"
                            startIcon={<PersonAddAlt1RoundedIcon sx={{ fontSize: 15 }} />}
                            onClick={() => handleOpenAddMember(activeScheme)}
                            sx={{ bgcolor: '#741748', textTransform: 'none', fontWeight: 700 }}
                          >
                            + Add First Member
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {activeSchemeMembers.map((r, idx) => {
                        const isPaid = r.monthStatus === 'Paid';
                        const isPartial = r.monthStatus === 'Partial';
                        const isNotDue = r.monthStatus === 'Not Due';
                        return (
                          <TableRow
                            key={r.allocationId}
                            sx={{
                              bgcolor: isPaid ? '#F0FDF4' : isPartial ? '#FFFBEB' : '#FFFFFF',
                              '&:hover': { bgcolor: isPaid ? '#DCFCE7' : isPartial ? '#FEF3C7' : '#F8FAFC' },
                            }}
                          >
                            <TableCell align="center" sx={{ fontSize: '11.5px', fontWeight: 700, color: '#64748B' }}>
                              {idx + 1}
                            </TableCell>
                            <TableCell sx={{ fontSize: '11.5px', fontWeight: 800, color: '#1E40AF' }}>
                              {r.chitCustomerId}
                            </TableCell>
                            <TableCell>
                              <Typography sx={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A' }}>
                                {r.customerName}
                              </Typography>
                              <Typography sx={{ fontSize: '11px', color: '#475569', fontWeight: 600 }}>
                                {r.mobile}{r.city ? ` • ${r.city}` : ''}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#334155' }}>
                                {r.monthLabel}
                              </Typography>
                              {r.lastPaymentDateStr && (
                                <Typography sx={{ fontSize: '10.5px', color: '#15803D', fontWeight: 700 }}>
                                  Paid on: {r.lastPaymentDateStr}
                                </Typography>
                              )}
                            </TableCell>
                            <TableCell align="center" sx={{ fontSize: '12px', fontWeight: 800, color: '#741748' }}>
                              {r.personCount}
                            </TableCell>
                            <TableCell align="right" sx={{ fontSize: '12.5px', fontWeight: 800, color: '#1E3A8A' }}>
                              {formatInr(r.monthDue)}
                            </TableCell>
                            <TableCell align="right" sx={{ fontSize: '12.5px', fontWeight: 800, color: '#15803D' }}>
                              {formatInr(r.monthPaid)}
                            </TableCell>
                            <TableCell
                              align="right"
                              sx={{
                                fontSize: '12.5px',
                                fontWeight: 800,
                                color: r.monthRemaining > 0 ? '#DC2626' : '#15803D',
                              }}
                            >
                              {formatInr(r.monthRemaining)}
                            </TableCell>
                            <TableCell align="center">
                              {isPaid ? (
                                <Chip
                                  size="small"
                                  icon={<CheckCircleRoundedIcon sx={{ fontSize: '14px !important', color: '#15803D !important' }} />}
                                  label="Paid"
                                  sx={{ bgcolor: '#DCFCE7', color: '#15803D', border: '1px solid #86EFAC', fontWeight: 800, fontSize: '11px', height: '22px' }}
                                />
                              ) : isPartial ? (
                                <Chip
                                  size="small"
                                  label="Partial"
                                  sx={{ bgcolor: '#FEF3C7', color: '#B45309', border: '1px solid #FCD34D', fontWeight: 800, fontSize: '11px', height: '22px' }}
                                />
                              ) : isNotDue ? (
                                <Chip
                                  size="small"
                                  label="Upcoming"
                                  sx={{ bgcolor: '#F1F5F9', color: '#475569', border: '1px solid #CBD5E1', fontWeight: 700, fontSize: '11px', height: '22px' }}
                                />
                              ) : (
                                <Chip
                                  size="small"
                                  icon={<CancelRoundedIcon sx={{ fontSize: '14px !important', color: '#DC2626 !important' }} />}
                                  label="Not Paid"
                                  sx={{ bgcolor: '#FEE2E2', color: '#DC2626', border: '1px solid #FCA5A5', fontWeight: 800, fontSize: '11px', height: '22px' }}
                                />
                              )}
                            </TableCell>
                            <TableCell align="center">
                              <Box sx={{ display: 'flex', justifyContent: 'center', gap: 0.6 }}>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() => {
                                    setSelectedCustomerId(r.chitCustomerId);
                                    setDetailsModalOpen(true);
                                  }}
                                  startIcon={<VisibilityOutlinedIcon sx={{ fontSize: 13 }} />}
                                  sx={{
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    height: '24px',
                                    borderColor: '#741748',
                                    color: '#741748',
                                    textTransform: 'none',
                                    px: 0.8,
                                  }}
                                >
                                  Details
                                </Button>

                                {!isPaid && (
                                  <Button
                                    size="small"
                                    variant="contained"
                                    onClick={() => handleOpenQuickPay(r)}
                                    startIcon={<PaymentsRoundedIcon sx={{ fontSize: 13 }} />}
                                    sx={{
                                      fontSize: '11px',
                                      fontWeight: 700,
                                      height: '24px',
                                      bgcolor: '#059669',
                                      color: '#FFFFFF',
                                      textTransform: 'none',
                                      px: 0.9,
                                      '&:hover': { bgcolor: '#047857' },
                                    }}
                                  >
                                    Pay
                                  </Button>
                                )}
                              </Box>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                      <TableRow sx={{ bgcolor: '#F1F5F9' }}>
                        <TableCell colSpan={5} sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12px', color: '#0F172A' }}>
                          Scheme Total ({activeSchemeMembers.length} Members):
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 900, fontSize: '12.5px', color: '#1E3A8A' }}>
                          {formatInr(activeSchemeMembers.reduce((s, r) => s + r.monthDue, 0))}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 900, fontSize: '12.5px', color: '#15803D' }}>
                          {formatInr(activeSchemeMembers.reduce((s, r) => s + r.monthPaid, 0))}
                        </TableCell>
                        <TableCell align="right" sx={{ fontWeight: 900, fontSize: '12.5px', color: '#DC2626' }}>
                          {formatInr(activeSchemeMembers.reduce((s, r) => s + r.monthRemaining, 0))}
                        </TableCell>
                        <TableCell colSpan={2} />
                      </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Box>
      ) : (
        /* ================================================================= */
        /* VIEW 1: TOP ADD SCHEME + SCHEME DIV CARDS BELOW                   */
        /* ================================================================= */
        <>
          {/* Top Inline Add Scheme Card (always accessible right on open) */}
          <Paper elevation={0} sx={{ border: '1px solid #93C5FD', borderRadius: '4px', overflow: 'hidden', bgcolor: '#FFFFFF' }}>
            <Box
              sx={{
                background: 'linear-gradient(180deg, #EFF6FF 0%, #DBEAFE 100%)',
                borderBottom: addFormOpen ? '1px solid #93C5FD' : 'none',
                px: 1.5,
                py: 0.75,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 1,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                <AddCircleOutlineRoundedIcon sx={{ fontSize: 18, color: '#1E40AF' }} />
                <Typography sx={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>
                  Add New Chit Scheme
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<PersonAddAlt1RoundedIcon sx={{ fontSize: 15 }} />}
                  onClick={() => handleOpenAddMember()}
                  sx={{
                    height: '28px',
                    bgcolor: '#741748',
                    color: '#FFFFFF',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    textTransform: 'none',
                    px: 1.5,
                    '&:hover': { bgcolor: '#580e34' },
                  }}
                >
                  + Add Customer
                </Button>
                <Button
                  size="small"
                  onClick={() => setAddFormOpen((v) => !v)}
                  sx={{
                    height: '28px',
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'none',
                    color: '#1E40AF',
                  }}
                >
                  {addFormOpen ? 'Hide Form' : '+ Add Scheme'}
                </Button>
              </Box>
            </Box>

            {addFormOpen && (
              <Box component="form" onSubmit={handleCreateScheme} sx={{ p: 1.5 }}>
                {schemeFormError && (
                  <Alert severity="error" sx={{ mb: 1, py: 0.2, fontSize: '12px' }}>
                    {schemeFormError}
                  </Alert>
                )}
                {schemeFormSuccess && (
                  <Alert severity="success" sx={{ mb: 1, py: 0.2, fontSize: '12px' }}>
                    {schemeFormSuccess}
                  </Alert>
                )}

                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: '2fr 1.2fr 1fr 1.2fr 0.9fr auto' },
                    gap: 1.2,
                    alignItems: 'end',
                  }}
                >
                  <Box>
                    <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                      Scheme Name <span style={{ color: '#DC2626' }}>*</span>
                    </Typography>
                    <input
                      type="text"
                      className="erp-input"
                      placeholder="e.g. Deepavali 2026 Scheme"
                      value={schemeName}
                      onChange={(e) => setSchemeName(e.target.value)}
                      style={{ width: '100%', fontWeight: 700, height: '32px' }}
                      required
                    />
                  </Box>

                  <Box>
                    <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#15803D', mb: 0.3 }}>
                      Monthly Amount (₹) <span style={{ color: '#DC2626' }}>*</span>
                    </Typography>
                    <input
                      type="number"
                      className="erp-input"
                      placeholder="e.g. 1000"
                      min="1"
                      value={monthlyAmount}
                      onChange={(e) => setMonthlyAmount(e.target.value)}
                      style={{ width: '100%', fontWeight: 800, color: '#15803D', height: '32px' }}
                      required
                    />
                  </Box>

                  <Box>
                    <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                      Months <span style={{ color: '#DC2626' }}>*</span>
                    </Typography>
                    <input
                      type="number"
                      className="erp-input"
                      min="1"
                      max="60"
                      value={durationMonths}
                      onChange={(e) => setDurationMonths(e.target.value)}
                      style={{ width: '100%', fontWeight: 700, height: '32px' }}
                      required
                    />
                  </Box>

                  <Box>
                    <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                      Start Date
                    </Typography>
                    <input
                      type="date"
                      className="erp-input"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      style={{ width: '100%', height: '32px' }}
                    />
                  </Box>

                  <Box>
                    <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569', mb: 0.3 }}>
                      Due Day
                    </Typography>
                    <input
                      type="number"
                      className="erp-input"
                      min="1"
                      max="28"
                      value={dueDay}
                      onChange={(e) => setDueDay(e.target.value)}
                      style={{ width: '100%', height: '32px' }}
                    />
                  </Box>

                  <Button
                    type="submit"
                    variant="contained"
                    disabled={creatingScheme}
                    startIcon={
                      creatingScheme ? <CircularProgress size={14} color="inherit" /> : <AddCircleOutlineRoundedIcon sx={{ fontSize: 16 }} />
                    }
                    sx={{
                      height: '32px',
                      bgcolor: '#15803D',
                      color: '#FFFFFF',
                      fontSize: '12px',
                      fontWeight: 800,
                      textTransform: 'none',
                      px: 2,
                      whiteSpace: 'nowrap',
                      '&:hover': { bgcolor: '#166534' },
                    }}
                  >
                    + Add Scheme
                  </Button>
                </Box>
              </Box>
            )}
          </Paper>

          {/* Month Filter + Amount-Wise Filter Strip */}
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              p: 1,
              bgcolor: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '4px',
            }}
          >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.8 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  bgcolor: '#EFF6FF',
                  border: '1px solid #93C5FD',
                  borderRadius: '4px',
                  px: 0.9,
                  py: 0.25,
                }}
              >
                <CalendarMonthRoundedIcon sx={{ fontSize: 15, color: '#1E40AF' }} />
                <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#1E40AF' }}>Month:</Typography>
                <input
                  type="month"
                  value={selectedMonth === 'ALL' ? '' : selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value || getCurrentMonthYm())}
                  style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: '11.5px', fontWeight: 800 }}
                />
              </Box>

              <Button
                size="small"
                onClick={() => setSelectedMonth(getCurrentMonthYm())}
                sx={{
                  height: '26px',
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'none',
                  bgcolor: selectedMonth === getCurrentMonthYm() ? '#1E40AF' : '#F8FAFC',
                  color: selectedMonth === getCurrentMonthYm() ? '#FFFFFF' : '#334155',
                  border: '1px solid #CBD5E1',
                }}
              >
                This Month
              </Button>
              <Button
                size="small"
                onClick={() => setSelectedMonth('ALL')}
                sx={{
                  height: '26px',
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'none',
                  bgcolor: selectedMonth === 'ALL' ? '#1E40AF' : '#F8FAFC',
                  color: selectedMonth === 'ALL' ? '#FFFFFF' : '#334155',
                  border: '1px solid #CBD5E1',
                }}
              >
                All Months
              </Button>

              {distinctSchemeAmounts.length > 0 && (
                <>
                  <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#475569', ml: 0.8 }}>
                    Amount:
                  </Typography>
                  <Button
                    size="small"
                    onClick={() => setSelectedAmountFilter('ALL')}
                    sx={{
                      height: '26px',
                      fontSize: '11px',
                      fontWeight: 800,
                      textTransform: 'none',
                      bgcolor: selectedAmountFilter === 'ALL' ? '#741748' : '#F8FAFC',
                      color: selectedAmountFilter === 'ALL' ? '#FFFFFF' : '#334155',
                      border: `1px solid ${selectedAmountFilter === 'ALL' ? '#741748' : '#CBD5E1'}`,
                    }}
                  >
                    All ({schemes.length})
                  </Button>
                  {distinctSchemeAmounts.map((d) => (
                    <Button
                      key={d.amount}
                      size="small"
                      onClick={() => setSelectedAmountFilter(d.amount)}
                      sx={{
                        height: '26px',
                        fontSize: '11px',
                        fontWeight: 800,
                        textTransform: 'none',
                        bgcolor: selectedAmountFilter === d.amount ? '#1E40AF' : '#EFF6FF',
                        color: selectedAmountFilter === d.amount ? '#FFFFFF' : '#1E3A8A',
                        border: `1px solid ${selectedAmountFilter === d.amount ? '#1E40AF' : '#93C5FD'}`,
                      }}
                    >
                      {formatInr(d.amount)} ({d.count})
                    </Button>
                  ))}
                </>
              )}
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  bgcolor: '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  borderRadius: '4px',
                  px: 1,
                  height: '28px',
                  width: '200px',
                }}
              >
                <SearchRoundedIcon sx={{ fontSize: 15, color: '#64748B', mr: 0.5 }} />
                <input
                  type="text"
                  placeholder="Search scheme..."
                  value={schemeSearch}
                  onChange={(e) => setSchemeSearch(e.target.value)}
                  style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: '11.5px' }}
                />
              </Box>
              <IconButton size="small" onClick={fetchOverview} sx={{ color: '#1E3A8A' }} title="Refresh">
                <RefreshRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Box>
          </Box>

          {/* Scheme Cards Grid (side-by-side 3 per row, wraps down) */}
          {loading ? (
            <Box sx={{ py: 6, textAlign: 'center', bgcolor: '#FFFFFF', borderRadius: '4px', border: '1px solid #CBD5E1' }}>
              <CircularProgress size={28} sx={{ color: '#741748' }} />
            </Box>
          ) : filteredSchemes.length === 0 ? (
            <Paper elevation={0} sx={{ border: '1px solid #CBD5E1', p: 4, textAlign: 'center' }}>
              <Typography sx={{ fontSize: '13.5px', fontWeight: 700, color: '#475569' }}>
                No Chit Schemes created yet. Use the &quot;Add New Chit Scheme&quot; form above to add your first scheme!
              </Typography>
            </Paper>
          ) : (
            <Box
              sx={{
                bgcolor: '#FFFFFF',
                border: '1px solid #B0C4DE',
                borderRadius: '4px',
                p: 1.3,
              }}
            >
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' },
                  gap: 1.3,
                }}
              >
                {filteredSchemes.map((s) => {
                  const notPaidCnt = s.unpaidCount + s.partialCount;
                  return (
                    <Box
                      key={s.schemeId + s.schemeName}
                      onClick={() => {
                        setActiveSchemeKey(s.schemeName.trim().toLowerCase());
                        setPaymentStatusFilter('ALL');
                        setMemberSearch('');
                      }}
                      sx={{
                        border: '1.5px solid #93C5FD',
                        borderLeft: '5px solid #741748',
                        borderRadius: '6px',
                        p: 1.4,
                        bgcolor: '#FAFCFF',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 1,
                        '&:hover': {
                          bgcolor: '#EFF6FF',
                          borderColor: '#1E40AF',
                          boxShadow: '0 4px 12px rgba(30, 64, 175, 0.12)',
                          transform: 'translateY(-1px)',
                        },
                      }}
                    >
                      {/* Top: Scheme Name + Amount Pill + Delete icon */}
                      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
                        <Box>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7, flexWrap: 'wrap' }}>
                            <Typography sx={{ fontSize: '15px', fontWeight: 900, color: '#0F172A', lineHeight: 1.25 }}>
                              {s.schemeName}
                            </Typography>
                            <Chip
                              size="small"
                              label={`${formatInr(s.monthlyAmount)} / mo`}
                              sx={{ bgcolor: '#1E40AF', color: '#FFFFFF', fontWeight: 800, fontSize: '10.5px', height: '20px' }}
                            />
                          </Box>
                          <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#64748B', mt: 0.25 }}>
                            {s.durationMonths} Months • Due {s.dueDay}th
                          </Typography>
                        </Box>

                        {!s.schemeId.startsWith('CUSTOM-') && (
                          <Tooltip title="Delete Scheme">
                            <IconButton
                              size="small"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteScheme(s);
                              }}
                              sx={{ color: '#94A3B8', p: 0.3, '&:hover': { color: '#DC2626' } }}
                            >
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Tooltip>
                        )}
                      </Box>

                      {/* Middle: Monthly Amount & Members Count */}
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          bgcolor: '#FFFFFF',
                          border: '1px solid #E2E8F0',
                          borderRadius: '4px',
                          px: 1.1,
                          py: 0.8,
                        }}
                      >
                        <Box>
                          <Typography sx={{ fontSize: '10px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                            Scheme Amount
                          </Typography>
                          <Typography sx={{ fontSize: '17px', fontWeight: 900, color: '#15803D' }}>
                            {formatInr(s.monthlyAmount)} <span style={{ fontSize: '11px', color: '#475569' }}>/ mo</span>
                          </Typography>
                        </Box>

                        <Box sx={{ textAlign: 'right' }}>
                          <Typography sx={{ fontSize: '10px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                            Members
                          </Typography>
                          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.4 }}>
                            <PeopleAltRoundedIcon sx={{ fontSize: 16, color: '#741748' }} />
                            <Typography sx={{ fontSize: '17px', fontWeight: 900, color: '#741748' }}>
                              {s.membersCount}
                            </Typography>
                          </Box>
                        </Box>
                      </Box>

                      {/* Bottom: Paid vs Not Paid Pills + Target/Paid/Bal + Click CTA */}
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                        <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                          {summary?.selectedMonthLabel}: Paid{' '}
                          <span style={{ color: '#15803D', fontWeight: 800 }}>{formatInr(s.collectedThisMonth)}</span>
                          {' • '}Bal{' '}
                          <span style={{ color: s.pendingThisMonth > 0 ? '#DC2626' : '#15803D', fontWeight: 800 }}>
                            {formatInr(s.pendingThisMonth)}
                          </span>
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 0.6 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                            <Chip
                              size="small"
                              label={`${s.paidCount} Paid`}
                              sx={{ bgcolor: '#DCFCE7', color: '#15803D', fontWeight: 800, fontSize: '10.5px', height: '20px' }}
                            />
                            <Chip
                              size="small"
                              label={`${notPaidCnt} Not Paid`}
                              sx={{ bgcolor: '#FEE2E2', color: '#DC2626', fontWeight: 800, fontSize: '10.5px', height: '20px' }}
                            />
                          </Box>
                          <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#1E40AF' }}>
                            Open &amp; Add Member →
                          </Typography>
                        </Box>
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          )}
        </>
      )}

      {/* Modals */}
      <AddChitCustomerModal
        open={addMemberOpen}
        onClose={() => {
          setAddMemberOpen(false);
          setPreselectedScheme(null);
        }}
        preselectedScheme={preselectedScheme}
        onSuccess={() => {
          setAddMemberOpen(false);
          setPreselectedScheme(null);
          fetchOverview();
          if (onRefreshDashboard) onRefreshDashboard();
        }}
      />

      <ChitCustomerDetailsModal
        open={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        customerId={selectedCustomerId}
        onDataChanged={() => {
          fetchOverview();
          if (onRefreshDashboard) onRefreshDashboard();
        }}
      />

      <RecordChitPaymentModal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        customer={payTargetCustomer}
        allocations={payTargetAllocations}
        preselectedAllocationId={payPreselectAllocId}
        preselectedInstallmentNumber={payPreselectInstNum}
        onPaymentSuccess={handlePaymentSuccess}
      />

      <ChitReceiptModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        receipt={activeReceipt}
      />
    </Box>
  );
};
