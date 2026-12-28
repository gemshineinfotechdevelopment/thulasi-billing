import { useState, useEffect, useMemo, useRef, type FC } from 'react';
import {
  Box,
  Typography,
  Button,
  TextField,
  Autocomplete,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Snackbar,
  Alert,
  Chip,
} from '@mui/material';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import { ModulePrintSettingsDialog } from './ModulePrintSettingsDialog';
import { getModulePrintSettings } from '../utils/modulePrintSettings';

import {
  CustomersApi,
  ProductsApi,
  ParticularsApi,
  type PriceMapRecord,
} from '../services/api';
import { getNormalizedRetailProducts, findRetailProductByCode } from '../utils/productUtils';
import { fetchPriceMaps, PRICEMAP_CHANGE_EVENT, quickAddProductStock } from '../utils/priceMapStorage';
import { StockWarningAddQtyDialog, type StockWarningItem } from './StockWarningAddQtyDialog';
import {
  sanitizeAadharInput,
  validateMobileNumber,
  validateAadharNumber,
} from '../utils/inputValidation';
import { getStoredSettings, type CompanySettings } from './SettingsPage';
import { GstBillPrintModal } from './GstBillPrintModal';
import type { GstBillPrintData, GstProductItem } from './GstBillPrintTemplate';
import { DuplicateBillModal } from './DuplicateBillModal';
import { numberToIndianWords } from '../utils/numberToWords';
import {
  getActiveBillingYear,
  validateDateMatchesYear,
  getCurrentFinancialYear,
  YEAR_CHANGE_EVENT,
} from '../utils/yearContext';
import { getSelectedBillYear } from '../utils/billYearUtils';
import { triggerYearRestrictionDialog } from './YearRestrictionDialog';
import {
  getGstSessions,
  saveGstSessions,
  type GstDraftSession,
} from '../utils/billingSessionManager';

export interface GstRowItem {
  id: string;
  code?: string;
  particular: string;
  hsnCode?: string;
  quantity: string;
  pcs?: string;
  unit: string;
  rate: string;
  amount: string;
}

interface CustomerOptionItem {
  id: string;
  name: string;
  agent?: string;
  mobile?: string;
  address?: string;
  gst?: string;
  aadhar?: string;
}

export interface ProductCatalogOption {
  id: string;
  code?: string;
  slNo?: number | string;
  sku?: string;
  name: string;
  rate?: number;
  unit?: string;
  hsn?: string;
  category?: string;
  qty?: number;
  pcs?: number;
  isOutOfStock?: boolean;
}

export const getTodayDateString = (targetYear?: number) => {
  const today = new Date();
  const yyyy = targetYear || today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const GST_LOCAL_HISTORY_KEY = 'thulasi_gst_bills_history';

// Helper to format date as DD-MM-YYYY
export const getTodayDateStr = () => {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
};

export const toIsoDate = (dStr: string) => {
  if (!dStr) return '';
  const parts = dStr.trim().split('-');
  if (parts.length === 3) {
    if (parts[0].length === 4) return dStr;
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return '';
};

export const fromIsoDate = (isoStr: string) => {
  if (!isoStr) return '';
  const parts = isoStr.trim().split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[0]}`;
  }
  return isoStr;
};

export const GstBillPage: FC = () => {
  const [storeSettings, setStoreSettings] = useState<CompanySettings>(() => getStoredSettings());

  useEffect(() => {
    const handleSettingsUpdate = () => {
      setStoreSettings(getStoredSettings());
    };
    window.addEventListener('thulasi_settings_updated', handleSettingsUpdate);
    return () => {
      window.removeEventListener('thulasi_settings_updated', handleSettingsUpdate);
    };
  }, []);

  const [activeSubTab, setActiveSubTab] = useState<'create' | 'history'>('create');

  // Year state synced with global Navbar/Settings
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);

  // Previous year billing history modal
  const [historyAlertOpen, setHistoryAlertOpen] = useState(false);
  const [customerHistoryInfo, setCustomerHistoryInfo] = useState<{
    customerName: string;
    currentYear: number;
    previousYears: { year: number; billCount: number }[];
  } | null>(null);

  // Options from API
  const [customerOptions, setCustomerOptions] = useState<CustomerOptionItem[]>([]);
  const [productOptions, setProductOptions] = useState<ProductCatalogOption[]>([]);

  // 0. Session Draft Management State
  const initialSessionData = useMemo(() => {
    return getGstSessions();
  }, []);

  const [sessions, setSessions] = useState<GstDraftSession[]>(() => initialSessionData.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => initialSessionData.activeId);

  const initialDraft = useMemo(() => {
    return initialSessionData.sessions.find((s) => s.id === initialSessionData.activeId) || initialSessionData.sessions[0] || null;
  }, []);

  // 1. Bill Info State (Top Left Box)
  const [billNo, setBillNo] = useState<string>(() => initialDraft?.billNo || '001');
  const [billDate, setBillDate] = useState<string>(() => getTodayDateStr());
  const billDatePickerRef = useRef<HTMLInputElement>(null);
  const lrDatePickerRef = useRef<HTMLInputElement>(null);

  // 2. Customer Info State (Top Middle Box)
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOptionItem | null>(null);
  const [customerName, setCustomerName] = useState<string>(() => initialDraft?.customerName || '');
  const [agent, setAgent] = useState<string>(() => initialDraft?.agent || '');
  const [customerAddress, setCustomerAddress] = useState<string>(() => initialDraft?.customerAddress || '');
  const [customerGst, setCustomerGst] = useState<string>(() => initialDraft?.customerGst || '');
  const [customerAadhar, setCustomerAadhar] = useState<string>(() => initialDraft?.customerAadhar || '');
  const [customerPhone, setCustomerPhone] = useState<string>(() => initialDraft?.customerPhone || initialDraft?.customerMobile || '');

  // 3. Despatch Info State (Top Right Box)
  const [despatchedTo, setDespatchedTo] = useState<string>(() => initialDraft?.despatchedTo || '');
  const [lorryTransport, setLorryTransport] = useState<string>(() => initialDraft?.lorryTransport || '');
  const [lrNo, setLrNo] = useState<string>(() => initialDraft?.lrNo || '');
  const [lrDate, setLrDate] = useState<string>(() => getTodayDateStr());
  const [totalCases, setTotalCases] = useState<string>(() => initialDraft?.totalCases || '0');
  const [totalCasesManual, setTotalCasesManual] = useState<boolean>(false);

  // 4. Product Quick Entry Bar
  const quickCodeInputRef = useRef<HTMLInputElement>(null);
  const quickProductInputRef = useRef<HTMLInputElement | null>(null);
  const newCustNameRef = useRef<HTMLInputElement>(null);
  const newCustAgentRef = useRef<HTMLInputElement>(null);
  const newCustAddressRef = useRef<HTMLInputElement>(null);
  const newCustGstRef = useRef<HTMLInputElement>(null);
  const newCustAadharRef = useRef<HTMLInputElement>(null);
  const quickQtyInputRef = useRef<HTMLInputElement>(null);
  const quickPcsInputRef = useRef<HTMLInputElement>(null);
  const quickUnitInputRef = useRef<HTMLInputElement>(null);
  const quickRateInputRef = useRef<HTMLInputElement>(null);

  const [quickCode, setQuickCode] = useState<string>('');
  const [selectedCatalogProduct, setSelectedCatalogProduct] = useState<ProductCatalogOption | null>(null);
  const [quickHsn, setQuickHsn] = useState<string>('3604');
  const [quickQty, setQuickQty] = useState<string>('1');
  const [quickPcs, setQuickPcs] = useState<string>('0');
  const [quickUnit, setQuickUnit] = useState<string>('Case');
  const [quickRate, setQuickRate] = useState<string>('0');
  const [productCatalogModalOpen, setProductCatalogModalOpen] = useState<boolean>(false);
  const [catalogSearchTerm, setCatalogSearchTerm] = useState<string>('');

  // 5. Product List Table State (Starts empty with no static default row)
  const [productRows, setProductRows] = useState<GstRowItem[]>(() => {
    if (initialDraft?.productRows && initialDraft.productRows.length > 0) {
      return initialDraft.productRows.map((r: any) => ({ ...r, pcs: r.pcs !== undefined ? String(r.pcs) : '0' }));
    }
    return [];
  });
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);

  // 6. Amount Info State (Right Panel)
  const [taxType, setTaxType] = useState<'CGST_SGST' | 'IGST'>(() => (initialDraft?.taxType as any) || 'IGST');
  const [taxPercent, setTaxPercent] = useState<string>(() => initialDraft?.taxPercent || '18');
  const [paidAmount, setPaidAmount] = useState<string>(() => initialDraft?.paidAmount || '');
  const [billFlag, setBillFlag] = useState<boolean>(() => (initialDraft?.billFlag !== undefined ? initialDraft.billFlag : true));
  const [moduleSettingsOpen, setModuleSettingsOpen] = useState<boolean>(false);

  // Session Helper: Apply session data to form inputs
  const applySessionToForm = (sess: GstDraftSession) => {
    setBillNo(sess.billNo || '');
    setBillDate(sess.billDate || getTodayDateStr());
    setSelectedCustomer(null);
    setCustomerName(sess.customerName || '');
    setAgent(sess.agent || '');
    setCustomerAddress(sess.customerAddress || '');
    setCustomerGst(sess.customerGst || '');
    setCustomerAadhar(sess.customerAadhar || '');
    setCustomerPhone(sess.customerPhone || sess.customerMobile || '');
    setDespatchedTo(sess.despatchedTo || '');
    setLorryTransport(sess.lorryTransport || '');
    setLrNo(sess.lrNo || '');
    setLrDate(sess.lrDate || getTodayDateStr());
    setTotalCases(sess.totalCases || '0');
    setTotalCasesManual(false);
    const rowsToApply =
      sess.productRows && sess.productRows.length > 0
        ? sess.productRows.map((r: any) => ({ ...r, pcs: r.pcs !== undefined ? String(r.pcs) : '0' }))
        : [];
    setProductRows(rowsToApply);
    setSelectedRowId(null);
    setTaxType((sess.taxType as any) || 'IGST');
    setTaxPercent(sess.taxPercent || '18');
    setPaidAmount(sess.paidAmount || '');
    setBillFlag(sess.billFlag !== undefined ? sess.billFlag : true);
  };

  // Real-time draft session autosave
  useEffect(() => {
    if (!activeSessionId) return;
    setSessions((prev) => {
      const updated = prev.map((s) => {
        if (s.id === activeSessionId) {
          return {
            ...s,
            billNo,
            billDate,
            customerName,
            agent,
            customerAddress,
            customerGst,
            customerAadhar,
            customerPhone,
            customerMobile: customerPhone,
            despatchedTo,
            lorryTransport,
            lrNo,
            lrDate,
            totalCases,
            productRows,
            taxType,
            taxPercent,
            applyGst: true,
            paidAmount,
            billFlag,
            selectedYear,
            lastUpdated: Date.now(),
          };
        }
        return s;
      });
      saveGstSessions(updated, activeSessionId);
      return updated;
    });
  }, [
    activeSessionId,
    billNo,
    billDate,
    customerName,
    agent,
    customerAddress,
    customerGst,
    customerAadhar,
    customerPhone,
    despatchedTo,
    lorryTransport,
    lrNo,
    lrDate,
    totalCases,
    productRows,
    taxType,
    taxPercent,
    paidAmount,
    billFlag,
    selectedYear,
  ]);

  // Create a brand new bill session (preserves existing bill sessions)
  const handleCreateNewSession = async (targetYear: number | string = selectedYear) => {
    const todayStr = getTodayDateStr();
    const activeFY =
      Number(targetYear) === new Date().getFullYear()
        ? getCurrentFinancialYear(todayStr)
        : targetYear;
    let nextNum = '001';
    try {
      const res = await ParticularsApi.getNextBillNo('GST', activeFY, todayStr);
      const rawNo = (res && typeof res === 'object' && 'nextBillNo' in res) ? res.nextBillNo : res;
      if (typeof rawNo === 'string' && rawNo.trim()) {
        const cleanNo = rawNo.replace(/^GST[-_ ]*/i, '');
        nextNum = cleanNo || '001';
      }
    } catch {
      // fallback
    }

    const newIndex = sessions.length + 1;
    const newSession: GstDraftSession = {
      id: `gst_session_${Date.now()}_${newIndex}`,
      title: `Sales Invoice ${newIndex}`,
      billNo: nextNum,
      billDate: getTodayDateStr(),
      customerName: '',
      agent: '',
      customerPhone: '',
      customerMobile: '',
      customerAddress: '',
      customerGst: '',
      customerAadhar: '',
      despatchedTo: '',
      lorryTransport: '',
      lrNo: '',
      lrDate: getTodayDateStr(),
      totalCases: '0',
      productRows: [],
      taxPercent: '18',
      taxType: 'IGST',
      applyGst: true,
      paidAmount: '',
      billFlag: true,
      selectedYear: Number(targetYear) || selectedYear,
      lastUpdated: Date.now(),
    };

    const updated = [...sessions, newSession];
    setSessions(updated);
    setActiveSessionId(newSession.id);
    saveGstSessions(updated, newSession.id);
    applySessionToForm(newSession);

    setSnackbarMessage('New Sales Invoice session created. Previous draft is saved!');
    setSnackbarOpen(true);
  };

  // Switch between open draft sessions
  const handleSwitchSession = (targetSessionId: string) => {
    if (targetSessionId === activeSessionId) return;

    // Save current active state before switching
    const updated = sessions.map((s) => {
      if (s.id === activeSessionId) {
        return {
          ...s,
          billNo,
          billDate,
          customerName,
          agent,
          customerAddress,
          customerGst,
          customerAadhar,
          customerPhone,
          customerMobile: customerPhone,
          despatchedTo,
          lorryTransport,
          lrNo,
          lrDate,
          totalCases,
          productRows,
          taxType,
          taxPercent,
          applyGst: true,
          paidAmount,
          billFlag,
          selectedYear,
          lastUpdated: Date.now(),
        };
      }
      return s;
    });

    const targetSession = updated.find((s) => s.id === targetSessionId);
    if (!targetSession) return;

    setSessions(updated);
    setActiveSessionId(targetSessionId);
    saveGstSessions(updated, targetSessionId);
    applySessionToForm(targetSession);
  };

  // Close an individual draft session
  const handleCloseSession = (targetSessionId: string) => {
    if (sessions.length <= 1) {
      if (window.confirm('Clear current Sales Invoice draft?')) {
        handleResetForm();
      }
      return;
    }

    const sess = sessions.find((s) => s.id === targetSessionId);
    const hasData = sess && sess.productRows.some((r) => r.particular.trim() !== '');
    if (hasData) {
      if (!window.confirm(`Close "${sess?.customerName || sess?.title}"? This draft tab will be removed.`)) {
        return;
      }
    }

    const remaining = sessions.filter((s) => s.id !== targetSessionId);
    let nextId = activeSessionId;
    if (targetSessionId === activeSessionId) {
      nextId = remaining[0].id;
      applySessionToForm(remaining[0]);
    }

    setSessions(remaining);
    setActiveSessionId(nextId);
    saveGstSessions(remaining, nextId);
  };

  // UI state
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [savingBill, setSavingBill] = useState<boolean>(false);
  const [snackbarMessage, setSnackbarMessage] = useState<string>('');
  const [snackbarOpen, setSnackbarOpen] = useState<boolean>(false);
  const [printModalOpen, setPrintModalOpen] = useState<boolean>(false);
  const [selectedBillForPrint, setSelectedBillForPrint] = useState<GstBillPrintData | null>(null);
  const [qtyWarningDialog, setQtyWarningDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    items: StockWarningItem[];
  }>({
    open: false,
    title: '',
    message: '',
    items: [],
  });

  const showGstStockWarning = (items: StockWarningItem[]) => {
    const hasInsufficient = items.some((i) => i.issue === 'INSUFFICIENT_STOCK');
    setQtyWarningDialog({
      open: true,
      title: hasInsufficient ? '⚠️ Insufficient Stock' : '⚠️ Cannot Bill - Product Out of Stock',
      message: hasInsufficient
        ? items.length === 1
          ? `Only ${items[0].availableStock ?? 0} qty available for "${items[0].name}" (Requested: ${items[0].requestedQty}). Reduce quantity or add stock below.`
          : 'Some products exceed available stock in Product Master. Reduce quantities or add stock below:'
        : 'The following product(s) are OUT OF STOCK and cannot be billed until stock quantity is added:',
      items,
    });
  };

  const handleQuickAddStockFromDialog = async (
    item: StockWarningItem,
    addQty: number
  ): Promise<{ ok: boolean; newAvailable?: number; error?: string }> => {
    try {
      const matched =
        (item.productId && productOptions.find((p) => String(p.id) === String(item.productId))) ||
        productOptions.find((p) => p.name.trim().toLowerCase() === item.name.trim().toLowerCase()) ||
        (item.slNo !== undefined ? findProductByCode(String(item.slNo)) : undefined);

      const currentDbQty = matched && typeof matched.qty === 'number' ? matched.qty : 0;
      const newDbQty = await quickAddProductStock({
        productId: matched?.id || item.productId,
        name: matched?.name || item.name,
        slNo: matched?.slNo ?? item.slNo,
        rate: matched?.rate,
        currentDbQty,
        addQty,
        year: selectedYear,
      });

      const cleanMatchName = (matched?.name || item.name).trim().toLowerCase();
      setProductOptions((prev) =>
        prev.map((p) => {
          const isTarget =
            (matched?.id && String(p.id) === String(matched.id)) ||
            p.name.trim().toLowerCase() === cleanMatchName;
          return isTarget ? { ...p, qty: newDbQty, isOutOfStock: newDbQty <= 0 } : p;
        })
      );
      setSelectedCatalogProduct((prev) =>
        prev && ((matched?.id && String(prev.id) === String(matched.id)) || prev.name.trim().toLowerCase() === cleanMatchName)
          ? { ...prev, qty: newDbQty, isOutOfStock: newDbQty <= 0 }
          : prev
      );

      const origEditBill = editingBillId
        ? historyList.find((b) => (b._id || b.id) === editingBillId)
        : null;
      const origQty =
        origEditBill && Array.isArray(origEditBill.products)
          ? origEditBill.products.reduce((s: number, ep: any) => {
              const epName = String(ep.particular || ep.name || '').trim().toLowerCase();
              return epName === cleanMatchName ? s + (parseFloat(ep.quantity) || 0) : s;
            }, 0)
          : 0;

      const codeClean = String(matched?.code || matched?.slNo || item.slNo || '').trim().toLowerCase();
      const alreadyOnBill = productRows.reduce((sum, r) => {
        const rName = (r.particular || '').trim().toLowerCase();
        if (!rName) return sum;
        const rCode = (r.code || '').trim().toLowerCase();
        if (rName === cleanMatchName || (codeClean !== '' && rCode !== '' && rCode === codeClean)) {
          return sum + (parseFloat(r.quantity) || 0);
        }
        return sum;
      }, 0);

      const updatedAvail =
        item.issue === 'INSUFFICIENT_STOCK'
          ? Math.max(0, newDbQty + origQty)
          : Math.max(0, newDbQty + origQty - alreadyOnBill);

      setSnackbarMessage(`Added +${addQty} qty to "${matched?.name || item.name}". Total stock: ${newDbQty}.`);
      setSnackbarOpen(true);
      return { ok: true, newAvailable: updatedAvail };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update stock.' };
    }
  };

  // History State
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [historySearchTerm, setHistorySearchTerm] = useState<string>('');
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

  // Calculations
  const calculations = useMemo(() => {
    let subTotal = 0;
    let autoCases = 0;

    const computedRows = productRows.map((r) => {
      const q = parseFloat(String(r.quantity)) || 0;
      const rateNum = parseFloat(String(r.rate)) || 0;
      const amt = q * rateNum;
      subTotal += amt;
      autoCases += q;
      return {
        ...r,
        amount: amt.toFixed(2),
      };
    });

    const taxNum = parseFloat(taxPercent) || 0;
    let cgstPct = '0';
    let cgstRs = 0;
    let sgstPct = '0';
    let sgstRs = 0;
    let igstPct = '0';
    let igstRs = 0;

    if (taxType === 'CGST_SGST') {
      const halfTax = taxNum / 2;
      cgstPct = halfTax.toString();
      sgstPct = halfTax.toString();
      cgstRs = (subTotal * halfTax) / 100;
      sgstRs = (subTotal * halfTax) / 100;
    } else {
      igstPct = taxNum.toString();
      igstRs = (subTotal * taxNum) / 100;
    }

    const totalTax = cgstRs + sgstRs + igstRs;
    const netAmountExact = subTotal + totalTax;
    const netAmountRounded = Math.round(netAmountExact);
    const roundOff = (netAmountRounded - netAmountExact).toFixed(2);

    const inWords = netAmountRounded > 0
      ? `${numberToIndianWords(netAmountRounded).replace(/\s*Rupees\s*/i, ' ').replace(/\s*Only\s*/i, '').trim()} Only.`
      : 'Zero Rupees Only.';

    return {
      computedRows,
      subTotal: subTotal.toFixed(2),
      subTotalNum: subTotal,
      autoCases,
      cgstPct,
      cgstRs: cgstRs.toFixed(2),
      sgstPct,
      sgstRs: sgstRs.toFixed(2),
      igstPct,
      igstRs: igstRs.toFixed(2),
      netAmount: netAmountRounded.toFixed(2),
      netAmountNum: netAmountRounded,
      roundOff,
      inWords,
    };
  }, [productRows, taxType, taxPercent]);

  // Customer previous history check
  const checkPreviousHistory = async (name: string, targetYear: number = selectedYear) => {
    if (!name || !name.trim()) return;
    try {
      const res = await ParticularsApi.getCustomerHistory(name.trim(), targetYear);
      if (res && res.hasPreviousBills && Array.isArray(res.previousYears) && res.previousYears.length > 0) {
        setCustomerHistoryInfo({
          customerName: name.trim(),
          currentYear: res.currentYear || targetYear,
          previousYears: res.previousYears,
        });
        setHistoryAlertOpen(true);
      }
    } catch (err) {
      console.error('Error checking customer billing history in GST bill:', err);
    }
  };

  // Keep total cases in sync if not manually entered
  useEffect(() => {
    if (!totalCasesManual) {
      setTotalCases(String(calculations.autoCases));
    }
  }, [calculations.autoCases, totalCasesManual]);

  const buildGstProductOptions = (prodRes: any, priceMapsRes: PriceMapRecord[]): ProductCatalogOption[] => {
    const normalizedRetail = getNormalizedRetailProducts(prodRes);
    let storedMapName = '';
    try {
      storedMapName = localStorage.getItem('thulasi_selected_pricemap_name') || '';
    } catch {}
    const cleanMap = storedMapName.trim().toLowerCase().replace(/[\s\-_]/g, '');
    const maps = Array.isArray(priceMapsRes) ? priceMapsRes : [];
    const targetMap = cleanMap
      ? maps.find((m) => {
          const mClean = (m.name || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
          return mClean === cleanMap || cleanMap.startsWith(mClean) || mClean.startsWith(cleanMap);
        })
      : maps.find((m) => (m.name || '').trim().toLowerCase() === 'thulasi') || maps[0];

    const idRateMap = new Map<string, number>();
    const nameRateMap = new Map<string, number>();
    const codeRateMap = new Map<string, number>();
    if (targetMap && Array.isArray(targetMap.rates)) {
      targetMap.rates.forEach((r) => {
        const estRaw =
          r.estimateRate !== undefined && r.estimateRate !== null ? Number(r.estimateRate) : Number(r.rate);
        const estVal = !isNaN(estRaw) && estRaw >= 0 ? estRaw : 0;
        if (r.productId) idRateMap.set(String(r.productId), estVal);
        if (r.productName) nameRateMap.set(r.productName.trim().toLowerCase(), estVal);
        if (r.code !== undefined && r.code !== null && String(r.code).trim() !== '') {
          codeRateMap.set(String(r.code).trim().toLowerCase(), estVal);
        }
      });
    }

    return normalizedRetail.map((p) => {
      const pId = p.id || (p as any)._id ? String(p.id || (p as any)._id) : '';
      const lowerName = (p.name || '').trim().toLowerCase();
      const slStr = p.slNo !== undefined ? String(p.slNo).trim().toLowerCase() : '';
      const mappedRate =
        (pId && idRateMap.has(pId) ? idRateMap.get(pId) : undefined) ??
        (lowerName && nameRateMap.has(lowerName) ? nameRateMap.get(lowerName) : undefined) ??
        (slStr && codeRateMap.has(slStr) ? codeRateMap.get(slStr) : undefined);

      return {
        id: p.id,
        code: String(p.slNo),
        slNo: p.slNo,
        sku: String(p.slNo),
        name: p.name,
        rate: mappedRate !== undefined ? mappedRate : (p.rate || 0),
        unit: p.unit || 'Case',
        hsn: p.hsn || '3604',
        category: p.category || 'General',
        qty: typeof p.qty === 'number' ? p.qty : (Number(p.qty) || 0),
        pcs: typeof p.pcs === 'number' ? p.pcs : (Number(p.pcs) || 0),
        isOutOfStock: Boolean(p.isOutOfStock || (typeof p.qty === 'number' && p.qty <= 0)),
      };
    });
  };

  // Load API options & next bill number
  const loadInitialData = async (targetYear: number | string = selectedYear) => {
    try {
      const effectiveYear = targetYear || getSelectedBillYear();
      const [custRes, prodRes, priceMapsRes] = await Promise.all([
        CustomersApi.getAll(effectiveYear).catch(() => []),
        ProductsApi.getAll(undefined, effectiveYear).catch(() => []),
        fetchPriceMaps(effectiveYear).catch(() => []),
      ]);

      if (Array.isArray(custRes)) {
        setCustomerOptions(
          custRes.map((c: any) => ({
            id: c._id || c.id,
            name: c.name || '',
            agent: c.agent || '',
            mobile: c.mobile && c.mobile !== '-' ? c.mobile : '',
            address: c.address && c.address !== '-' ? c.address : '',
            gst: c.gst && c.gst !== 'N/A' ? c.gst : '',
            aadhar: c.aadhar || '',
          }))
        );
      }

      setProductOptions(buildGstProductOptions(prodRes, priceMapsRes));
      const dateForFY = billDate || getTodayDateStr();
      const gstTargetYear =
        Number(effectiveYear) === new Date().getFullYear()
          ? getCurrentFinancialYear(dateForFY)
          : effectiveYear;
      await fetchNextGstBillNo(gstTargetYear, dateForFY);
    } catch (e) {
      console.warn('Failed to load initial GST bill data', e);
    }
  };

  const fetchNextGstBillNo = async (targetYear?: number | string, targetDate?: string) => {
    try {
      const dateForFY = targetDate || billDate || getTodayDateStr();
      const effectiveFY =
        targetYear !== undefined && Number(targetYear) !== new Date().getFullYear()
          ? targetYear
          : getCurrentFinancialYear(dateForFY);
      const res = await ParticularsApi.getNextBillNo('GST', effectiveFY, dateForFY);
      const rawNo = (res && typeof res === 'object' && 'nextBillNo' in res) ? res.nextBillNo : res;
      if (typeof rawNo === 'string' && rawNo.trim()) {
        const cleanNo = rawNo.replace(/^GST[-_ ]*/i, '');
        setBillNo(cleanNo || '001');
      } else {
        setBillNo('001');
      }
    } catch {
      setBillNo('001');
    }
  };

  const handleBillDateChange = (newDateStr: string) => {
    setBillDate(newDateStr);
    fetchNextGstBillNo(undefined, newDateStr);
  };

  // Fetch History Bills
  const fetchGstHistory = async (targetYear: number | string = selectedYear) => {
    setLoadingHistory(true);
    try {
      let bills: any[] = [];
      try {
        const effectiveYear = targetYear || getSelectedBillYear();
        const res = await ParticularsApi.getAll(undefined, 'GST', effectiveYear);
        if (Array.isArray(res)) {
          bills = res;
        }
      } catch (err) {
        console.warn('Backend fetch failed, falling back to local storage', err);
      }

      const localRaw = localStorage.getItem(GST_LOCAL_HISTORY_KEY);
      const localList: any[] = localRaw ? JSON.parse(localRaw) : [];

      const combinedMap = new Map<string, any>();
      bills.forEach((b) => {
        if (b.billNo) combinedMap.set(String(b.billNo), b);
      });
      localList.forEach((b) => {
        if (b.billNo && !combinedMap.has(String(b.billNo))) {
          combinedMap.set(String(b.billNo), b);
        }
      });

      setHistoryList(Array.from(combinedMap.values()));
    } catch (e) {
      console.error('Error fetching GST history', e);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadInitialData(selectedYear);
    fetchGstHistory(selectedYear);

    const handleGlobalYearChange = (e: any) => {
      const year = e?.detail?.year ? Number(e.detail.year) : (typeof getSelectedBillYear === 'function' ? Number(getSelectedBillYear()) : undefined);
      if (year && year !== selectedYear) {
        setSelectedYear(year);
        loadInitialData(year);
        fetchGstHistory(year);
      } else {
        fetchGstHistory();
      }
    };

    const handleProductsOrPriceMapUpdated = () => {
      const effectiveYear = selectedYear || getSelectedBillYear();
      Promise.all([
        ProductsApi.getAll(undefined, effectiveYear).catch(() => []),
        fetchPriceMaps(effectiveYear).catch(() => []),
      ])
        .then(([prodRes, priceMapsRes]) => {
          setProductOptions(buildGstProductOptions(prodRes, priceMapsRes));
        })
        .catch(() => {});
    };

    window.addEventListener(YEAR_CHANGE_EVENT, handleGlobalYearChange);
    window.addEventListener('thulasi_bill_year_changed', handleGlobalYearChange);
    window.addEventListener('thulasi_products_updated', handleProductsOrPriceMapUpdated);
    window.addEventListener(PRICEMAP_CHANGE_EVENT, handleProductsOrPriceMapUpdated);
    window.addEventListener('thulasi_selected_pricemap_changed', handleProductsOrPriceMapUpdated);
    return () => {
      window.removeEventListener(YEAR_CHANGE_EVENT, handleGlobalYearChange);
      window.removeEventListener('thulasi_bill_year_changed', handleGlobalYearChange);
      window.removeEventListener('thulasi_products_updated', handleProductsOrPriceMapUpdated);
      window.removeEventListener(PRICEMAP_CHANGE_EVENT, handleProductsOrPriceMapUpdated);
      window.removeEventListener('thulasi_selected_pricemap_changed', handleProductsOrPriceMapUpdated);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Customer dropdown selection
  const handleSelectCustomer = (_: any, opt: CustomerOptionItem | null) => {
    setSelectedCustomer(opt);
    if (opt) {
      setCustomerName(opt.name || '');
      setAgent(opt.agent || '');
      setCustomerPhone(opt.mobile || '');
      setCustomerAddress(opt.address || '');
      setCustomerGst(opt.gst || '');
      setCustomerAadhar(opt.aadhar || '');
      if (!despatchedTo.trim() && opt.address) {
        setDespatchedTo(opt.address);
      }

      const currentSystemYear = new Date().getFullYear();
      if (Number(selectedYear) !== currentSystemYear) {
        triggerYearRestrictionDialog({
          selectedYear: String(selectedYear),
          currentSystemYear: String(currentSystemYear),
          onProceed: () => {
            checkPreviousHistory(opt.name, selectedYear);
          },
        });
      } else {
        checkPreviousHistory(opt.name, selectedYear);
        setTimeout(() => {
          quickProductInputRef.current?.focus();
        }, 50);
      }
    } else {
      setCustomerName('');
      setAgent('');
      setCustomerPhone('');
      setCustomerAddress('');
      setCustomerGst('');
      setCustomerAadhar('');
      setDespatchedTo('');
    }
  };

  // Reset form to blank new bill
  const handleResetForm = async (targetYear: number | string = selectedYear) => {
    setEditingBillId(null);
    setSelectedCustomer(null);
    setCustomerName('');
    setAgent('');
    setCustomerPhone('');
    setCustomerAddress('');
    setCustomerGst('');
    setCustomerAadhar('');
    setDespatchedTo('');
    setLorryTransport('');
    setLrNo('');
    setLrDate(getTodayDateStr());
    setTotalCases('0');
    setTotalCasesManual(false);
    setQuickCode('');
    setSelectedCatalogProduct(null);
    setBillDate(getTodayDateStr());
    setTaxType('IGST');
    setTaxPercent('18');
    setPaidAmount('');
    setBillFlag(true);
    setQuickPcs('0');
    setProductRows([]);
    setSelectedRowId(null);
    const todayStr = getTodayDateStr();
    const resetFY =
      Number(targetYear) === new Date().getFullYear()
        ? getCurrentFinancialYear(todayStr)
        : targetYear;
    await fetchNextGstBillNo(resetFY, todayStr);
  };

  // Edit Bill from History
  const handleEditBill = (b: any) => {
    setEditingBillId(b._id || b.id || null);
    setBillNo(b.billNo || '');
    setBillDate(b.date || getTodayDateStr());
    if (b.year) {
      setSelectedYear(Number(b.year));
    }

    // Customer info
    const matchedCust = customerOptions.find(
      (c) => c.name.toLowerCase().trim() === (b.customerName || '').toLowerCase().trim()
    );
    setSelectedCustomer(matchedCust || null);
    setCustomerName(b.customerName || '');
    setAgent(b.agent || matchedCust?.agent || '');
    setCustomerPhone(b.customerPhone || b.customerMobile || matchedCust?.mobile || '');
    setCustomerAddress(b.customerAddress || matchedCust?.address || '');
    setCustomerGst(b.customerGst || matchedCust?.gst || '');
    setCustomerAadhar(b.customerAadhar || matchedCust?.aadhar || '');

    // Despatch info
    setDespatchedTo(b.despatchTo || b.dispatchTo || '');
    setLorryTransport(b.lorryTransport || b.transport || '');
    setLrNo(b.lrNo || '');
    setLrDate(b.lrDate || getTodayDateStr());
    setTotalCases(String(b.caseCount || b.cases || '0'));
    setTotalCasesManual(Boolean(b.caseCount && b.caseCount !== '0'));

    // Tax info
    setTaxType(b.taxType || (parseFloat(String(b.igstTotal || 0)) > 0 ? 'IGST' : (parseFloat(String(b.cgstTotal || 0)) > 0 ? 'CGST_SGST' : 'IGST')));
    setTaxPercent(String(b.taxPercent || b.gstRate || '18'));
    setPaidAmount(b.paidAmount && parseFloat(String(b.paidAmount)) > 0 ? String(b.paidAmount) : '');
    setBillFlag(b.billFlag !== 'NO');

    // Products rows
    const prods = b.products || [];
    const formattedRows: GstRowItem[] = prods.map((p: any, idx: number) => {
      const q = String(p.quantity !== undefined ? p.quantity : '1');
      const r = String(p.rate !== undefined ? p.rate : '0');
      const amt = p.amount !== undefined ? String(p.amount) : (parseFloat(q) * parseFloat(r)).toFixed(2);
      return {
        id: String(p._id || p.id || idx + 1),
        code: p.code || '',
        particular: p.particular || p.name || '',
        hsnCode: p.hsnCode || p.hsn || '3604',
        quantity: q,
        pcs: String(p.pcs !== undefined ? p.pcs : '0'),
        unit: p.unit || p.pktUnit || p.per || 'Case',
        rate: r,
        amount: amt,
      };
    });

    setProductRows(formattedRows);
    setSelectedRowId(null);

    // Switch to create form tab
    setActiveSubTab('create');

    setSnackbarMessage(`Loaded Sales Invoice #${b.billNo} for editing. Modify any details and click Update Bill.`);
    setSnackbarOpen(true);
  };

  // Product Code Lookup Helper
  const findProductByCode = (codeStr: string): ProductCatalogOption | undefined => {
    return findRetailProductByCode(codeStr, productOptions);
  };

  // Add Item to Product List
  const handleAddItem = () => {
    const newId = String(Date.now());
    setProductRows((prev) => [
      ...prev,
      { id: newId, code: '', particular: '', hsnCode: '3604', quantity: '1', pcs: '0', unit: 'Case', rate: '0', amount: '0' },
    ]);
    setSelectedRowId(newId);
  };

  // Delete Item from Product List
  const handleDeleteItem = () => {
    if (productRows.length === 0) return;
    if (selectedRowId) {
      setProductRows((prev) => prev.filter((r) => r.id !== selectedRowId));
      setSelectedRowId(null);
    } else {
      // Remove last row
      setProductRows((prev) => prev.slice(0, -1));
    }
  };

  // Inline table row modification
  const handleRowChange = (id: string, field: keyof GstRowItem, val: string) => {
    let inlineStockWarning: StockWarningItem | null = null;
    if (field === 'quantity') {
      const targetRow = productRows.find((r) => r.id === id);
      if (targetRow) {
        const qAttempt = parseFloat(val) || 0;
        const matched = productOptions.find(
          (p) =>
            p.name.toLowerCase().trim() === targetRow.particular.toLowerCase().trim() ||
            (targetRow.code && String(p.code || p.slNo || '').toLowerCase().trim() === targetRow.code.toLowerCase().trim())
        );
        if (matched) {
          const maxAllowed = getMaxAllowedStockForProd(matched);
          if (qAttempt > maxAllowed) {
            inlineStockWarning = {
              productId: matched.id,
              slNo: matched.slNo || targetRow.code,
              name: matched.name,
              requestedQty: qAttempt,
              availableStock: maxAllowed,
              unit: targetRow.unit || matched.unit || 'Case',
              issue: maxAllowed <= 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
            };
          }
        }
      }
    }

    setProductRows((prev) =>
      prev.map((r) => {
        if (r.id === id) {
          const updated = { ...r, [field]: val };
          if (field === 'code') {
            const matched = findProductByCode(val);
            if (matched) {
              updated.particular = matched.name;
              updated.unit = matched.unit || 'Case';
              updated.rate = String(matched.rate || 0);
              if (!updated.quantity || updated.quantity === '0') {
                updated.quantity = '1';
              }
              const q = parseFloat(updated.quantity) || 1;
              const rt = matched.rate || 0;
              updated.amount = (q * rt).toFixed(2);
              if (matched.pcs !== undefined && matched.pcs !== null && matched.pcs > 0) {
                updated.pcs = String(Number(matched.pcs) * q);
              } else if (matched.pcs !== undefined) {
                updated.pcs = String(matched.pcs);
              }
            }
          } else if (field === 'particular') {
            const matched = productOptions.find(
              (p) => p.name.toLowerCase().trim() === val.toLowerCase().trim()
            );
            if (matched) {
              if (!updated.code) updated.code = matched.code || String(matched.slNo || '');
              if (!updated.rate || updated.rate === '0') updated.rate = String(matched.rate || 0);
              if (!updated.unit) updated.unit = matched.unit || 'Case';
              const q = parseFloat(updated.quantity) || 1;
              const rt = parseFloat(updated.rate) || 0;
              updated.amount = (q * rt).toFixed(2);
              if (matched.pcs !== undefined && matched.pcs !== null && matched.pcs > 0) {
                updated.pcs = String(Number(matched.pcs) * q);
              } else if (matched.pcs !== undefined) {
                updated.pcs = String(matched.pcs);
              }
            }
          }
          if (field === 'quantity' || field === 'rate') {
            let q = parseFloat(field === 'quantity' ? val : r.quantity) || 0;
            const rt = parseFloat(field === 'rate' ? val : r.rate) || 0;

            const matched = productOptions.find(
              (p) =>
                p.name.toLowerCase().trim() === updated.particular.toLowerCase().trim() ||
                (updated.code && String(p.code || p.slNo || '').toLowerCase().trim() === updated.code.toLowerCase().trim())
            );

            if (field === 'quantity' && matched) {
              const maxAllowed = getMaxAllowedStockForProd(matched);
              if (q > maxAllowed) {
                q = maxAllowed;
                updated.quantity = String(maxAllowed);
              }
            }

            updated.amount = (q * rt).toFixed(2);

            // Auto calculate pcs when quantity changes
            if (field === 'quantity') {
              if (matched && matched.pcs !== undefined && matched.pcs !== null && matched.pcs > 0) {
                updated.pcs = String(Number(matched.pcs) * (q || 1));
              }
            }
          }
          return updated;
        }
        return r;
      })
    );
    if (inlineStockWarning) {
      showGstStockWarning([inlineStockWarning]);
    }
  };

  const upsertGstProductRow = (newItem: Omit<GstRowItem, 'id'>) => {
    const qNum = parseFloat(newItem.quantity) || 1;
    const rNum = parseFloat(newItem.rate) || 0;
    const addPcs = parseFloat(newItem.pcs || '0') || 0;
    const codeClean = (newItem.code || '').trim().toLowerCase();
    const nameClean = (newItem.particular || '').trim().toLowerCase();

    setProductRows((prev) => {
      const existingIdx = prev.findIndex((r) => {
        const rName = (r.particular || '').trim().toLowerCase();
        if (!rName) return false;
        const rCode = (r.code || '').trim().toLowerCase();
        return (
          (nameClean !== '' && rName === nameClean) ||
          (codeClean !== '' && rCode !== '' && rCode === codeClean)
        );
      });

      if (existingIdx !== -1) {
        return prev.map((r, idx) => {
          if (idx !== existingIdx) return r;
          const prevQ = parseFloat(r.quantity) || 0;
          const newQ = prevQ + qNum;
          const prevPcs = parseFloat(r.pcs || '0') || 0;
          const prevRate = parseFloat(r.rate);
          const effectiveRate = !isNaN(prevRate) && prevRate > 0 ? prevRate : rNum;
          return {
            ...r,
            quantity: String(newQ),
            pcs: String(prevPcs + addPcs),
            rate: String(effectiveRate),
            amount: (newQ * effectiveRate).toFixed(2),
          };
        });
      }

      const existingBlankIdx = prev.findIndex((r) => !r.particular.trim());
      if (existingBlankIdx !== -1) {
        return prev.map((r, idx) => (idx === existingBlankIdx ? { ...r, ...newItem } : r));
      }

      return [...prev, { id: String(Date.now()), ...newItem }];
    });
  };

  const getMaxAllowedStockForProd = (prod: ProductCatalogOption | null | undefined): number => {
    if (!prod) return 0;
    const dbQty = typeof prod.qty === 'number' ? prod.qty : 0;
    const origEditBill = editingBillId
      ? historyList.find((b) => (b._id || b.id) === editingBillId)
      : null;
    const origQty =
      origEditBill && Array.isArray(origEditBill.products)
        ? origEditBill.products.reduce((s: number, ep: any) => {
            const epName = String(ep.particular || ep.name || '').trim().toLowerCase();
            return epName === prod.name.toLowerCase().trim() ? s + (parseFloat(ep.quantity) || 0) : s;
          }, 0)
        : 0;
    return dbQty + origQty;
  };

  const getRemainingStockForProd = (prod: ProductCatalogOption | null | undefined): number => {
    if (!prod) return 0;
    const maxAllowed = getMaxAllowedStockForProd(prod);
    const codeClean = String(prod.code || prod.slNo || '').trim().toLowerCase();
    const nameClean = prod.name.trim().toLowerCase();
    const alreadyAdded = productRows.reduce((sum, r) => {
      const rName = (r.particular || '').trim().toLowerCase();
      if (!rName) return sum;
      const rCode = (r.code || '').trim().toLowerCase();
      if (rName === nameClean || (codeClean !== '' && rCode !== '' && rCode === codeClean)) {
        return sum + (parseFloat(r.quantity) || 0);
      }
      return sum;
    }, 0);
    return Math.max(0, maxAllowed - alreadyAdded);
  };

  const isOptionOutOfStock = (prod: ProductCatalogOption | null | undefined): boolean => {
    if (!prod) return false;
    const maxAllowed = getMaxAllowedStockForProd(prod);
    if (prod.isOutOfStock && maxAllowed <= 0) return true;
    return getRemainingStockForProd(prod) <= 0;
  };

  // Add product from top quick bar
  const handleAddProductFromBar = (prod: ProductCatalogOption) => {
    const maxAllowed = getMaxAllowedStockForProd(prod);
    const rem = getRemainingStockForProd(prod);

    // Block adding Out of Stock product and offer inline Add Qty dialog
    if ((prod.isOutOfStock && maxAllowed <= 0) || maxAllowed <= 0 || rem <= 0) {
      showGstStockWarning([
        {
          productId: prod.id,
          slNo: prod.slNo || prod.code,
          name: prod.name,
          requestedQty: quickQty || '1',
          availableStock: maxAllowed > 0 ? rem : 0,
          unit: prod.unit || quickUnit || 'Case',
          issue: maxAllowed <= 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
        },
      ]);
      return;
    }

    const qNum = parseFloat(quickQty) || 1;
    const codeClean = String(prod.code || prod.slNo || quickCode || '').trim().toLowerCase();
    const nameClean = prod.name.trim().toLowerCase();
    const existingRow = productRows.find((r) => {
      const rName = (r.particular || '').trim().toLowerCase();
      if (!rName) return false;
      const rCode = (r.code || '').trim().toLowerCase();
      return rName === nameClean || (codeClean !== '' && rCode !== '' && rCode === codeClean);
    });
    const alreadyOnBill = existingRow ? parseFloat(existingRow.quantity) || 0 : 0;
    if (alreadyOnBill + qNum > maxAllowed) {
      showGstStockWarning([
        {
          productId: prod.id,
          slNo: prod.slNo || prod.code,
          name: prod.name,
          requestedQty: alreadyOnBill + qNum,
          availableStock: maxAllowed,
          unit: prod.unit || quickUnit || 'Case',
          issue: 'INSUFFICIENT_STOCK',
        },
      ]);
      return;
    }

    const rNum = parseFloat(quickRate) > 0 ? parseFloat(quickRate) : (prod.rate || 0);
    const amt = (qNum * rNum).toFixed(2);
    const itemCode = prod.code || (prod.slNo !== undefined ? String(prod.slNo) : quickCode);
    const itemHsn = quickHsn || prod.hsn || '3604';
    const itemPcs = quickPcs !== '0' && quickPcs ? quickPcs : (prod.pcs ? String(Number(prod.pcs) * qNum) : '0');

    upsertGstProductRow({
      code: itemCode,
      particular: prod.name,
      hsnCode: itemHsn,
      quantity: String(qNum),
      pcs: itemPcs,
      unit: quickUnit || prod.unit || 'Case',
      rate: String(rNum),
      amount: amt,
    });

    setSelectedCatalogProduct(null);
    setQuickCode('');
    setQuickHsn('3604');
    setQuickQty('1');
    setQuickPcs('0');
    setQuickRate('0');
    setTimeout(() => {
      quickCodeInputRef.current?.focus();
    }, 50);
  };

  // Trigger Add Product from Bar or Enter on Rate
  const handleTriggerAddProduct = (specificProd?: ProductCatalogOption) => {
    const prod = specificProd || selectedCatalogProduct || findProductByCode(quickCode);
    if (prod) {
      handleAddProductFromBar(prod);
    } else if (quickCode.trim() || parseFloat(quickRate) > 0) {
      const matched = findProductByCode(quickCode.trim());
      if (matched && isOptionOutOfStock(matched)) {
        handleAddProductFromBar(matched);
        return;
      }
      const qNum = parseFloat(quickQty) || 1;
      const rNum = parseFloat(quickRate) || 0;
      const amt = (qNum * rNum).toFixed(2);
      const itemCode = quickCode.trim();
      const itemHsn = quickHsn || '3604';
      const itemPcs = quickPcs || '0';

      upsertGstProductRow({
        code: itemCode,
        particular: itemCode,
        hsnCode: itemHsn,
        quantity: String(qNum),
        pcs: itemPcs,
        unit: quickUnit || 'Case',
        rate: String(rNum),
        amount: amt,
      });

      setSelectedCatalogProduct(null);
      setQuickCode('');
      setQuickHsn('3604');
      setQuickQty('1');
      setQuickPcs('0');
      setQuickRate('0');
      setTimeout(() => {
        quickCodeInputRef.current?.focus();
      }, 50);
    } else {
      handleAddItem();
      setTimeout(() => {
        quickCodeInputRef.current?.focus();
      }, 50);
    }
  };

  // Filter products in catalog modal (first letter / prefix match)
  const filteredCatalog = useMemo(() => {
    if (!catalogSearchTerm.trim()) return productOptions;
    const term = catalogSearchTerm.toLowerCase().trim();
    const cleanTerm = term.replace(/^#+/, '').trim();
    const digits = cleanTerm.replace(/\D/g, '');
    return productOptions.filter((p) => {
      const cleanName = p.name.toLowerCase().trim();
      const strippedName = cleanName.replace(/^[^a-z0-9]+/i, '');
      const matchName = cleanName.startsWith(term) || strippedName.startsWith(term) || cleanName.startsWith(cleanTerm);
      const slStr = p.slNo !== undefined && p.slNo !== null ? String(p.slNo).trim().toLowerCase() : '';
      const codeStr = p.code ? String(p.code).trim().toLowerCase() : '';
      const skuStr = p.sku ? String(p.sku).trim().toLowerCase() : '';
      const matchSlNo = slStr ? (slStr.startsWith(cleanTerm) || (digits ? slStr.startsWith(digits) : false)) : false;
      const matchCode = codeStr ? (codeStr.startsWith(cleanTerm) || (digits ? codeStr.startsWith(digits) : false)) : false;
      const matchSku = skuStr ? skuStr.startsWith(cleanTerm) : false;
      const matchCat = p.category ? p.category.toLowerCase().trim().startsWith(term) : false;
      return matchName || matchCode || matchSlNo || matchSku || matchCat;
    });
  }, [productOptions, catalogSearchTerm]);

  // Build Print Data Object
  const buildCurrentGstBillData = (): GstBillPrintData => {
    const validRows: GstProductItem[] = calculations.computedRows
      .filter((r) => r.particular.trim() !== '')
      .map((r) => ({
        particular: r.particular.trim(),
        hsnCode: r.hsnCode || '3604',
        quantity: r.quantity || '0',
        pcs: r.pcs || '0',
        unit: r.unit || 'Case',
        per: r.unit || 'Case',
        rate: r.rate || '0',
        amount: r.amount || '0',
        taxableAmount: r.amount || '0',
      }));

    const salesInvSettings = getModulePrintSettings('salesInvoice');
    const enteredPaidNum = Math.max(0, parseFloat(paidAmount) || 0);
    const computedStatus: 'PAID' | 'PARTIAL' | 'UNPAID' =
      enteredPaidNum >= calculations.netAmountNum && calculations.netAmountNum > 0
        ? 'PAID'
        : enteredPaidNum > 0
        ? 'PARTIAL'
        : 'UNPAID';

    return {
      billNo,
      date: billDate,
      customerName: (customerName || '').trim(),
      agent: (agent || '').trim(),
      customerPhone: (customerPhone || '').trim(),
      customerAddress: (customerAddress || '').trim(),
      customerGst: (customerGst || '').trim(),
      customerAadhar: (customerAadhar || '').trim(),
      deliveryName: (customerName || '').trim(),
      deliveryAddress: (customerAddress || '').trim(),
      deliveryAadhar: (customerAadhar || '').trim(),
      placeOfSupply: 'Tamil Nadu (33)',
      reverseCharge: 'No',
      despatchFrom: salesInvSettings.despatchFrom.trim() || 'SIVAKASI',
      despatchTo: (despatchedTo || customerAddress || '').trim(),
      dispatchFrom: salesInvSettings.despatchFrom.trim() || 'SIVAKASI',
      dispatchTo: (despatchedTo || customerAddress || '').trim(),
      transport: (lorryTransport || '').trim(),
      lorryTransport: (lorryTransport || '').trim(),
      lrNo: (lrNo || '').trim(),
      lrDate: (lrDate || '').trim(),
      caseCount: totalCases || String(calculations.autoCases),
      companyName: salesInvSettings.companyName.trim() || storeSettings.companyName || 'THULASI CRACKERS',
      companyAddress: salesInvSettings.address.trim() || storeSettings.address,
      companyCity: storeSettings.city,
      companyPincode: storeSettings.pincode,
      companyState: storeSettings.state,
      companyPhone: salesInvSettings.phone.trim() || storeSettings.phone,
      companyWhatsapp: storeSettings.whatsapp,
      gstin: salesInvSettings.gstin.trim() || storeSettings.gstin || '',
      licNo: salesInvSettings.licNo.trim() || storeSettings.licNo || '',
      hsnNo: salesInvSettings.hsnCode.trim() || '3604',
      products: validRows,
      subtotal: calculations.subTotal,
      taxType,
      taxPercent,
      cgstPercent: calculations.cgstPct,
      cgstTotal: calculations.cgstRs,
      sgstPercent: calculations.sgstPct,
      sgstTotal: calculations.sgstRs,
      igstPercent: calculations.igstPct,
      igstTotal: calculations.igstRs,
      roundOff: calculations.roundOff,
      total: calculations.netAmount,
      previousTurnover: '0.00',
      thisBillTurnover: calculations.netAmount,
      totalTurnover: calculations.netAmount,
      paymentStatus: computedStatus,
      paidAmount: enteredPaidNum.toFixed(2),
      applyGst: true,
      invoiceCopy: 'ORIGINAL',
    };
  };

  // Duplicate for Multiple Customers State & Memo
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);

  const handleOpenDuplicateModal = () => {
    const validProducts = productRows.filter((r) => r.particular.trim() !== '');
    if (validProducts.length === 0) {
      setSnackbarMessage('Please add at least one product with name before duplicating.');
      setSnackbarOpen(true);
      return;
    }
    setDuplicateModalOpen(true);
  };

  const currentGstTemplateBill = useMemo(() => {
    const billData = buildCurrentGstBillData();
    return {
      billNo: billData.billNo,
      date: billData.date,
      year: selectedYear,
      customerName: billData.customerName,
      agent: billData.agent || '',
      customerPhone: billData.customerPhone || '',
      customerAddress: billData.customerAddress || '',
      customerGst: billData.customerGst || '',
      customerAadhar: billData.customerAadhar || '',
      despatchTo: billData.despatchTo || '',
      lorryTransport: billData.lorryTransport || '',
      lrNo: billData.lrNo || '',
      lrDate: billData.lrDate || '',
      caseCount: String(billData.caseCount || '0'),
      companyName: billData.companyName || 'Thulasi Crackers',
      taxType,
      taxPercent,
      cgstPercent: calculations.cgstPct,
      cgstTotal: calculations.cgstRs,
      sgstPercent: calculations.sgstPct,
      sgstTotal: calculations.sgstRs,
      igstPercent: calculations.igstPct,
      igstTotal: calculations.igstRs,
      subTotal: calculations.subTotal,
      amount: calculations.subTotal,
      total: calculations.netAmount,
      netAmount: calculations.netAmount,
      roundOff: calculations.roundOff,
      inWords: calculations.inWords,
      billFlag: billFlag ? 'YES' : 'NO',
      billType: 'GST',
      products: billData.products.map((p) => ({
        particular: p.particular,
        quantity: String(p.quantity),
        pcs: String(p.pcs || '0'),
        rate: String(p.rate),
        pktUnit: String(p.unit || 'Case'),
        amount: String(p.amount),
        hsnCode: String(p.hsnCode || '3604'),
        taxableAmount: String(p.taxableAmount || p.amount),
        gstRate: taxPercent,
        cgst: calculations.cgstRs,
        sgst: calculations.sgstRs,
        igst: calculations.igstRs,
      })),
    };
  }, [
    billNo,
    billDate,
    selectedYear,
    customerName,
    agent,
    customerPhone,
    customerAddress,
    customerGst,
    customerAadhar,
    despatchedTo,
    lorryTransport,
    lrNo,
    lrDate,
    totalCases,
    taxType,
    taxPercent,
    calculations,
    billFlag,
    productRows,
    storeSettings,
  ]);

  // Execute Save Bill
  const executeSaveBill = async () => {
    // Validate bill date against selected year
    if (!validateDateMatchesYear(billDate, selectedYear)) {
      setSnackbarMessage(`Bill date (${billDate}) does not belong to the selected year ${selectedYear}. Please select a date from ${selectedYear}.`);
      setSnackbarOpen(true);
      return;
    }

    if (!customerName.trim()) {
      setSnackbarMessage('Please select or enter Customer Name');
      setSnackbarOpen(true);
      return;
    }

    const mobileErr = validateMobileNumber(customerPhone);
    if (mobileErr) {
      setSnackbarMessage(mobileErr);
      setSnackbarOpen(true);
      return;
    }

    const aadharErr = validateAadharNumber(customerAadhar);
    if (aadharErr) {
      setSnackbarMessage(aadharErr);
      setSnackbarOpen(true);
      return;
    }

    const validProducts = productRows.filter((r) => r.particular.trim() !== '');
    if (validProducts.length === 0) {
      setSnackbarMessage('Please add at least one product with name');
      setSnackbarOpen(true);
      return;
    }

    // Block saving if any product is Out of Stock or exceeds available Qty
    const stockIssues: StockWarningItem[] = [];
    const origEditBill = editingBillId
      ? historyList.find((b) => (b._id || b.id) === editingBillId)
      : null;

    validProducts.forEach((r, idx) => {
      const match =
        productOptions.find((p) => p.name.toLowerCase().trim() === r.particular.toLowerCase().trim()) ||
        (r.code ? findProductByCode(r.code) : null);
      if (!match) return;
      const dbQty = typeof match.qty === 'number' ? match.qty : 0;
      const origQty =
        origEditBill && Array.isArray(origEditBill.products)
          ? origEditBill.products.reduce((s: number, ep: any) => {
              const epName = String(ep.particular || ep.name || '').trim().toLowerCase();
              return epName === match.name.toLowerCase().trim() ? s + (parseFloat(ep.quantity) || 0) : s;
            }, 0)
          : 0;
      const maxAllowed = dbQty + origQty;
      const reqQty = parseFloat(r.quantity) || 0;

      if (match.isOutOfStock || maxAllowed <= 0) {
        stockIssues.push({
          productId: match.id,
          slNo: match.slNo || r.code || idx + 1,
          name: r.particular,
          requestedQty: reqQty || '1',
          availableStock: 0,
          unit: r.unit || match.unit || 'Case',
          issue: 'OUT_OF_STOCK',
        });
      } else if (reqQty > maxAllowed) {
        stockIssues.push({
          productId: match.id,
          slNo: match.slNo || r.code || idx + 1,
          name: r.particular,
          requestedQty: reqQty,
          availableStock: maxAllowed,
          unit: r.unit || match.unit || 'Case',
          issue: 'INSUFFICIENT_STOCK',
        });
      }
    });

    if (stockIssues.length > 0) {
      showGstStockWarning(stockIssues);
      return;
    }

    setSavingBill(true);
    const billData = buildCurrentGstBillData();

    try {
      const payload = {
        billNo: billData.billNo,
        date: billData.date,
        year: selectedYear,
        customerName: billData.customerName,
        agent: billData.agent || agent.trim(),
        customerPhone: billData.customerPhone || '',
        customerAddress: billData.customerAddress || '',
        customerGst: billData.customerGst || '',
        customerAadhar: billData.customerAadhar || '',
        despatchTo: billData.despatchTo || '',
        lorryTransport: billData.lorryTransport || '',
        lrNo: billData.lrNo || '',
        lrDate: billData.lrDate || '',
        caseCount: String(billData.caseCount || '0'),
        companyName: billData.companyName || 'THULASI CRACKERS',
        taxType,
        taxPercent,
        applyGst: true,
        cgstPercent: calculations.cgstPct,
        cgstTotal: calculations.cgstRs,
        sgstPercent: calculations.sgstPct,
        sgstTotal: calculations.sgstRs,
        igstPercent: calculations.igstPct,
        igstTotal: calculations.igstRs,
        subTotal: calculations.subTotal,
        amount: calculations.subTotal,
        total: calculations.netAmount,
        netAmount: calculations.netAmount,
        roundOff: calculations.roundOff,
        paidAmount: billData.paidAmount || '0.00',
        paymentStatus: billData.paymentStatus || 'UNPAID',
        inWords: calculations.inWords,
        billFlag: billFlag ? 'YES' : 'NO',
        billType: 'GST',
        products: billData.products.map((p) => ({
          particular: p.particular,
          quantity: String(p.quantity),
          pcs: String(p.pcs || '0'),
          rate: String(p.rate),
          pktUnit: String(p.unit || 'Case'),
          amount: String(p.amount),
          hsnCode: String(p.hsnCode || '3604'),
          taxableAmount: String(p.taxableAmount || p.amount),
          gstRate: taxPercent,
          cgst: calculations.cgstRs,
          sgst: calculations.sgstRs,
          igst: calculations.igstRs,
        })),
      };

      if (editingBillId) {
        await ParticularsApi.update(editingBillId, payload);
      } else {
        await ParticularsApi.create(payload);
      }

      // Refresh product stock and price map rates immediately after deduction
      Promise.all([
        ProductsApi.getAll(undefined, selectedYear).catch(() => []),
        fetchPriceMaps(selectedYear).catch(() => []),
      ])
        .then(([prodRes, priceMapsRes]) => {
          setProductOptions(buildGstProductOptions(prodRes, priceMapsRes));
        })
        .catch(() => {});

      // Save to local storage cache
      const existingHistoryRaw = localStorage.getItem(GST_LOCAL_HISTORY_KEY);
      const existingHistory: any[] = existingHistoryRaw ? JSON.parse(existingHistoryRaw) : [];
      const updatedHistory = [
        { ...billData, _id: editingBillId || undefined },
        ...existingHistory.filter((b) => b.billNo !== billData.billNo && (editingBillId ? (b._id !== editingBillId && b.id !== editingBillId) : true)),
      ];
      localStorage.setItem(GST_LOCAL_HISTORY_KEY, JSON.stringify(updatedHistory));

      setSnackbarMessage(
        editingBillId
          ? `GST Bill #${billData.billNo} updated successfully!`
          : `GST Bill #${billData.billNo} saved successfully!`
      );
      setSnackbarOpen(true);

      // Open PDF Preview & Print Modal
      setSelectedBillForPrint(billData);
      setPrintModalOpen(true);

      setEditingBillId(null);
      window.dispatchEvent(new Event('thulasi_bill_saved'));
      fetchGstHistory();
      if (sessions.length > 1) {
        const remaining = sessions.filter((s) => s.id !== activeSessionId);
        const nextId = remaining[0].id;
        setSessions(remaining);
        setActiveSessionId(nextId);
        saveGstSessions(remaining, nextId);
        applySessionToForm(remaining[0]);
      } else {
        await handleResetForm();
      }
    } catch (e: any) {
      console.error('Error saving GST bill', e);
      setSnackbarMessage(e.message || 'Failed to save GST Bill');
      setSnackbarOpen(true);
    } finally {
      setSavingBill(false);
    }
  };

  const handleSaveBill = async () => {
    const currentSystemYear = new Date().getFullYear();
    const currentSystemYearStr = currentSystemYear.toString();
    const selectedViewYear = getSelectedBillYear();

    if (Number(selectedYear) !== currentSystemYear || String(selectedViewYear) !== currentSystemYearStr) {
      triggerYearRestrictionDialog({
        selectedYear: String(selectedYear || selectedViewYear),
        currentSystemYear: currentSystemYearStr,
        onProceed: () => executeSaveBill(),
      });
      return;
    }
    executeSaveBill();
  };

  // Print Current Form
  const handlePrintCurrent = () => {
    const billData = buildCurrentGstBillData();
    setSelectedBillForPrint(billData);
    setPrintModalOpen(true);
  };

  // Generate filler rows so grid looks authentic to desktop ERP
  const minRowsDisplay = 10;
  const emptyRowsCount = Math.max(0, minRowsDisplay - productRows.length);

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      {/* Outer Window Card */}
      <Box
        sx={{
          bgcolor: '#FFFFFF',
          border: '1px solid #9BB3CC',
          borderRadius: '4px',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Window Title Header Bar: "Sales Invoice Form" */}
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
            gap: 0.8,
          }}
        >
          {/* Title & Icon */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
            <ReceiptLongRoundedIcon sx={{ fontSize: 18, color: '#0284C7', flexShrink: 0 }} />
            <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', letterSpacing: '0.01em', whiteSpace: 'nowrap' }}>
              Sales Invoice Form
            </Typography>
          </Box>

          {/* Right: Subtabs Switcher */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
            <Button
              size="small"
              onClick={() => {
                const openNewSession = () => {
                  handleCreateNewSession(selectedYear);
                  setActiveSubTab('create');
                };

                const currentSystemYear = new Date().getFullYear();
                if (Number(selectedYear) !== currentSystemYear) {
                  triggerYearRestrictionDialog({
                    selectedYear: String(selectedYear),
                    currentSystemYear: String(currentSystemYear),
                    onProceed: () => openNewSession(),
                  });
                  return;
                }
                openNewSession();
              }}
              startIcon={<AddRoundedIcon sx={{ fontSize: 14 }} />}
              sx={{
                height: '24px',
                fontSize: '11.5px',
                fontWeight: 700,
                textTransform: 'none',
                bgcolor: activeSubTab === 'create' ? '#1E40AF' : '#EDF4FB',
                color: activeSubTab === 'create' ? '#FFFFFF' : '#1E3A8A',
                border: '1px solid #94A3B8',
                px: 1.2,
                borderRadius: '3px',
                '&:hover': { bgcolor: activeSubTab === 'create' ? '#1D4ED8' : '#D9E4F2' },
              }}
            >
              + New Bill
            </Button>

            <Button
              size="small"
              onClick={() => {
                setActiveSubTab(activeSubTab === 'create' ? 'history' : 'create');
                if (activeSubTab === 'create') fetchGstHistory();
              }}
              startIcon={activeSubTab === 'create' ? <HistoryRoundedIcon sx={{ fontSize: 14 }} /> : <ArrowBackRoundedIcon sx={{ fontSize: 14 }} />}
              sx={{
                height: '24px',
                fontSize: '11.5px',
                fontWeight: 700,
                textTransform: 'none',
                bgcolor: activeSubTab === 'history' ? '#1E40AF' : '#EDF4FB',
                color: activeSubTab === 'history' ? '#FFFFFF' : '#1E3A8A',
                border: '1px solid #94A3B8',
                px: 1.2,
                borderRadius: '3px',
                '&:hover': { bgcolor: activeSubTab === 'history' ? '#1D4ED8' : '#D9E4F2' },
              }}
            >
              {activeSubTab === 'create' ? `History (${historyList.length})` : 'Sales Invoice Form'}
            </Button>

            <Button
              size="small"
              variant="outlined"
              startIcon={<SettingsRoundedIcon sx={{ fontSize: 15 }} />}
              onClick={() => setModuleSettingsOpen(true)}
              sx={{
                height: '24px',
                px: 1.2,
                bgcolor: '#FFFFFF',
                borderColor: '#0284C7',
                color: '#0284C7',
                fontSize: '11.5px',
                fontWeight: 700,
                textTransform: 'none',
                borderRadius: '3px',
                '&:hover': { bgcolor: '#E0F2FE', borderColor: '#0369A1' },
              }}
            >
              Settings
            </Button>
          </Box>
        </Box>

        {/* CREATE GST INVOICE VIEW */}
        {activeSubTab === 'create' ? (
          <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA' }}>
            {/* Multi-Session Tabs Bar */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.8,
                mb: 1.2,
                pb: 0.8,
                borderBottom: '1px solid #CBD5E1',
                overflowX: 'auto',
                '&::-webkit-scrollbar': { height: '4px' },
                '&::-webkit-scrollbar-thumb': { bgcolor: '#94A3B8', borderRadius: '4px' },
              }}
            >
              <Typography
                sx={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#475569',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  mr: 0.5,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                Active Sessions:
              </Typography>

              {sessions.map((sess, idx) => {
                const isActive = sess.id === activeSessionId;
                const rowCount = (sess.productRows || []).filter((r) => r.particular && r.particular.trim() !== '').length;
                const displayName = sess.customerName?.trim()
                  ? sess.customerName
                  : sess.title || `Sales Invoice ${idx + 1}`;

                return (
                  <Box
                    key={sess.id}
                    onClick={() => handleSwitchSession(sess.id)}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      flexShrink: 0,
                      gap: 0.8,
                      px: 1.2,
                      py: 0.4,
                      borderRadius: '4px',
                      cursor: 'pointer',
                      bgcolor: isActive ? '#1E40AF' : '#FFFFFF',
                      color: isActive ? '#FFFFFF' : '#334155',
                      border: `1px solid ${isActive ? '#1E40AF' : '#CBD5E1'}`,
                      fontSize: '11.5px',
                      fontWeight: isActive ? 700 : 600,
                      whiteSpace: 'nowrap',
                      boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                      transition: 'all 0.15s ease',
                      '&:hover': {
                        bgcolor: isActive ? '#1E3A8A' : '#F1F5F9',
                      },
                    }}
                  >
                    <span>{displayName}</span>
                    {rowCount > 0 && (
                      <span
                        style={{
                          fontSize: '10px',
                          padding: '1px 5px',
                          borderRadius: '10px',
                          backgroundColor: isActive ? 'rgba(255,255,255,0.25)' : '#E2E8F0',
                          color: isActive ? '#FFFFFF' : '#0F172A',
                          fontWeight: 700,
                        }}
                      >
                        {rowCount} {rowCount === 1 ? 'item' : 'items'}
                      </span>
                    )}
                    {sessions.length > 1 && (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCloseSession(sess.id);
                        }}
                        style={{
                          cursor: 'pointer',
                          opacity: 0.8,
                          fontWeight: 800,
                          padding: '0 2px',
                          marginLeft: '2px',
                        }}
                        title="Close session"
                      >
                        ✕
                      </span>
                    )}
                  </Box>
                );
              })}

              {/* + New Bill Session Button */}
              <Button
                size="small"
                onClick={() => {
                  const currentSystemYear = new Date().getFullYear();
                  if (Number(selectedYear) !== currentSystemYear) {
                    triggerYearRestrictionDialog({
                      selectedYear: String(selectedYear),
                      currentSystemYear: String(currentSystemYear),
                      onProceed: () => handleCreateNewSession(selectedYear),
                    });
                    return;
                  }
                  handleCreateNewSession(selectedYear);
                }}
                startIcon={<AddRoundedIcon sx={{ fontSize: 14 }} />}
                sx={{
                  bgcolor: '#ECFDF5',
                  border: '1px dashed #059669',
                  color: '#047857',
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'none',
                  height: '26px',
                  px: 1.2,
                  whiteSpace: 'nowrap',
                  '&:hover': { bgcolor: '#D1FAE5' },
                }}
              >
                + New Bill Session
              </Button>

              {/* Duplicate for Multiple Customers Quick Button in GST Session Bar */}
              <Button
                size="small"
                onClick={handleOpenDuplicateModal}
                startIcon={<ContentCopyRoundedIcon sx={{ fontSize: 13 }} />}
                sx={{
                  bgcolor: '#EFF6FF',
                  border: '1px solid #93C5FD',
                  color: '#1E40AF',
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'none',
                  height: '26px',
                  px: 1.2,
                  whiteSpace: 'nowrap',
                  '&:hover': { bgcolor: '#DBEAFE' },
                }}
              >
                Duplicate to Customers
              </Button>
            </Box>

            {/* Editing Active Notice Banner */}
            {editingBillId && (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  bgcolor: '#FEF3C7',
                  border: '1.5px solid #F59E0B',
                  borderRadius: '4px',
                  px: 1.5,
                  py: 0.7,
                  mb: 1,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <EditRoundedIcon sx={{ fontSize: 18, color: '#B45309' }} />
                  <Typography sx={{ fontSize: '12px', fontWeight: 800, color: '#92400E' }}>
                    Editing Sales Invoice #{billNo} {customerName ? `— ${customerName}` : ''}
                  </Typography>
                  <Typography sx={{ fontSize: '11px', color: '#B45309' }}>
                    (Modify products or customer details, then click "Update Bill")
                  </Typography>
                </Box>
                <Button
                  size="small"
                  onClick={() => handleResetForm()}
                  sx={{
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'none',
                    color: '#92400E',
                    bgcolor: '#FDE68A',
                    border: '1px solid #F59E0B',
                    py: 0.2,
                    px: 1.2,
                    height: '24px',
                    borderRadius: '3px',
                    '&:hover': { bgcolor: '#FCD34D' },
                  }}
                >
                  Cancel Edit
                </Button>
              </Box>
            )}

            {/* ========================================================= */}
            {/* TOP SECTION: 3 FIELDSETS (Bill Info, Customer Info, Despatch Info) */}
            {/* ========================================================= */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr',
                  md: '220px 1fr 310px',
                },
                gap: 1,
                mb: 1,
                alignItems: 'stretch',
              }}
            >
              {/* Fieldset 1: Bill Info (Left) */}
              <fieldset className="erp-fieldset">
                <legend className="erp-legend">Bill Info</legend>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, pt: 0.5 }}>
                  {/* Bill No */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '60px' }}>
                      Bill No
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <input
                        type="text"
                        value={billNo}
                        onChange={(e) => setBillNo(e.target.value)}
                        className="erp-input"
                        style={{ width: '105px', fontWeight: 600 }}
                      />
                      <span style={{ color: '#DC2626', fontWeight: 700 }}>*</span>
                    </Box>
                  </Box>

                  {/* Date */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '60px' }}>
                      Date
                    </Typography>
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        bgcolor: '#FFFFFF',
                        border: '1px solid #94A3B8',
                        borderRadius: '2px',
                        px: 0.5,
                        width: '120px',
                        position: 'relative',
                        '&:focus-within': {
                          borderColor: '#1E40AF',
                          boxShadow: '0 0 0 1px rgba(30, 64, 175, 0.2)',
                        },
                      }}
                    >
                      <input
                        type="text"
                        value={billDate}
                        onChange={(e) => handleBillDateChange(e.target.value)}
                        placeholder="DD-MM-YYYY"
                        style={{
                          border: 'none',
                          outline: 'none',
                          width: '100%',
                          fontSize: '12px',
                          color: '#0F172A',
                          background: 'transparent',
                        }}
                      />
                      <IconButton
                        size="small"
                        onClick={() => {
                          try {
                            billDatePickerRef.current?.showPicker?.();
                          } catch {
                            billDatePickerRef.current?.focus();
                          }
                        }}
                        title="Select Date"
                        sx={{
                          p: '2px',
                          color: '#1E40AF',
                          '&:hover': { bgcolor: '#EFF6FF' },
                        }}
                      >
                        <CalendarMonthRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                      <input
                        type="date"
                        ref={billDatePickerRef}
                        value={toIsoDate(billDate)}
                        onChange={(e) => {
                          if (e.target.value) {
                            handleBillDateChange(fromIsoDate(e.target.value));
                          }
                        }}
                        tabIndex={-1}
                        style={{
                          position: 'absolute',
                          right: 0,
                          top: 0,
                          width: '28px',
                          height: '100%',
                          opacity: 0,
                          cursor: 'pointer',
                          zIndex: 2,
                        }}
                      />
                    </Box>
                  </Box>
                </Box>
              </fieldset>

              {/* Fieldset 2: Customer Info (Middle) */}
              <fieldset className="erp-fieldset">
                <legend className="erp-legend">Customer Info</legend>
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: { xs: 'column', sm: 'row' },
                    alignItems: 'center',
                    gap: 1,
                    height: '100%',
                  }}
                >
                  {/* Left part: Customer Selection dropdown */}
                  <Box sx={{ flex: 1, width: '100%', display: 'flex', flexDirection: 'column', gap: 0.6 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', whiteSpace: 'nowrap' }}>
                        Customer
                      </Typography>
                      <span style={{ color: '#DC2626', fontWeight: 700 }}>*</span>
                    </Box>
                    <Autocomplete
                      size="small"
                      fullWidth
                      options={customerOptions}
                      getOptionLabel={(opt) => opt.name}
                      value={selectedCustomer}
                      onChange={handleSelectCustomer}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          placeholder="--Select Customer--"
                          sx={{
                            '& .MuiOutlinedInput-root': {
                              height: '28px',
                              fontSize: '12px',
                              padding: '0 4px',
                              bgcolor: '#FFFFFF',
                              borderColor: '#94A3B8',
                            },
                          }}
                        />
                      )}
                    />
                  </Box>

                  {/* Center: Bold OR */}
                  <Typography
                    sx={{
                      fontWeight: 900,
                      fontSize: '14px',
                      color: '#1E3A8A',
                      px: 0.8,
                      userSelect: 'none',
                    }}
                  >
                    OR
                  </Typography>

                  {/* Right part: New Customer Fields */}
                  <Box sx={{ flex: 1.3, width: '100%', display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                    <Typography
                      sx={{
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: '#0284C7',
                        textDecoration: 'underline',
                        cursor: 'default',
                        mb: 0.2,
                      }}
                    >
                      New Customer
                    </Typography>

                    {/* Name */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '55px' }}>
                        Name
                      </Typography>
                      <input
                        ref={newCustNameRef}
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            newCustAgentRef.current?.focus();
                            newCustAgentRef.current?.select();
                          }
                        }}
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>

                    {/* Agent */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '55px' }}>
                        Agent
                      </Typography>
                      <input
                        ref={newCustAgentRef}
                        type="text"
                        value={agent}
                        onChange={(e) => setAgent(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            newCustAddressRef.current?.focus();
                            newCustAddressRef.current?.select();
                          }
                        }}
                        placeholder="Agent name..."
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>

                    {/* Address */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '55px' }}>
                        Address
                      </Typography>
                      <input
                        ref={newCustAddressRef}
                        type="text"
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            newCustGstRef.current?.focus();
                            newCustGstRef.current?.select();
                          }
                        }}
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>

                    {/* GST */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '55px' }}>
                        GST
                      </Typography>
                      <input
                        ref={newCustGstRef}
                        type="text"
                        value={customerGst}
                        onChange={(e) => setCustomerGst(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            newCustAadharRef.current?.focus();
                            newCustAadharRef.current?.select();
                          }
                        }}
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>

                    {/* Aadhar No */}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '55px' }}>
                        Aadhar No
                      </Typography>
                      <input
                        ref={newCustAadharRef}
                        type="tel"
                        inputMode="numeric"
                        maxLength={12}
                        placeholder="12-digit Aadhar number"
                        value={customerAadhar}
                        onChange={(e) => setCustomerAadhar(sanitizeAadharInput(e.target.value))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            quickProductInputRef.current?.focus();
                          }
                        }}
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>
                  </Box>
                </Box>
              </fieldset>

              {/* Fieldset 3: Despatch Info (Right) */}
              <fieldset className="erp-fieldset">
                <legend className="erp-legend">Despatch Info</legend>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6, pt: 0.2 }}>
                  {/* Despatched To */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '95px' }}>
                      Despatched To
                    </Typography>
                    <input
                      type="text"
                      value={despatchedTo}
                      onChange={(e) => setDespatchedTo(e.target.value)}
                      className="erp-input"
                      style={{ flex: 1, maxWidth: '175px' }}
                    />
                  </Box>

                  {/* Lorry Transport */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '95px' }}>
                      Lorry Transport
                    </Typography>
                    <input
                      type="text"
                      value={lorryTransport}
                      onChange={(e) => setLorryTransport(e.target.value)}
                      className="erp-input"
                      style={{ flex: 1, maxWidth: '175px' }}
                    />
                  </Box>

                  {/* LR No */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '95px' }}>
                      LR No
                    </Typography>
                    <input
                      type="text"
                      value={lrNo}
                      onChange={(e) => setLrNo(e.target.value)}
                      className="erp-input"
                      style={{ flex: 1, maxWidth: '175px' }}
                    />
                  </Box>

                  {/* LR Date */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '95px' }}>
                      LR Date
                    </Typography>
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        bgcolor: '#FFFFFF',
                        border: '1px solid #94A3B8',
                        borderRadius: '2px',
                        px: 0.5,
                        flex: 1,
                        maxWidth: '175px',
                        position: 'relative',
                        '&:focus-within': {
                          borderColor: '#1E40AF',
                          boxShadow: '0 0 0 1px rgba(30, 64, 175, 0.2)',
                        },
                      }}
                    >
                      <input
                        type="text"
                        value={lrDate}
                        onChange={(e) => setLrDate(e.target.value)}
                        placeholder="DD-MM-YYYY"
                        style={{
                          border: 'none',
                          outline: 'none',
                          width: '100%',
                          fontSize: '12px',
                          color: '#0F172A',
                          background: 'transparent',
                        }}
                      />
                      <IconButton
                        size="small"
                        onClick={() => {
                          try {
                            lrDatePickerRef.current?.showPicker?.();
                          } catch {
                            lrDatePickerRef.current?.focus();
                          }
                        }}
                        title="Select LR Date"
                        sx={{
                          p: '2px',
                          color: '#1E40AF',
                          '&:hover': { bgcolor: '#EFF6FF' },
                        }}
                      >
                        <CalendarMonthRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                      <input
                        type="date"
                        ref={lrDatePickerRef}
                        value={toIsoDate(lrDate)}
                        onChange={(e) => {
                          if (e.target.value) {
                            setLrDate(fromIsoDate(e.target.value));
                          }
                        }}
                        tabIndex={-1}
                        style={{
                          position: 'absolute',
                          right: 0,
                          top: 0,
                          width: '28px',
                          height: '100%',
                          opacity: 0,
                          cursor: 'pointer',
                          zIndex: 2,
                        }}
                      />
                    </Box>
                  </Box>

                  {/* Total Cases */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '95px' }}>
                      Total Cases
                    </Typography>
                    <input
                      type="text"
                      value={totalCases}
                      onChange={(e) => {
                        setTotalCases(e.target.value);
                        setTotalCasesManual(true);
                      }}
                      className="erp-input"
                      style={{ flex: 1, maxWidth: '175px', textAlign: 'right' }}
                    />
                  </Box>
                </Box>
              </fieldset>
            </Box>

            {/* ========================================================= */}
            {/* QUICK PRODUCT SELECTION BAR */}
            {/* ========================================================= */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                bgcolor: '#FFFFFF',
                border: '1px solid #B0C4DE',
                borderRadius: '4px',
                p: 0.8,
                mb: 1,
                flexWrap: 'wrap',
              }}
            >
              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                Code
              </Typography>
              <input
                ref={quickCodeInputRef}
                type="text"
                value={quickCode}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuickCode(val);
                  const matched = findProductByCode(val);
                  if (matched) {
                    setSelectedCatalogProduct(matched);
                    setQuickRate(String(matched.rate || 0));
                    setQuickUnit(matched.unit || 'Case');
                    const qVal = parseFloat(quickQty) || 1;
                    setQuickPcs(matched.pcs ? String(Number(matched.pcs) * qVal) : '0');
                  } else if (!val.trim()) {
                    setSelectedCatalogProduct(null);
                    setQuickPcs('0');
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    quickQtyInputRef.current?.focus();
                    quickQtyInputRef.current?.select();
                  }
                }}
                placeholder="Code"
                className="erp-input"
                style={{ width: '75px' }}
              />

              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', ml: 0.5 }}>
                Product
              </Typography>
              <Autocomplete
                size="small"
                sx={{ flex: 1, minWidth: '200px' }}
                options={productOptions}
                filterOptions={(options, state) => {
                  const input = state.inputValue.toLowerCase().trim();
                  if (!input) return options;
                  return options.filter((opt) => {
                    const cleanName = opt.name.toLowerCase().trim();
                    const strippedName = cleanName.replace(/^[^a-z0-9]+/i, '');
                    return cleanName.startsWith(input) || strippedName.startsWith(input);
                  });
                }}
                getOptionLabel={(opt) => {
                  const isOut = isOptionOutOfStock(opt);
                  return `${opt.name} - ₹${opt.rate || 0}${isOut ? ' [OUT OF STOCK - ADD QTY]' : ''}`;
                }}
                renderOption={(props, opt) => {
                  const isOut = isOptionOutOfStock(opt);
                  return (
                    <li
                      {...props}
                      key={opt.id || opt.name}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        backgroundColor: isOut ? '#FEF2F2' : undefined,
                        cursor: 'pointer',
                      }}
                    >
                      <span style={{ color: isOut ? '#DC2626' : 'inherit', textDecoration: isOut ? 'line-through' : 'none' }}>
                        {opt.name} - ₹{opt.rate || 0}
                      </span>
                      {isOut && (
                        <span style={{ fontSize: '10px', color: '#B91C1C', fontWeight: 800, backgroundColor: '#FEE2E2', border: '1px solid #FCA5A5', padding: '1px 6px', borderRadius: '3px', marginLeft: '6px' }}>
                          OUT OF STOCK • + ADD QTY
                        </span>
                      )}
                    </li>
                  );
                }}
                value={selectedCatalogProduct}
                onChange={(_, opt) => {
                  if (opt && isOptionOutOfStock(opt)) {
                    const rem = getRemainingStockForProd(opt);
                    const maxAllowed = getMaxAllowedStockForProd(opt);
                    showGstStockWarning([
                      {
                        productId: opt.id,
                        slNo: opt.slNo || opt.code,
                        name: opt.name,
                        requestedQty: quickQty || '1',
                        availableStock: maxAllowed > 0 ? rem : 0,
                        unit: opt.unit || quickUnit || 'Case',
                        issue: maxAllowed <= 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
                      },
                    ]);
                    return;
                  }
                  setSelectedCatalogProduct(opt);
                  if (opt) {
                    setQuickCode(opt.code || (opt.slNo !== undefined ? String(opt.slNo) : ''));
                    setQuickUnit(opt.unit || 'Case');
                    setQuickRate(String(opt.rate || 0));
                    setQuickHsn(opt.hsn || '3604');
                    const qVal = parseFloat(quickQty) || 1;
                    setQuickPcs(opt.pcs ? String(Number(opt.pcs) * qVal) : '0');
                    setTimeout(() => {
                      quickQtyInputRef.current?.focus();
                      quickQtyInputRef.current?.select();
                    }, 50);
                  }
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    slotProps={{
                      ...params.slotProps,
                      htmlInput: {
                        ...params.slotProps?.htmlInput,
                        ref: (node: HTMLInputElement | null) => {
                          quickProductInputRef.current = node;
                          const paramRef = (params.slotProps?.htmlInput as any)?.ref;
                          if (typeof paramRef === 'function') paramRef(node);
                          else if (paramRef && typeof paramRef === 'object') paramRef.current = node;
                        },
                      },
                    }}
                    placeholder="Select / search product item..."
                    sx={{
                      '& .MuiOutlinedInput-root': {
                        height: '26px',
                        fontSize: '12px',
                        padding: '0 4px',
                        borderColor: '#94A3B8',
                      },
                    }}
                  />
                )}
              />

              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', ml: 0.5 }}>
                Qty
              </Typography>
              <input
                ref={quickQtyInputRef}
                type="number"
                value={quickQty}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuickQty(val);
                  const qVal = parseFloat(val) || 1;
                  const prod = selectedCatalogProduct || findProductByCode(quickCode);
                  if (prod && prod.pcs) {
                    setQuickPcs(String(Number(prod.pcs) * qVal));
                  }
                }}
                onWheel={(e) => (e.target as HTMLElement).blur()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    quickPcsInputRef.current?.focus();
                    quickPcsInputRef.current?.select();
                  }
                }}
                className="erp-input"
                style={{ width: '60px', textAlign: 'center' }}
              />

              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', ml: 0.5 }}>
                Pcs
              </Typography>
              <input
                ref={quickPcsInputRef}
                type="number"
                min="0"
                value={quickPcs}
                onChange={(e) => setQuickPcs(e.target.value)}
                onWheel={(e) => (e.target as HTMLElement).blur()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    quickUnitInputRef.current?.focus();
                    quickUnitInputRef.current?.select();
                  }
                }}
                className="erp-input"
                style={{ width: '60px', textAlign: 'center', fontWeight: 600, color: '#2563EB' }}
              />

              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', ml: 0.5 }}>
                Unit
              </Typography>
              <input
                ref={quickUnitInputRef}
                type="text"
                value={quickUnit}
                onChange={(e) => setQuickUnit(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    quickRateInputRef.current?.focus();
                    quickRateInputRef.current?.select();
                  }
                }}
                className="erp-input"
                style={{ width: '65px' }}
              />

              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', ml: 0.5 }}>
                Rate
              </Typography>
              <input
                ref={quickRateInputRef}
                type="number"
                value={quickRate}
                onChange={(e) => setQuickRate(e.target.value)}
                onWheel={(e) => (e.target as HTMLElement).blur()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleTriggerAddProduct();
                  }
                }}
                className="erp-input"
                style={{ width: '75px', textAlign: 'right' }}
              />

              <Button
                onClick={() => handleTriggerAddProduct()}
                startIcon={<AddRoundedIcon sx={{ fontSize: 14 }} />}
                size="small"
                sx={{
                  height: '26px',
                  bgcolor: Boolean(
                    (selectedCatalogProduct && isOptionOutOfStock(selectedCatalogProduct)) ||
                    (() => {
                      const matched = findProductByCode(quickCode);
                      return matched && isOptionOutOfStock(matched);
                    })()
                  ) ? '#FEE2E2' : '#EDF4FB',
                  border: Boolean(
                    (selectedCatalogProduct && isOptionOutOfStock(selectedCatalogProduct)) ||
                    (() => {
                      const matched = findProductByCode(quickCode);
                      return matched && isOptionOutOfStock(matched);
                    })()
                  ) ? '1px solid #FCA5A5' : '1px solid #94A3B8',
                  color: Boolean(
                    (selectedCatalogProduct && isOptionOutOfStock(selectedCatalogProduct)) ||
                    (() => {
                      const matched = findProductByCode(quickCode);
                      return matched && isOptionOutOfStock(matched);
                    })()
                  ) ? '#DC2626' : '#1E40AF',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  ml: 'auto',
                  '&:hover': { bgcolor: '#DCE7F5' },
                }}
              >
                {Boolean(
                  (selectedCatalogProduct && isOptionOutOfStock(selectedCatalogProduct)) ||
                  (() => {
                    const matched = findProductByCode(quickCode);
                    return matched && isOptionOutOfStock(matched);
                  })()
                )
                  ? 'Out of Stock (Add Qty)'
                  : 'Add Product'}
              </Button>
            </Box>

            {/* ========================================================= */}
            {/* MAIN SPLIT SECTION: PRODUCT LIST (Left) | AMOUNT INFO (Right) */}
            {/* ========================================================= */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', lg: '1fr 340px' },
                gap: 1.5,
                alignItems: 'start',
              }}
            >
              {/* Left Column: Product List Fieldset */}
              <fieldset className="erp-fieldset" style={{ display: 'flex', flexDirection: 'column' }}>
                <legend className="erp-legend">Product List</legend>

                {/* Table Container */}
                <Box
                  sx={{
                    bgcolor: '#FFFFFF',
                    border: '1px solid #B0C4DE',
                    borderRadius: '2px',
                    overflow: 'hidden',
                  }}
                >
                  <TableContainer sx={{ maxHeight: '420px', minHeight: '340px' }}>
                    <Table size="small" stickyHeader>
                      <TableHead>
                        <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                          <TableCell sx={{ width: '38px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5', py: 0.6 }}>
                            S.No
                          </TableCell>
                          <TableCell sx={{ width: '70px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5', py: 0.6 }}>
                            Code
                          </TableCell>
                          <TableCell sx={{ fontWeight: 700, bgcolor: '#DCE7F5', py: 0.6 }}>
                            Particulars / Product Name
                          </TableCell>
                          <TableCell sx={{ width: '60px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5', py: 0.6 }}>
                            Qty
                          </TableCell>
                          <TableCell sx={{ width: '65px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5', py: 0.6 }}>
                            Pcs
                          </TableCell>
                          <TableCell sx={{ width: '60px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5', py: 0.6 }}>
                            Unit
                          </TableCell>
                          <TableCell sx={{ width: '85px', textAlign: 'right', fontWeight: 700, bgcolor: '#DCE7F5', py: 0.6 }}>
                            Rate (Rs.)
                          </TableCell>
                          <TableCell sx={{ width: '95px', textAlign: 'right', fontWeight: 700, bgcolor: '#DCE7F5', py: 0.6 }}>
                            Amount (Rs.)
                          </TableCell>
                          <TableCell sx={{ width: '35px', textAlign: 'center', bgcolor: '#DCE7F5', p: 0.2 }} />
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {productRows.map((row, idx) => (
                          <TableRow
                            key={row.id}
                            onClick={() => setSelectedRowId(row.id)}
                            sx={{
                              bgcolor: selectedRowId === row.id ? '#EFF6FF' : 'transparent',
                              '&:hover': { bgcolor: selectedRowId === row.id ? '#EFF6FF' : '#F1F7FD' },
                              '& td': { borderBottom: '1px solid #E2E8F0', py: 0.3 },
                            }}
                          >
                            <TableCell sx={{ textAlign: 'center', fontSize: '12px', fontWeight: 600 }}>
                              {idx + 1}
                            </TableCell>

                            {/* Code input */}
                            <TableCell sx={{ textAlign: 'center', p: 0.4 }}>
                              <input
                                type="text"
                                value={row.code || ''}
                                onChange={(e) => handleRowChange(row.id, 'code', e.target.value)}
                                placeholder="Code"
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12px',
                                  textAlign: 'center',
                                  fontWeight: 600,
                                  color: '#1E40AF',
                                }}
                              />
                            </TableCell>

                            {/* Particulars input */}
                            <TableCell sx={{ p: 0.4 }}>
                              <input
                                type="text"
                                value={row.particular}
                                onChange={(e) => handleRowChange(row.id, 'particular', e.target.value)}
                                placeholder="Enter product name..."
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  color: '#0F172A',
                                }}
                              />
                            </TableCell>

                            {/* Qty */}
                            <TableCell sx={{ textAlign: 'center', p: 0.4 }}>
                              <input
                                type="number"
                                value={row.quantity}
                                onChange={(e) => handleRowChange(row.id, 'quantity', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12px',
                                  textAlign: 'center',
                                  fontWeight: 600,
                                  color: '#0F172A',
                                }}
                              />
                            </TableCell>

                            {/* Pcs */}
                            <TableCell sx={{ textAlign: 'center', p: 0.4 }}>
                              <input
                                type="number"
                                min="0"
                                value={row.pcs ?? '0'}
                                onChange={(e) => handleRowChange(row.id, 'pcs', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12px',
                                  textAlign: 'center',
                                  fontWeight: 600,
                                  color: '#2563EB',
                                }}
                              />
                            </TableCell>

                            {/* Unit */}
                            <TableCell sx={{ textAlign: 'center', p: 0.4 }}>
                              <input
                                type="text"
                                value={row.unit}
                                onChange={(e) => handleRowChange(row.id, 'unit', e.target.value)}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12px',
                                  textAlign: 'center',
                                  color: '#334155',
                                }}
                              />
                            </TableCell>

                            {/* Rate */}
                            <TableCell sx={{ textAlign: 'right', p: 0.4 }}>
                              <input
                                type="number"
                                value={row.rate}
                                onChange={(e) => handleRowChange(row.id, 'rate', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12px',
                                  textAlign: 'right',
                                  fontWeight: 600,
                                  color: '#0F172A',
                                }}
                              />
                            </TableCell>

                            {/* Amount */}
                            <TableCell sx={{ textAlign: 'right', fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>
                              {row.amount}
                            </TableCell>

                            {/* Delete single row */}
                            <TableCell sx={{ textAlign: 'center', p: 0.2 }}>
                              <IconButton
                                size="small"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setProductRows((prev) => prev.filter((r) => r.id !== row.id));
                                }}
                                sx={{ color: '#94A3B8', '&:hover': { color: '#DC2626' }, p: 0.2 }}
                              >
                                <DeleteOutlineRoundedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </TableCell>
                          </TableRow>
                        ))}

                        {/* Visual empty rows matching the desktop software look */}
                        {Array.from({ length: emptyRowsCount }).map((_, i) => (
                          <TableRow key={`empty-${i}`} sx={{ height: '26px', '& td': { borderBottom: '1px solid #F1F5F9' } }}>
                            <TableCell sx={{ textAlign: 'center', color: '#CBD5E1', fontSize: '11px' }}>
                              {productRows.length + i + 1}
                            </TableCell>
                            <TableCell />
                            <TableCell />
                            <TableCell />
                            <TableCell />
                            <TableCell />
                            <TableCell />
                            <TableCell />
                            <TableCell />
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Box>

                {/* Bottom Buttons: [ Add Item ] and [ Delete Item ] (Exact buttons from screenshot) */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5, mt: 1.2 }}>
                  <Button
                    onClick={handleAddItem}
                    variant="outlined"
                    sx={{
                      bgcolor: '#E5ECF4',
                      borderColor: '#94A3B8',
                      color: '#0F172A',
                      fontWeight: 700,
                      fontSize: '12px',
                      textTransform: 'none',
                      px: 2.2,
                      py: 0.4,
                      minWidth: '95px',
                      borderRadius: '3px',
                      '&:hover': { bgcolor: '#D9E4F2' },
                    }}
                  >
                    Add Item
                  </Button>

                  <Button
                    onClick={handleDeleteItem}
                    variant="outlined"
                    sx={{
                      bgcolor: '#E5ECF4',
                      borderColor: '#94A3B8',
                      color: '#0F172A',
                      fontWeight: 700,
                      fontSize: '12px',
                      textTransform: 'none',
                      px: 2.2,
                      py: 0.4,
                      minWidth: '95px',
                      borderRadius: '3px',
                      '&:hover': { bgcolor: '#D9E4F2' },
                    }}
                  >
                    Delete Item
                  </Button>
                </Box>
              </fieldset>

              {/* Right Column: Amount Info Fieldset (Exact Layout from Screenshot) */}
              <fieldset className="erp-fieldset">
                <legend className="erp-legend">Amount Info</legend>

                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6, pt: 0.4 }}>
                  {/* Sub Total (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      Sub Total (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={calculations.subTotal}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', fontWeight: 700, backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* Tax Type: CGST/SGST vs IGST Radio buttons */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pt: 0.4, mt: 0.2, borderTop: '1px dashed #CBD5E1' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      Tax Type
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, width: '150px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="taxType"
                          checked={taxType === 'CGST_SGST'}
                          onChange={() => setTaxType('CGST_SGST')}
                          style={{ cursor: 'pointer' }}
                        />
                        CGST/SGST
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="taxType"
                          checked={taxType === 'IGST'}
                          onChange={() => setTaxType('IGST')}
                          style={{ cursor: 'pointer' }}
                        />
                        IGST
                      </label>
                    </Box>
                  </Box>

                  {/* Tax (%) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      Tax (%)
                    </Typography>
                    <input
                      type="number"
                      value={taxPercent}
                      onChange={(e) => setTaxPercent(e.target.value)}
                      onWheel={(e) => (e.target as HTMLElement).blur()}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right' }}
                    />
                  </Box>

                  {/* CGST (%) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      CGST (%)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={calculations.cgstPct}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* CGST (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      CGST (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={calculations.cgstRs}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* SGST (%) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      SGST (%)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={calculations.sgstPct}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* SGST (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      SGST (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={calculations.sgstRs}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* IGST (%) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      IGST (%)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={calculations.igstPct}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* IGST (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '105px' }}>
                      IGST (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={calculations.igstRs}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* Net Amount (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.3 }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A', minWidth: '105px' }}>
                      Net Amount (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={calculations.netAmount}
                      className="erp-input"
                      style={{
                        width: '150px',
                        textAlign: 'right',
                        fontWeight: 900,
                        fontSize: '13px',
                        backgroundColor: '#F1F5F9',
                        color: '#0F172A',
                      }}
                    />
                  </Box>

                  {/* Paid Amount (Rs.) & Balance Due (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.4 }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 700, color: '#047857', minWidth: '105px' }}>
                      Paid Amount (Rs.)
                    </Typography>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      onWheel={(e) => (e.target as HTMLElement).blur()}
                      className="erp-input"
                      style={{
                        width: '150px',
                        textAlign: 'right',
                        fontWeight: 800,
                        fontSize: '13px',
                        color: '#047857',
                        backgroundColor: '#ECFDF5',
                        borderColor: '#6EE7B7',
                      }}
                    />
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#B91C1C', minWidth: '105px' }}>
                      Balance Due (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={Math.max(0, calculations.netAmountNum - (parseFloat(paidAmount) || 0)).toFixed(2)}
                      className="erp-input"
                      style={{
                        width: '150px',
                        textAlign: 'right',
                        fontWeight: 700,
                        color: '#B91C1C',
                        backgroundColor: '#FEF2F2',
                      }}
                    />
                  </Box>

                  {/* In Words */}
                  <Box sx={{ mt: 0.6 }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', mb: 0.3 }}>
                      In Words
                    </Typography>
                    <textarea
                      rows={2}
                      readOnly
                      value={calculations.inWords}
                      className="erp-input"
                      style={{
                        width: '100%',
                        resize: 'none',
                        fontSize: '11.5px',
                        backgroundColor: '#F8FAFC',
                        fontStyle: 'italic',
                        lineHeight: 1.3,
                      }}
                    />
                  </Box>

                  {/* Bottom: Bill Checkbox and Action Buttons */}
                  <Box
                    sx={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 0.8,
                      mt: 1.5,
                      pt: 1.2,
                      borderTop: '1px solid #E2E8F0',
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      {/* Bill [ ] Checkbox */}
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                        <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A' }}>
                          Bill
                        </Typography>
                        <input
                          type="checkbox"
                          checked={billFlag}
                          onChange={(e) => setBillFlag(e.target.checked)}
                          style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                        />
                      </Box>
                    </Box>

                    {/* Action Buttons Row 1: Save Bill and Print */}
                    <Box sx={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 0.8 }}>
                      <Button
                        onClick={handleSaveBill}
                        disabled={savingBill}
                        variant="contained"
                        sx={{
                          bgcolor: editingBillId ? '#0284C7' : '#741748',
                          color: '#FFFFFF',
                          fontWeight: 700,
                          fontSize: '12px',
                          textTransform: 'none',
                          py: 0.7,
                          borderRadius: '3px',
                          whiteSpace: 'nowrap',
                          boxShadow: 'none',
                          '&:hover': { bgcolor: editingBillId ? '#0369A1' : '#580e34' },
                        }}
                      >
                        {savingBill ? (
                          <CircularProgress size={16} color="inherit" />
                        ) : editingBillId ? (
                          'Update Bill'
                        ) : (
                          'Save Bill'
                        )}
                      </Button>

                      <Button
                        onClick={handlePrintCurrent}
                        variant="outlined"
                        size="small"
                        startIcon={<PrintOutlinedIcon sx={{ fontSize: 14 }} />}
                        sx={{
                          bgcolor: '#E5ECF4',
                          borderColor: '#94A3B8',
                          color: '#0F172A',
                          fontWeight: 700,
                          fontSize: '12px',
                          textTransform: 'none',
                          py: 0.7,
                          borderRadius: '3px',
                          whiteSpace: 'nowrap',
                          '&:hover': { bgcolor: '#D9E4F2' },
                        }}
                      >
                        Print
                      </Button>
                    </Box>

                    {/* Action Buttons Row 2: Duplicate to Customers */}
                    <Button
                      onClick={handleOpenDuplicateModal}
                      variant="contained"
                      fullWidth
                      startIcon={<ContentCopyRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{
                        bgcolor: '#1E40AF',
                        color: '#FFFFFF',
                        fontWeight: 700,
                        fontSize: '12px',
                        textTransform: 'none',
                        py: 0.65,
                        borderRadius: '3px',
                        whiteSpace: 'nowrap',
                        boxShadow: 'none',
                        '&:hover': { bgcolor: '#1D4ED8' },
                      }}
                    >
                      Duplicate to Customers
                    </Button>
                  </Box>
                </Box>
              </fieldset>
            </Box>
          </Box>
        ) : (
          /* ========================================================= */
          /* GST INVOICES HISTORY VIEW */
          /* ========================================================= */
          <Box sx={{ p: { xs: 1.5, sm: 2 }, bgcolor: '#F0F5FA' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, flexWrap: 'wrap', gap: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ fontSize: '15px', fontWeight: 800, color: '#1E3A8A' }}>
                  Sales Invoice History
                </Typography>
                <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#64748B' }}>
                  ({historyList.length} Invoices Found)
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <TextField
                  size="small"
                  placeholder="Search by Bill No, Customer or Destination..."
                  value={historySearchTerm}
                  onChange={(e) => setHistorySearchTerm(e.target.value)}
                  slotProps={{
                    input: {
                      startAdornment: <SearchRoundedIcon sx={{ fontSize: 18, color: '#64748B', mr: 1 }} />,
                    },
                  }}
                  sx={{
                    width: '320px',
                    bgcolor: '#FFFFFF',
                    '& .MuiOutlinedInput-root': { height: '32px', fontSize: '12.5px' },
                  }}
                />
                <IconButton size="small" onClick={() => fetchGstHistory()} sx={{ bgcolor: '#EDF4FB', border: '1px solid #94A3B8' }}>
                  <RefreshRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              </Box>
            </Box>

            <Box sx={{ bgcolor: '#FFFFFF', border: '1px solid #B0C4DE', borderRadius: '4px', overflow: 'hidden' }}>
              <TableContainer sx={{ maxHeight: '520px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '40px', textAlign: 'center' }}>#</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '90px' }}>Bill No</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '100px' }}>Date</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Customer Name</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Despatched To</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'center', width: '90px' }}>Tax Type</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'right', width: '110px' }}>Sub Total</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'right', width: '120px' }}>Net Amount</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'center', width: '130px' }}>Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {loadingHistory ? (
                      <TableRow>
                        <TableCell colSpan={9} sx={{ textAlign: 'center', py: 4 }}>
                          <CircularProgress size={24} />
                        </TableCell>
                      </TableRow>
                    ) : historyList.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} sx={{ textAlign: 'center', py: 4, color: '#64748B' }}>
                          No GST invoices saved yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      historyList
                        .filter((b) => {
                          if (!historySearchTerm.trim()) return true;
                          const t = historySearchTerm.toLowerCase();
                          return (
                            (b.billNo && String(b.billNo).toLowerCase().includes(t)) ||
                            (b.customerName && String(b.customerName).toLowerCase().includes(t)) ||
                            (b.despatchTo && String(b.despatchTo).toLowerCase().includes(t)) ||
                            (b.date && String(b.date).toLowerCase().includes(t))
                          );
                        })
                        .map((b, idx) => (
                          <TableRow key={b._id || b.billNo || idx} hover sx={{ '& td': { py: 0.6 } }}>
                            <TableCell sx={{ textAlign: 'center', fontSize: '12px' }}>{idx + 1}</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#1E40AF', fontSize: '12.5px' }}>
                              #{b.billNo}
                            </TableCell>
                            <TableCell sx={{ fontSize: '12px' }}>{b.date}</TableCell>
                            <TableCell sx={{ fontWeight: 600, fontSize: '12.5px' }}>{b.customerName}</TableCell>
                            <TableCell sx={{ fontSize: '12px', color: '#475569' }}>{b.despatchTo || b.dispatchTo || '-'}</TableCell>
                            <TableCell sx={{ textAlign: 'center', fontSize: '11.5px' }}>
                              {b.taxType || 'IGST'}
                            </TableCell>
                            <TableCell sx={{ textAlign: 'right', fontSize: '12.5px' }}>
                              ₹{parseFloat(String(b.subTotal || b.amount || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '13px', color: '#741748' }}>
                              ₹{parseFloat(String(b.netAmount || b.total || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell sx={{ textAlign: 'center' }}>
                              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                                <IconButton
                                  size="small"
                                  title="Edit Bill"
                                  onClick={() => handleEditBill(b)}
                                  sx={{ color: '#0284C7', p: 0.4, '&:hover': { bgcolor: '#E0F2FE' } }}
                                >
                                  <EditRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>

                                <IconButton
                                  size="small"
                                  title="Print Bill"
                                  onClick={() => {
                                    setSelectedBillForPrint({
                                      ...b,
                                      companyName: storeSettings.companyName || b.companyName || 'THULASI CRACKERS',
                                      companyAddress: storeSettings.address || b.companyAddress,
                                      companyCity: storeSettings.city || b.companyCity,
                                      companyPincode: storeSettings.pincode || b.companyPincode,
                                      companyState: storeSettings.state || b.companyState,
                                      companyPhone: b.companyPhone || storeSettings.phone,
                                      companyWhatsapp: b.companyWhatsapp || storeSettings.whatsapp,
                                      gstin: b.gstin || storeSettings.gstin || '',
                                      licNo: b.licNo || storeSettings.licNo || '',
                                      products: b.products || [],
                                      subtotal: b.subTotal || b.subtotal || b.amount || 0,
                                      taxType: b.taxType || (parseFloat(String(b.igstTotal || 0)) > 0 ? 'IGST' : 'CGST_SGST'),
                                      taxPercent: b.taxPercent,
                                      cgstPercent: b.cgstPercent,
                                      cgstTotal: b.cgstTotal,
                                      sgstPercent: b.sgstPercent,
                                      sgstTotal: b.sgstTotal,
                                      igstPercent: b.igstPercent,
                                      igstTotal: b.igstTotal,
                                      roundOff: b.roundOff,
                                      paidAmount: b.paidAmount,
                                      applyGst:
                                        b.applyGst !== undefined
                                          ? Boolean(b.applyGst)
                                          : parseFloat(String(b.igstTotal || 0)) > 0 ||
                                            parseFloat(String(b.cgstTotal || 0)) > 0 ||
                                            (b.taxPercent !== undefined ? parseFloat(String(b.taxPercent)) > 0 : true),
                                      netAmount: b.netAmount || b.total || 0,
                                      total: b.netAmount || b.total || 0,
                                    });
                                    setPrintModalOpen(true);
                                  }}
                                  sx={{ color: '#1E40AF', p: 0.4 }}
                                >
                                  <PrintOutlinedIcon sx={{ fontSize: 16 }} />
                                </IconButton>

                                <IconButton
                                  size="small"
                                  title="Delete Bill"
                                  onClick={async () => {
                                    if (window.confirm(`Delete GST Bill #${b.billNo}?`)) {
                                      try {
                                        if (b._id) await ParticularsApi.delete(b._id);
                                        const localRaw = localStorage.getItem(GST_LOCAL_HISTORY_KEY);
                                        if (localRaw) {
                                          const parsed = JSON.parse(localRaw);
                                          const updated = parsed.filter((item: any) => item.billNo !== b.billNo);
                                          localStorage.setItem(GST_LOCAL_HISTORY_KEY, JSON.stringify(updated));
                                        }
                                        fetchGstHistory();
                                      } catch (delErr) {
                                        console.error('Delete failed', delErr);
                                      }
                                    }
                                  }}
                                  sx={{ color: '#DC2626', p: 0.4 }}
                                >
                                  <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Box>
                            </TableCell>
                          </TableRow>
                        ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          </Box>
        )}
      </Box>

      {/* ========================================================= */}
      {/* QUICK PRODUCT CATALOG MODAL (...) */}
      {/* ========================================================= */}
      <Dialog
        open={productCatalogModalOpen}
        onClose={() => setProductCatalogModalOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '4px',
              border: '1px solid #B0C4DE',
            },
          },
        }}
      >
        <DialogTitle sx={{ bgcolor: '#EDF4FB', borderBottom: '1px solid #B0C4DE', py: 1.2, fontSize: '13.5px', fontWeight: 700 }}>
          Select Product from Catalog
        </DialogTitle>
        <DialogContent sx={{ p: 1.5 }}>
          <TextField
            fullWidth
            size="small"
            placeholder="Search product by name or category..."
            value={catalogSearchTerm}
            onChange={(e) => setCatalogSearchTerm(e.target.value)}
            slotProps={{
              input: {
                startAdornment: <SearchRoundedIcon sx={{ fontSize: 18, color: '#64748B', mr: 1 }} />,
              },
            }}
            sx={{ mb: 1.5 }}
          />

          <TableContainer sx={{ maxHeight: '350px' }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '80px', textAlign: 'center' }}>S.No</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Product Name</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Category</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Unit</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '65px', textAlign: 'center' }}>Pcs</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'right' }}>Rate</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'center' }}>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredCatalog.map((prod) => (
                  <TableRow key={prod.id} hover>
                    <TableCell sx={{ fontSize: '12px', fontWeight: 700, color: '#1E40AF', textAlign: 'center' }}>
                      #{prod.code || prod.slNo || '-'}
                    </TableCell>
                    <TableCell sx={{ fontSize: '12.5px', fontWeight: 600 }}>{prod.name}</TableCell>
                    <TableCell sx={{ fontSize: '12px', color: '#475569' }}>{prod.category || 'Crackers'}</TableCell>
                    <TableCell sx={{ fontSize: '12px' }}>{prod.unit || 'Case'}</TableCell>
                    <TableCell sx={{ fontSize: '12px', textAlign: 'center', fontWeight: 600, color: '#2563EB' }}>
                      {prod.pcs || 0}
                    </TableCell>
                    <TableCell sx={{ fontSize: '12.5px', fontWeight: 700, textAlign: 'right' }}>
                      ₹ {prod.rate || 0}
                    </TableCell>
                    <TableCell sx={{ textAlign: 'center' }}>
                      {isOptionOutOfStock(prod) ? (
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
                          <Chip
                            size="small"
                            label="Out of Stock"
                            sx={{
                              fontSize: '10.5px',
                              fontWeight: 800,
                              bgcolor: '#FEE2E2',
                              color: '#DC2626',
                              border: '1px solid #FCA5A5',
                              height: '22px',
                            }}
                          />
                          <Button
                            size="small"
                            variant="contained"
                            onClick={() => {
                              const rem = getRemainingStockForProd(prod);
                              const maxAllowed = getMaxAllowedStockForProd(prod);
                              showGstStockWarning([
                                {
                                  productId: prod.id,
                                  slNo: prod.slNo || prod.code,
                                  name: prod.name,
                                  requestedQty: quickQty || '1',
                                  availableStock: maxAllowed > 0 ? rem : 0,
                                  unit: prod.unit || quickUnit || 'Case',
                                  issue: maxAllowed <= 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
                                },
                              ]);
                            }}
                            sx={{ fontSize: '10.5px', py: 0.2, px: 0.9, bgcolor: '#16A34A', textTransform: 'none', fontWeight: 700, '&:hover': { bgcolor: '#15803D' } }}
                          >
                            + Add Qty
                          </Button>
                        </Box>
                      ) : (
                        <Button
                          size="small"
                          variant="contained"
                          onClick={() => {
                            setSelectedCatalogProduct(prod);
                            setQuickCode(prod.code || (prod.slNo !== undefined ? String(prod.slNo) : ''));
                            setQuickUnit(prod.unit || 'Case');
                            setQuickRate(String(prod.rate || 0));
                            setQuickHsn(prod.hsn || '3604');
                            const qVal = parseFloat(quickQty) || 1;
                            setQuickPcs(prod.pcs ? String(Number(prod.pcs) * qVal) : '0');
                            setProductCatalogModalOpen(false);
                            setTimeout(() => {
                              quickQtyInputRef.current?.focus();
                              quickQtyInputRef.current?.select();
                            }, 50);
                          }}
                          sx={{ fontSize: '11px', py: 0.2, px: 1, bgcolor: '#1E40AF' }}
                        >
                          Select
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions sx={{ p: 1, borderTop: '1px solid #E2E8F0' }}>
          <Button onClick={() => setProductCatalogModalOpen(false)} sx={{ fontSize: '12px' }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* ========================================================= */}
      {/* PREVIOUS YEAR BILLING FOUND WARNING DIALOG */}
      {/* ========================================================= */}
      <Dialog
        open={historyAlertOpen}
        onClose={() => setHistoryAlertOpen(false)}
        maxWidth="xs"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '8px',
              p: 1,
              border: '2px solid #F59E0B',
              boxShadow: '0 8px 30px rgba(0,0,0,0.18)',
            },
          },
        }}
      >
        <DialogTitle sx={{ pb: 1, display: 'flex', alignItems: 'center', gap: 1, color: '#B45309', fontWeight: 800, fontSize: '15px' }}>
          ⚠️ Previous Year Bill Found
        </DialogTitle>
        <DialogContent sx={{ py: 1 }}>
          <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', mb: 1 }}>
            This customer has previous billing history:
          </Typography>
          <Box sx={{ bgcolor: '#FEF3C7', border: '1px solid #FCD34D', p: 1.5, borderRadius: '6px', mb: 2 }}>
            {customerHistoryInfo?.previousYears.map((py) => (
              <Box key={py.year} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.3 }}>
                <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#92400E' }}>
                  {py.year}
                </Typography>
                <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#78350F' }}>
                  → {py.billCount} {py.billCount === 1 ? 'Bill' : 'Bills'}
                </Typography>
              </Box>
            ))}
          </Box>
          <Typography sx={{ fontSize: '13px', color: '#1E293B', mb: 0.5 }}>
            You are currently creating a new bill for <strong>{customerHistoryInfo?.currentYear || selectedYear}</strong>.
          </Typography>
          <Typography sx={{ fontSize: '12.5px', color: '#64748B', fontWeight: 500 }}>
            Do you want to continue with the {customerHistoryInfo?.currentYear || selectedYear} bill?
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 2, pb: 2, pt: 1, gap: 1 }}>
          <Button
            onClick={() => {
              setHistoryAlertOpen(false);
              handleResetForm();
            }}
            variant="outlined"
            sx={{
              color: '#64748B',
              borderColor: '#CBD5E1',
              textTransform: 'none',
              fontWeight: 600,
              fontSize: '12.5px',
              '&:hover': { bgcolor: '#F1F5F9' },
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={() => setHistoryAlertOpen(false)}
            variant="contained"
            sx={{
              bgcolor: '#1E40AF',
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '12.5px',
              '&:hover': { bgcolor: '#1E3A8A' },
            }}
          >
            Continue - Create {customerHistoryInfo?.currentYear || selectedYear} Bill
          </Button>
        </DialogActions>
      </Dialog>

      {/* ========================================================= */}
      {/* GST BILL PRINT PREVIEW MODAL */}
      {/* ========================================================= */}
      {selectedBillForPrint && (
        <GstBillPrintModal
          open={printModalOpen}
          onClose={() => {
            setPrintModalOpen(false);
            setSelectedBillForPrint(null);
          }}
          bill={selectedBillForPrint}
        />
      )}
      {/* Duplicate Bill to Multiple Customers Modal */}
      {duplicateModalOpen && (
        <DuplicateBillModal
          open={duplicateModalOpen}
          onClose={() => setDuplicateModalOpen(false)}
          templateBill={currentGstTemplateBill}
          mode="GST"
          selectedYear={selectedYear}
          onSuccess={(createdBills) => {
            setSnackbarMessage(`Successfully duplicated GST bill to ${createdBills.length} customers!`);
            setSnackbarOpen(true);
            fetchGstHistory();
          }}
        />
      )}

      <StockWarningAddQtyDialog
        open={qtyWarningDialog.open}
        onClose={() => setQtyWarningDialog((prev) => ({ ...prev, open: false }))}
        title={qtyWarningDialog.title}
        subtitle="Sales Invoice Restriction • Add stock qty directly or adjust quantity"
        message={qtyWarningDialog.message}
        items={qtyWarningDialog.items}
        isWholesale={false}
        onAddStock={handleQuickAddStockFromDialog}
      />

      <ModulePrintSettingsDialog
        open={moduleSettingsOpen}
        onClose={() => setModuleSettingsOpen(false)}
        moduleKey="salesInvoice"
        onSaved={() => {
          setSnackbarMessage('Sales Invoice print settings saved!');
          setSnackbarOpen(true);
        }}
      />

      <Snackbar
        open={snackbarOpen}
        autoHideDuration={3000}
        onClose={() => setSnackbarOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snackbarMessage.includes('Failed') || snackbarMessage.includes('Please') ? 'error' : 'success'}
          onClose={() => setSnackbarOpen(false)}
          sx={{ fontWeight: 600, fontSize: '13px' }}
        >
          {snackbarMessage}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default GstBillPage;
