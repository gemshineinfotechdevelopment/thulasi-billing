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
  Tooltip,
  Snackbar,
  Alert,
} from '@mui/material';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { WholesaleCustomersApi, type WholesaleCustomerRecord } from '../../services/api';
import { WholesaleCustomerFormModal } from './WholesaleCustomerFormModal';
import { WholesaleSubNavBar, type WholesaleModuleTab } from './WholesaleSubNavBar';
import { formatDisplayDate, formatInr, getBalanceMeta } from './wholesaleFormatters';

interface WholesaleCustomersPageProps {
  onNavigateModule?: (tab: WholesaleModuleTab) => void;
  onViewCustomerLedger?: (customerId: string) => void;
  onReceivePayment?: (customerId: string) => void;
}

export const WholesaleCustomersPage: FC<WholesaleCustomersPageProps> = ({
  onNavigateModule,
  onViewCustomerLedger,
  onReceivePayment,
}) => {
  const [customers, setCustomers] = useState<WholesaleCustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<WholesaleCustomerRecord | null>(null);
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const data = await WholesaleCustomersApi.getAll();
      setCustomers(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Failed to load wholesale customers.',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
    const onRefresh = () => fetchCustomers();
    window.addEventListener('thulasi_wholesale_customers_updated', onRefresh);
    window.addEventListener('thulasi_wholesale_ledger_updated', onRefresh);
    return () => {
      window.removeEventListener('thulasi_wholesale_customers_updated', onRefresh);
      window.removeEventListener('thulasi_wholesale_ledger_updated', onRefresh);
    };
  }, []);

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const match =
          (c.customerName || '').toLowerCase().includes(term) ||
          (c.companyName || '').toLowerCase().includes(term) ||
          (c.mobileNumber || '').toLowerCase().includes(term) ||
          (c.city || '').toLowerCase().includes(term) ||
          (c.state || '').toLowerCase().includes(term) ||
          (c.gstNumber || '').toLowerCase().includes(term) ||
          (c.idCode || '').toLowerCase().includes(term);
        if (!match) return false;
      }
      return true;
    });
  }, [customers, searchTerm]);

  const totalPendingReceivable = useMemo(() => {
    return filteredCustomers.reduce((sum, c) => {
      const bal = Number(c.outstandingBalance) || 0;
      return bal > 0 ? sum + bal : sum;
    }, 0);
  }, [filteredCustomers]);

  const handleOpenAdd = () => {
    setEditingCustomer(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (customer: WholesaleCustomerRecord) => {
    setEditingCustomer(customer);
    setModalOpen(true);
  };

  const handleDelete = async (customer: WholesaleCustomerRecord) => {
    if (!window.confirm(`Delete wholesale customer "${customer.customerName}"?`)) return;
    try {
      await WholesaleCustomersApi.delete(customer._id);
      setToast({
        open: true,
        message: `Deleted "${customer.customerName}" successfully.`,
        severity: 'success',
      });
      fetchCustomers();
    } catch (err: any) {
      setToast({
        open: true,
        message: err?.message || 'Could not delete customer.',
        severity: 'error',
      });
    }
  };

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      <WholesaleSubNavBar activeModule="Wholesale Customers" onNavigate={onNavigateModule} />

      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #9BB3CC',
          borderRadius: '4px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          overflow: 'hidden',
        }}
      >
        {/* Header Bar */}
        <Box
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            px: 1.5,
            py: 0.9,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <PeopleAltRoundedIcon sx={{ fontSize: 20, color: '#1E40AF' }} />
            <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
              Master – Wholesale Customers
            </Typography>
            <Chip
              size="small"
              label={`${filteredCustomers.length} Customers`}
              sx={{ bgcolor: '#1E3A8A', color: '#FFFFFF', fontWeight: 700, fontSize: '11px', height: '22px' }}
            />
            <Chip
              size="small"
              label={`Pending Receivable: ${formatInr(totalPendingReceivable)}`}
              sx={{
                bgcolor: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#B91C1C',
                fontWeight: 800,
                fontSize: '11px',
                height: '22px',
              }}
            />
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
            <Button
              size="small"
              onClick={fetchCustomers}
              startIcon={<RefreshRoundedIcon sx={{ fontSize: 15 }} />}
              sx={{
                height: '28px',
                bgcolor: '#EDF4FB',
                border: '1px solid #94A3B8',
                color: '#0F172A',
                fontWeight: 700,
                fontSize: '11.5px',
                textTransform: 'none',
              }}
            >
              Refresh
            </Button>
            <Button
              size="small"
              variant="contained"
              onClick={handleOpenAdd}
              startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
              sx={{
                height: '28px',
                bgcolor: '#1E3A8A',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '12px',
                textTransform: 'none',
                '&:hover': { bgcolor: '#1E40AF' },
              }}
            >
              Add Wholesale Customer
            </Button>
          </Box>
        </Box>

        {/* Search & Filter Toolbar */}
        <Box
          sx={{
            px: 1.5,
            py: 1,
            bgcolor: '#F8FAFC',
            borderBottom: '1px solid #CBD5E1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.6,
              bgcolor: '#FFFFFF',
              border: '1px solid #94A3B8',
              borderRadius: '3px',
              px: 1,
              py: 0.35,
              minWidth: { xs: '100%', sm: '340px' },
            }}
          >
            <SearchRoundedIcon sx={{ fontSize: 16, color: '#64748B' }} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by customer, company, mobile, city, GST..."
              style={{
                border: 'none',
                outline: 'none',
                width: '100%',
                fontSize: '12px',
                background: 'transparent',
              }}
            />
            {searchTerm && (
              <IconButton size="small" onClick={() => setSearchTerm('')} sx={{ p: 0.2 }}>
                <ClearRoundedIcon sx={{ fontSize: 14 }} />
              </IconButton>
            )}
          </Box>
        </Box>

        {/* Table */}
        <TableContainer sx={{ maxHeight: 'calc(100vh - 250px)' }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Code</TableCell>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Customer / Company</TableCell>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Mobile</TableCell>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>City / State</TableCell>
                <TableCell sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>GSTIN</TableCell>
                <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Opening Balance</TableCell>
                <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Wholesale Bills</TableCell>
                <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Payments</TableCell>
                <TableCell align="right" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Outstanding</TableCell>
                <TableCell align="center" sx={{ bgcolor: '#E2E8F0', fontWeight: 800, fontSize: '11.5px' }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 5 }}>
                    <CircularProgress size={26} />
                  </TableCell>
                </TableRow>
              ) : filteredCustomers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 5, color: '#64748B', fontSize: '12.5px' }}>
                    No wholesale customers found. Click "Add Wholesale Customer" to create one.
                  </TableCell>
                </TableRow>
              ) : (
                filteredCustomers.map((c) => {
                  const balMeta = getBalanceMeta(c.outstandingBalance);
                  return (
                    <TableRow key={c._id} hover sx={{ '& td': { fontSize: '12px', py: 0.8 } }}>
                      <TableCell sx={{ fontWeight: 700, color: '#1E40AF', whiteSpace: 'nowrap' }}>
                        {c.idCode || '-'}
                      </TableCell>
                      <TableCell>
                        <Typography sx={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A' }}>
                          {c.customerName || c.companyName || c.idCode || '-'}
                        </Typography>
                        {c.customerName && c.companyName && (
                          <Typography sx={{ fontSize: '11px', color: '#475569' }}>
                            {c.companyName}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Box>{c.mobileNumber || '-'}</Box>
                      </TableCell>
                      <TableCell>
                        <Box>{[c.city, c.state].filter(Boolean).join(', ') || '-'}</Box>
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '11.5px' }}>
                        {c.gstNumber || '-'}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Typography sx={{ fontSize: '12px', fontWeight: 700 }}>
                          {formatInr(c.openingBalance)}{' '}
                          <span style={{ color: c.openingBalanceType === 'DEBIT' ? '#B91C1C' : '#1D4ED8', fontSize: '10.5px' }}>
                            {c.openingBalanceType === 'DEBIT' ? 'Dr' : 'Cr'}
                          </span>
                        </Typography>
                        <Typography sx={{ fontSize: '10px', color: '#64748B' }}>
                          {formatDisplayDate(c.openingBalanceDate)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {formatInr(c.totalBills || 0)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, color: '#15803D', whiteSpace: 'nowrap' }}>
                        {formatInr(c.totalPayments || 0)}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Chip
                          size="small"
                          label={balMeta.label}
                          sx={{
                            bgcolor: balMeta.bgColor,
                            color: balMeta.textColor,
                            border: `1px solid ${balMeta.borderColor}`,
                            fontWeight: 800,
                            fontSize: '11.5px',
                            height: '22px',
                          }}
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                        <Tooltip title="View Customer Ledger">
                          <IconButton
                            size="small"
                            onClick={() => onViewCustomerLedger && onViewCustomerLedger(c._id)}
                            sx={{ color: '#1E40AF' }}
                          >
                            <ReceiptLongRoundedIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Receive Payment">
                          <IconButton
                            size="small"
                            onClick={() => onReceivePayment && onReceivePayment(c._id)}
                            sx={{ color: '#15803D' }}
                          >
                            <PaymentsRoundedIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Edit Customer">
                          <IconButton size="small" onClick={() => handleOpenEdit(c)} sx={{ color: '#D97706' }}>
                            <EditRoundedIcon sx={{ fontSize: 17 }} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Customer">
                          <IconButton size="small" onClick={() => handleDelete(c)} sx={{ color: '#DC2626' }}>
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 17 }} />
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
      </Box>

      <WholesaleCustomerFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingCustomer={editingCustomer}
        onSaved={(saved) => {
          setToast({
            open: true,
            message: `${editingCustomer ? 'Updated' : 'Created'} wholesale customer "${saved.customerName || saved.companyName || saved.idCode || 'Customer'}" successfully.`,
            severity: 'success',
          });
          fetchCustomers();
        }}
      />

      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast((p) => ({ ...p, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={toast.severity} onClose={() => setToast((p) => ({ ...p, open: false }))}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
