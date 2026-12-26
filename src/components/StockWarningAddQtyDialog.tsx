import { useEffect, useState, type FC } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  CircularProgress,
} from '@mui/material';
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';

export interface StockWarningItem {
  productId?: string;
  slNo?: number | string;
  name: string;
  requestedQty: number | string;
  availableStock?: number;
  unit?: string;
  issue: 'MISSING_QTY' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK';
}

interface StockWarningAddQtyDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  message: string;
  items: StockWarningItem[];
  isWholesale?: boolean;
  onAddStock: (
    item: StockWarningItem,
    addQty: number
  ) => Promise<{ ok: boolean; newAvailable?: number; error?: string }>;
}

export const StockWarningAddQtyDialog: FC<StockWarningAddQtyDialogProps> = ({
  open,
  onClose,
  title,
  subtitle,
  message,
  items,
  isWholesale = false,
  onAddStock,
}) => {
  const [addInputs, setAddInputs] = useState<Record<number, string>>({});
  const [updatingIdx, setUpdatingIdx] = useState<number | null>(null);
  const [resolvedStock, setResolvedStock] = useState<Record<number, number>>({});
  const [actionMsg, setActionMsg] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (open) {
      const nextInputs: Record<number, string> = {};
      items.forEach((item, idx) => {
        const reqNum = parseFloat(String(item.requestedQty)) || 1;
        const availNum = item.availableStock ?? 0;
        const suggested = item.issue === 'MISSING_QTY' ? 1 : Math.max(1, Math.ceil(reqNum - availNum));
        nextInputs[idx] = String(suggested);
      });
      setAddInputs(nextInputs);
      setResolvedStock({});
      setUpdatingIdx(null);
      setActionMsg(null);
    }
  }, [open, items]);

  const handleConfirmAddStock = async (item: StockWarningItem, idx: number) => {
    const qtyToAdd = parseFloat(addInputs[idx] || '0');
    if (isNaN(qtyToAdd) || qtyToAdd <= 0) {
      setActionMsg({ text: 'Please enter a valid stock quantity greater than 0.', isError: true });
      return;
    }

    setUpdatingIdx(idx);
    setActionMsg(null);
    try {
      const result = await onAddStock(item, qtyToAdd);
      if (result.ok) {
        const updatedAvail = result.newAvailable ?? (item.availableStock ?? 0) + qtyToAdd;
        setResolvedStock((prev) => ({ ...prev, [idx]: updatedAvail }));
        const reqNum = parseFloat(String(item.requestedQty)) || 1;
        const remainingNeeded = Math.max(0, Math.ceil(reqNum - updatedAvail));
        setAddInputs((prev) => ({
          ...prev,
          [idx]: remainingNeeded > 0 ? String(remainingNeeded) : '0',
        }));
        setActionMsg({
          text: `Added +${qtyToAdd} stock to "${item.name}". Now ${updatedAvail} qty available.`,
          isError: false,
        });
      } else {
        setActionMsg({
          text: result.error || `Failed to update stock for "${item.name}".`,
          isError: true,
        });
      }
    } catch (err: any) {
      setActionMsg({
        text: err?.message || `Failed to update stock for "${item.name}".`,
        isError: true,
      });
    } finally {
      setUpdatingIdx(null);
    }
  };

  const hasStockIssues = items.some(
    (it) => it.issue === 'OUT_OF_STOCK' || it.issue === 'INSUFFICIENT_STOCK'
  );

  const allResolved =
    items.length > 0 &&
    items.every((item, idx) => {
      if (item.issue === 'MISSING_QTY') return false;
      const avail = resolvedStock[idx] !== undefined ? resolvedStock[idx] : (item.availableStock ?? 0);
      const req = parseFloat(String(item.requestedQty)) || 1;
      return avail > 0 && avail >= req;
    });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: '8px',
            border: allResolved ? '2px solid #16A34A' : '2px solid #EF4444',
            boxShadow: allResolved
              ? '0 10px 40px rgba(22, 163, 74, 0.2)'
              : '0 10px 40px rgba(239, 68, 68, 0.25)',
            overflow: 'hidden',
          },
        },
      }}
    >
      <DialogTitle
        sx={{
          bgcolor: allResolved ? '#F0FDF4' : '#FEF2F2',
          borderBottom: allResolved ? '1px solid #BBF7D0' : '1px solid #FEE2E2',
          py: 1.5,
          px: 2.5,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
        }}
      >
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            bgcolor: allResolved ? '#DCFCE7' : '#FEE2E2',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '20px',
            flexShrink: 0,
          }}
        >
          {allResolved ? '✅' : '⚠️'}
        </Box>
        <Box sx={{ flexGrow: 1 }}>
          <Typography sx={{ fontWeight: 800, fontSize: '15px', color: allResolved ? '#166534' : '#991B1B' }}>
            {allResolved ? 'Stock Updated Successfully' : title}
          </Typography>
          {subtitle && (
            <Typography sx={{ fontSize: '11.5px', color: allResolved ? '#15803D' : '#B91C1C', fontWeight: 500 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
      </DialogTitle>

      <DialogContent sx={{ p: 2.5 }}>
        <Typography sx={{ fontSize: '13px', color: '#374151', mb: 2, fontWeight: 500 }}>
          {allResolved
            ? 'Required stock quantity has been added to Product Master. You can close this popup and continue billing.'
            : message}
        </Typography>

        <TableContainer
          sx={{
            border: '1px solid #FECACA',
            borderRadius: '6px',
            maxHeight: '280px',
            bgcolor: '#FFFFFF',
          }}
        >
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: '#FEF2F2' }}>
                <TableCell sx={{ width: '50px', fontWeight: 700, fontSize: '11.5px', color: '#991B1B', py: 0.8, textAlign: 'center' }}>
                  S.No
                </TableCell>
                <TableCell sx={{ fontWeight: 700, fontSize: '11.5px', color: '#991B1B', py: 0.8 }}>
                  Product Name
                </TableCell>
                <TableCell sx={{ width: '75px', fontWeight: 700, fontSize: '11.5px', color: '#991B1B', py: 0.8, textAlign: 'center' }}>
                  Unit
                </TableCell>
                <TableCell sx={{ width: '85px', fontWeight: 700, fontSize: '11.5px', color: '#991B1B', py: 0.8, textAlign: 'center' }}>
                  {isWholesale ? 'Case' : 'Quantity'}
                </TableCell>
                <TableCell sx={{ width: '165px', fontWeight: 700, fontSize: '11.5px', color: '#991B1B', py: 0.8, textAlign: 'center' }}>
                  Status
                </TableCell>
                {hasStockIssues && (
                  <TableCell sx={{ width: '190px', fontWeight: 700, fontSize: '11.5px', color: '#166534', py: 0.8, textAlign: 'center', bgcolor: '#F0FDF4' }}>
                    Add Stock Qty
                  </TableCell>
                )}
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item, idx) => {
                const effectiveAvail =
                  resolvedStock[idx] !== undefined ? resolvedStock[idx] : (item.availableStock ?? 0);
                const reqNum = parseFloat(String(item.requestedQty)) || 1;
                const isRowResolved =
                  item.issue !== 'MISSING_QTY' &&
                  resolvedStock[idx] !== undefined &&
                  effectiveAvail >= reqNum;
                const canAddStock = item.issue === 'OUT_OF_STOCK' || item.issue === 'INSUFFICIENT_STOCK';

                return (
                  <TableRow key={idx} sx={{ '&:last-child td': { borderBottom: 0 } }}>
                    <TableCell sx={{ textAlign: 'center', fontSize: '12px', fontWeight: 600, color: '#64748B', py: 1 }}>
                      {item.slNo || idx + 1}
                    </TableCell>
                    <TableCell sx={{ fontSize: '12.5px', fontWeight: 600, color: '#1F2937', py: 1 }}>
                      {item.name}
                    </TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '12px', color: '#4B5563', py: 1 }}>
                      {item.unit || '-'}
                    </TableCell>
                    <TableCell
                      sx={{
                        fontSize: '13px',
                        fontWeight: 800,
                        color: isRowResolved ? '#16A34A' : '#DC2626',
                        textAlign: 'center',
                        py: 1,
                      }}
                    >
                      {item.requestedQty || '0'}
                    </TableCell>
                    <TableCell sx={{ textAlign: 'center', py: 1 }}>
                      {isRowResolved ? (
                        <Box
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 0.4,
                            px: 1,
                            py: 0.3,
                            borderRadius: '12px',
                            fontSize: '11px',
                            fontWeight: 700,
                            bgcolor: '#DCFCE7',
                            color: '#166534',
                            border: '1px solid #86EFAC',
                          }}
                        >
                          <CheckCircleOutlineRoundedIcon sx={{ fontSize: 13 }} />
                          <span>{effectiveAvail} Qty Available</span>
                        </Box>
                      ) : (
                        <Box
                          sx={{
                            display: 'inline-block',
                            px: 1,
                            py: 0.3,
                            borderRadius: '12px',
                            fontSize: '11px',
                            fontWeight: 700,
                            bgcolor: '#FEE2E2',
                            color: '#DC2626',
                            border: '1px solid #FECACA',
                          }}
                        >
                          {item.issue === 'INSUFFICIENT_STOCK' || (resolvedStock[idx] !== undefined && effectiveAvail > 0)
                            ? `Only ${effectiveAvail} Qty Available`
                            : item.issue === 'OUT_OF_STOCK'
                            ? 'Out of Stock (0 Qty)'
                            : isWholesale
                            ? 'Case Missing / 0'
                            : 'Quantity Missing / 0'}
                        </Box>
                      )}
                    </TableCell>
                    {hasStockIssues && (
                      <TableCell sx={{ py: 0.8, textAlign: 'center', bgcolor: '#F8FAFC' }}>
                        {canAddStock ? (
                          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.6 }}>
                            <input
                              type="number"
                              min="1"
                              value={addInputs[idx] ?? ''}
                              onChange={(e) =>
                                setAddInputs((prev) => ({ ...prev, [idx]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleConfirmAddStock(item, idx);
                                }
                              }}
                              onWheel={(e) => (e.target as HTMLElement).blur()}
                              style={{
                                width: '64px',
                                height: '26px',
                                textAlign: 'center',
                                fontSize: '12px',
                                fontWeight: 700,
                                border: '1px solid #16A34A',
                                borderRadius: '4px',
                                outline: 'none',
                                padding: '0 4px',
                              }}
                              title="Enter stock quantity to add"
                            />
                            <Button
                              size="small"
                              variant="contained"
                              disabled={updatingIdx === idx}
                              onClick={() => handleConfirmAddStock(item, idx)}
                              startIcon={
                                updatingIdx === idx ? (
                                  <CircularProgress size={12} sx={{ color: '#FFFFFF' }} />
                                ) : (
                                  <AddCircleOutlineRoundedIcon sx={{ fontSize: 14 }} />
                                )
                              }
                              sx={{
                                height: '26px',
                                px: 1,
                                fontSize: '11px',
                                fontWeight: 700,
                                textTransform: 'none',
                                bgcolor: '#16A34A',
                                '&:hover': { bgcolor: '#15803D' },
                                whiteSpace: 'nowrap',
                              }}
                            >
                              Add Qty
                            </Button>
                          </Box>
                        ) : (
                          <Typography sx={{ fontSize: '11px', color: '#94A3B8' }}>-</Typography>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>

        {actionMsg && (
          <Box
            sx={{
              mt: 1.5,
              p: 1,
              borderRadius: '6px',
              bgcolor: actionMsg.isError ? '#FEF2F2' : '#F0FDF4',
              border: actionMsg.isError ? '1px solid #FCA5A5' : '1px solid #86EFAC',
            }}
          >
            <Typography
              sx={{
                fontSize: '12px',
                fontWeight: 700,
                color: actionMsg.isError ? '#B91C1C' : '#166534',
              }}
            >
              {actionMsg.text}
            </Typography>
          </Box>
        )}

        <Box sx={{ mt: 1.5, p: 1.2, bgcolor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '6px' }}>
          <Typography sx={{ fontSize: '11.5px', color: '#92400E', fontWeight: 500 }}>
            💡 <strong>Note:</strong> Enter stock above and click <strong>Add Qty</strong> to update stock directly in Product Master, or reduce the bill quantity / remove the item to proceed.
          </Typography>
        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 2.5, py: 1.5, bgcolor: '#F9FAFB', borderTop: '1px solid #E5E7EB' }}>
        <Button
          onClick={onClose}
          variant="contained"
          sx={{
            bgcolor: allResolved ? '#16A34A' : '#DC2626',
            color: '#FFFFFF',
            fontWeight: 700,
            fontSize: '12.5px',
            textTransform: 'none',
            px: 3,
            '&:hover': { bgcolor: allResolved ? '#15803D' : '#B91C1C' },
          }}
        >
          {allResolved
            ? '✓ Done & Close'
            : isWholesale
            ? 'Close & Enter Case'
            : 'Close & Enter Quantity'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
