import React, { useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  IconButton,
  CircularProgress,
  Chip,
  Snackbar,
  Alert,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import PictureAsPdfRoundedIcon from '@mui/icons-material/PictureAsPdfRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import { ChitReceiptTemplate, type ChitReceiptData } from './ChitReceiptTemplate';
import { printChitReceiptDirectly } from '../../utils/printUtils';
import { ChitsApi } from '../../services/chitApi';
// @ts-ignore
import html2pdf from 'html2pdf.js';

interface ChitReceiptModalProps {
  open: boolean;
  onClose: () => void;
  receipt: ChitReceiptData | null;
}

export const ChitReceiptModal: React.FC<ChitReceiptModalProps> = ({ open, onClose, receipt }) => {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState<boolean>(false);

  // WhatsApp 1-time preview dialog state
  const [waPreviewOpen, setWaPreviewOpen] = useState<boolean>(false);
  const [waPhoneInput, setWaPhoneInput] = useState<string>('');
  const [registeredWaPhone, setRegisteredWaPhone] = useState<string>('');
  const [sendingWa, setSendingWa] = useState<boolean>(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'warning' | 'error' }>({
    open: false,
    message: '',
    severity: 'success',
  });

  useEffect(() => {
    if (!open || !receipt) return;
    setWaPreviewOpen(false);
    const snapWa = String(receipt.customer.whatsapp || '').trim();
    const fallbackMobile = String(receipt.customer.mobile || '').trim();
    if (snapWa) {
      setRegisteredWaPhone(snapWa);
      setWaPhoneInput(snapWa);
    } else {
      setRegisteredWaPhone('');
      setWaPhoneInput(fallbackMobile);
      if (receipt.customer.chitCustomerId) {
        ChitsApi.getCustomerCollectionDetails(receipt.customer.chitCustomerId)
          .then((res) => {
            const wa = String(res?.customer?.whatsapp || '').trim();
            if (wa) {
              setRegisteredWaPhone(wa);
              setWaPhoneInput(wa);
            }
          })
          .catch(() => {});
      }
    }
  }, [open, receipt]);

  if (!receipt) return null;

  const getReceiptFilename = () =>
    `Chit_Receipt_${receipt.receiptNumber}_${receipt.customer.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

  const getPdfOptions = () => ({
    margin: [8, 8, 8, 8] as [number, number, number, number],
    filename: getReceiptFilename(),
    image: { type: 'jpeg' as const, quality: 0.98 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#FFFFFF',
    },
    jsPDF: {
      unit: 'mm',
      format: 'a4',
      orientation: 'portrait' as const,
    },
  });

  const handlePrint = () => {
    printChitReceiptDirectly(receipt);
  };

  const handleDownloadPdf = async () => {
    if (!receiptRef.current) return;
    setDownloading(true);
    try {
      await html2pdf().set(getPdfOptions()).from(receiptRef.current).save();
    } catch (err) {
      console.error('Failed to download PDF:', err);
      alert('Could not download PDF. Please try Print instead.');
    } finally {
      setDownloading(false);
    }
  };

  const buildWhatsAppMessageText = () => {
    const paidAmt = Number(receipt.payment.currentPaymentAmount || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const balanceLeft = Number(receipt.payment.remainingInstallmentBalance || 0);
    return (
      `*${receipt.company.name || 'THULASI CRACKERS'}*\n` +
      `🧾 *CHIT PAYMENT RECEIPT*\n` +
      `Receipt No: *${receipt.receiptNumber}*\n` +
      `Date: ${receipt.receiptDate}\n` +
      `👤 Customer: *${receipt.customer.name}* (ID: ${receipt.customer.chitCustomerId})\n` +
      `🎁 Scheme: *${receipt.scheme.schemeName}* (${receipt.scheme.personCount} Person(s))\n` +
      `📅 Month: *${receipt.payment.paymentMonth}* (Installment #${receipt.payment.installmentNumber} of ${receipt.scheme.duration})\n` +
      `💰 Amount Paid: *₹${paidAmt}* (${receipt.payment.paymentMode})\n` +
      `📌 Month Balance: *${balanceLeft <= 0 ? 'NIL (Fully Cleared)' : `₹${balanceLeft.toLocaleString('en-IN')}`}*`
    );
  };

  const handleOpenWhatsAppPreview = () => {
    const preferred = registeredWaPhone || receipt.customer.whatsapp || receipt.customer.mobile || '';
    setWaPhoneInput(preferred.replace(/\D/g, '').slice(-10));
    setWaPreviewOpen(true);
  };

  const handleConfirmSendWhatsApp = async () => {
    const cleanDigits = waPhoneInput.replace(/\D/g, '');
    if (cleanDigits.length < 10) {
      setToast({
        open: true,
        message: 'Please enter a valid 10-digit WhatsApp number.',
        severity: 'warning',
      });
      return;
    }

    if (!receiptRef.current) return;
    setSendingWa(true);
    try {
      const filename = getReceiptFilename();
      const worker = html2pdf().set(getPdfOptions()).from(receiptRef.current);
      const pdfBlob: Blob = await worker.outputPdf('blob');
      const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
      const summaryText = buildWhatsAppMessageText();

      // Native mobile share if supported
      if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        try {
          await navigator.share({
            files: [pdfFile],
            title: `Chit Receipt ${receipt.receiptNumber}`,
            text: summaryText,
          });
          setWaPreviewOpen(false);
          setToast({ open: true, message: 'Chit receipt shared via WhatsApp!', severity: 'success' });
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') {
            setSendingWa(false);
            return;
          }
        }
      }

      // Desktop / standard browser: download receipt PDF and open WhatsApp Web/App for that number
      const blobUrl = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);

      const targetPhone = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
      const encodedText = encodeURIComponent(
        `${summaryText}\n\n📄 *Chit Receipt PDF (${filename}) has been downloaded.* Please attach it in this chat.`
      );
      window.open(`https://api.whatsapp.com/send?phone=${targetPhone}&text=${encodedText}`, '_blank');

      setWaPreviewOpen(false);
      setToast({
        open: true,
        message: `Receipt PDF downloaded & WhatsApp opened for +${targetPhone}!`,
        severity: 'success',
      });
    } catch (err) {
      console.error('Failed to send Chit Receipt to WhatsApp:', err);
      setToast({
        open: true,
        message: 'Failed to prepare receipt PDF for WhatsApp.',
        severity: 'error',
      });
    } finally {
      setSendingWa(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '6px',
              overflow: 'hidden',
              maxHeight: '94vh',
            },
          },
        }}
      >
        {/* Header Bar */}
        <Box
          sx={{
            background: 'linear-gradient(180deg, #E6F0FA 0%, #D2E4F6 100%)',
            borderBottom: '1px solid #A8C2DC',
            px: 2,
            py: 0.8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Typography sx={{ fontSize: '13.5px', fontWeight: 800, color: '#0F172A' }}>
            Official Chit Payment Receipt — #{receipt.receiptNumber}
          </Typography>
          <IconButton size="small" onClick={onClose} sx={{ color: '#475569', p: 0.3 }}>
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Box>

        {/* Printable Receipt Content */}
        <DialogContent sx={{ p: { xs: 1.5, sm: 2.5 }, backgroundColor: '#F1F5F9' }}>
          <div ref={receiptRef}>
            <ChitReceiptTemplate receipt={receipt} />
          </div>
        </DialogContent>

        {/* Footer Action Buttons */}
        <DialogActions
          sx={{
            p: 1.5,
            backgroundColor: '#FFFFFF',
            borderTop: '1px solid #CBD5E1',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Button
            onClick={onClose}
            sx={{ color: '#64748B', fontWeight: 600, fontSize: '12px', textTransform: 'none' }}
          >
            Close
          </Button>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Button
              variant="outlined"
              size="small"
              onClick={handleDownloadPdf}
              disabled={downloading}
              startIcon={
                downloading ? (
                  <CircularProgress size={14} color="inherit" />
                ) : (
                  <PictureAsPdfRoundedIcon sx={{ fontSize: 16 }} />
                )
              }
              sx={{
                borderColor: '#CBD5E1',
                color: '#1E293B',
                fontSize: '12px',
                fontWeight: 700,
                textTransform: 'none',
                px: 1.8,
                '&:hover': { borderColor: '#94A3B8', backgroundColor: '#F8FAFC' },
              }}
            >
              {downloading ? 'Generating PDF...' : 'Download PDF'}
            </Button>

            <Button
              variant="contained"
              size="small"
              onClick={handleOpenWhatsAppPreview}
              startIcon={<WhatsAppIcon sx={{ fontSize: 16 }} />}
              sx={{
                backgroundColor: '#16A34A',
                color: '#FFFFFF',
                fontSize: '12px',
                fontWeight: 700,
                textTransform: 'none',
                px: 1.8,
                '&:hover': { backgroundColor: '#15803D' },
              }}
            >
              WhatsApp
            </Button>

            <Button
              variant="contained"
              size="small"
              onClick={handlePrint}
              startIcon={<PrintOutlinedIcon sx={{ fontSize: 16 }} />}
              sx={{
                backgroundColor: '#741748',
                color: '#FFFFFF',
                fontSize: '12px',
                fontWeight: 700,
                textTransform: 'none',
                px: 2,
                '&:hover': { backgroundColor: '#580e34' },
              }}
            >
              Print Receipt
            </Button>
          </Box>
        </DialogActions>
      </Dialog>

      {/* One-Time Preview Dialog Before Sending to WhatsApp */}
      <Dialog
        open={waPreviewOpen}
        onClose={() => !sendingWa && setWaPreviewOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '8px',
              overflow: 'hidden',
              maxHeight: '92vh',
            },
          },
        }}
      >
        <Box
          sx={{
            background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
            px: 2,
            py: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            color: '#FFFFFF',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <WhatsAppIcon sx={{ fontSize: 20 }} />
            <Typography sx={{ fontSize: '14px', fontWeight: 800 }}>
              WhatsApp Send Preview — Receipt #{receipt.receiptNumber}
            </Typography>
          </Box>
          <IconButton
            size="small"
            onClick={() => !sendingWa && setWaPreviewOpen(false)}
            sx={{ color: '#FFFFFF', p: 0.3 }}
          >
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Box>

        <DialogContent sx={{ p: 2, backgroundColor: '#F8FAFC', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {/* Recipient WhatsApp Number Confirmation Box */}
          <Box
            sx={{
              p: 1.2,
              bgcolor: '#FFFFFF',
              border: '1px solid #86EFAC',
              borderRadius: '6px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.2,
            }}
          >
            <Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                  Send To WhatsApp Number *
                </Typography>
                <Chip
                  size="small"
                  label={registeredWaPhone ? 'Registered WhatsApp Number' : 'Customer Mobile Fallback'}
                  sx={{
                    height: '20px',
                    fontSize: '10.5px',
                    fontWeight: 800,
                    bgcolor: registeredWaPhone ? '#DCFCE7' : '#FEF3C7',
                    color: registeredWaPhone ? '#15803D' : '#B45309',
                  }}
                />
              </Box>
              <Typography sx={{ fontSize: '11px', color: '#64748B', mt: 0.2 }}>
                Customer: <b>{receipt.customer.name}</b> (ID: {receipt.customer.chitCustomerId})
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
              <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#15803D' }}>+91</Typography>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={waPhoneInput}
                onChange={(e) => setWaPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit WhatsApp No"
                className="erp-input"
                style={{
                  width: '145px',
                  height: '32px',
                  fontSize: '13px',
                  fontWeight: 800,
                  color: '#0F172A',
                  border: '1.5px solid #16A34A',
                  borderRadius: '4px',
                  padding: '0 8px',
                }}
              />
            </Box>
          </Box>

          {/* Bill Format One-Time Preview */}
          <Box
            sx={{
              p: 1.5,
              bgcolor: '#E2E8F0',
              borderRadius: '6px',
              border: '1px solid #CBD5E1',
              maxHeight: '52vh',
              overflowY: 'auto',
            }}
          >
            <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#334155', mb: 1, textTransform: 'uppercase' }}>
              Bill Format Preview (Click "Send to WhatsApp" below to send):
            </Typography>
            <ChitReceiptTemplate receipt={receipt} />
          </Box>
        </DialogContent>

        <DialogActions
          sx={{
            px: 2,
            py: 1.2,
            bgcolor: '#FFFFFF',
            borderTop: '1px solid #CBD5E1',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <Button
            size="small"
            onClick={() => setWaPreviewOpen(false)}
            disabled={sendingWa}
            sx={{ textTransform: 'none', fontWeight: 700, color: '#64748B' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            size="small"
            onClick={handleConfirmSendWhatsApp}
            disabled={sendingWa || waPhoneInput.replace(/\D/g, '').length < 10}
            startIcon={
              sendingWa ? <CircularProgress size={14} color="inherit" /> : <SendRoundedIcon sx={{ fontSize: 15 }} />
            }
            sx={{
              backgroundColor: '#16A34A',
              color: '#FFFFFF',
              fontSize: '12.5px',
              fontWeight: 800,
              textTransform: 'none',
              px: 2.2,
              '&:hover': { backgroundColor: '#15803D' },
            }}
          >
            {sendingWa ? 'Preparing & Opening WhatsApp...' : 'Send to WhatsApp'}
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
    </>
  );
};
