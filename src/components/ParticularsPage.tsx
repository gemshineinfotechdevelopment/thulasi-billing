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
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import HubRoundedIcon from '@mui/icons-material/HubRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import {
  CustomersApi,
  CompaniesApi,
  ProductsApi,
  ParticularsApi,
  WholesaleCustomersApi,
  type PriceMapRecord,
  type WholesaleCustomerRecord,
} from '../services/api';
import { WholesaleCustomerFormModal } from './wholesale/WholesaleCustomerFormModal';
import {
  BILLING_ACTIVE_ROW_SX,
  BILLING_INACTIVE_ROW_SX,
  handleBillingTableArrowNavigation,
} from '../utils/tableRowNavigation';
import { getBalanceMeta } from './wholesale/wholesaleFormatters';
import { getModulePrintSettings } from '../utils/modulePrintSettings';
import { ModulePrintSettingsDialog } from './ModulePrintSettingsDialog';
import {
  fetchPriceMaps,
  getLocalPriceMaps,
  PRICEMAP_CHANGE_EVENT,
  quickAddProductStock,
} from '../utils/priceMapStorage';
import { StockWarningAddQtyDialog, type StockWarningItem } from './StockWarningAddQtyDialog';
import { getNormalizedRetailProducts, getNormalizedWholesaleProducts } from '../utils/productUtils';
import { sanitizeMobileInput, validateMobileNumber } from '../utils/inputValidation';
import { getStoredSettings } from './SettingsPage';
import { BillPrintModal } from './BillPrintModal';
import { type BillPrintData, DEFAULT_CRACKER_CODES } from './BillPrintTemplate';
import { toIsoDate, fromIsoDate } from './GstBillPage';
import {
  getActiveBillingYear,
  validateDateMatchesYear,
  YEAR_CHANGE_EVENT,
} from '../utils/yearContext';
import { getSelectedBillYear } from '../utils/billYearUtils';
import { triggerYearRestrictionDialog } from './YearRestrictionDialog';
import {
  getParticularSessions,
  saveParticularSessions,
  type ParticularDraftSession,
  type ParticularMode,
} from '../utils/billingSessionManager';

interface ProductRowItem {
  id: string;
  code?: string;
  particular: string;
  quantity: string;
  pcs?: string;
  rate: string;
  pktUnit: string;
  amount: string;
}

interface CustomerOptionItem {
  id: string;
  idCode?: string;
  name: string;
  agent?: string;
  mobile?: string;
  address?: string;
  gst?: string;
}

type QtyWarningItem = StockWarningItem;

interface ProductCatalogOption {
  id: string;
  sku?: string;
  slNo?: number | string;
  name: string;
  category?: string;
  rate?: number;
  mrp?: number;
  wholesaleRate?: number;
  retailRate?: number;
  productType?: string;
  unit?: string;
  qty?: number;
  pcs?: number;
  isOutOfStock?: boolean;
}

const findProductByCode = (code: string | undefined | null, options: ProductCatalogOption[]): ProductCatalogOption | null => {
  if (!code || !String(code).trim()) return null;
  const raw = String(code).trim();
  const lower = raw.toLowerCase();
  const digits = raw.replace(/\D/g, '');

  // 1. Exact match by slNo or sku
  let found = options.find((p) => {
    const slStr = p.slNo !== undefined && p.slNo !== null ? String(p.slNo).trim().toLowerCase() : '';
    const skuStr = p.sku ? String(p.sku).trim().toLowerCase() : '';
    return slStr === lower || skuStr === lower;
  });
  if (found) return found;

  // 2. Pure digit match (e.g. user typed "1" matching S.No 1 or SKU digits)
  if (digits) {
    found = options.find((p) => {
      const slStr = p.slNo !== undefined && p.slNo !== null ? String(p.slNo).trim() : '';
      const skuDigits = p.sku ? String(p.sku).replace(/\D/g, '') : '';
      return slStr === digits || (skuDigits && skuDigits === digits);
    });
    if (found) return found;
  }

  // 3. SKU starts with lower or name exact match
  found = options.find((p) => {
    const skuStr = p.sku ? String(p.sku).trim().toLowerCase() : '';
    const nameStr = p.name ? String(p.name).trim().toLowerCase() : '';
    return skuStr.startsWith(lower) || nameStr === lower;
  });
  if (found) return found;

  return null;
};

const resolveProductCode = (
  item: { code?: string; particular?: string },
  options: ProductCatalogOption[],
  rawList: any[] = []
): string => {
  if (item.code !== undefined && item.code !== null && String(item.code).trim() !== '') {
    return String(item.code).trim();
  }
  const cleanName = (item.particular || '').toLowerCase().trim();
  if (!cleanName) return '';

  // 1. Match from options
  const match =
    options.find((p) => p.name.trim().toLowerCase() === cleanName) ||
    options.find((p) => p.name.trim().toLowerCase().replace(/\(.*?\)/g, '').trim() === cleanName.replace(/\(.*?\)/g, '').trim());
  if (match) {
    const c = match.slNo !== undefined && match.slNo !== null && String(match.slNo) !== ''
      ? String(match.slNo)
      : String(match.sku || (match as any).code || '');
    if (c) return c;
  }

  // 2. Match from rawList
  if (rawList && rawList.length > 0) {
    const rawMatch =
      rawList.find((p) => (p.name || '').trim().toLowerCase() === cleanName) ||
      rawList.find((p) => (p.name || '').trim().toLowerCase().replace(/\(.*?\)/g, '').trim() === cleanName.replace(/\(.*?\)/g, '').trim());
    if (rawMatch) {
      const c = rawMatch.slNo !== undefined && rawMatch.slNo !== null && String(rawMatch.slNo) !== ''
        ? String(rawMatch.slNo)
        : String(rawMatch.sku || rawMatch.code || '');
      if (c) return c;
    }
  }

  // 3. Match from DEFAULT_CRACKER_CODES
  if (DEFAULT_CRACKER_CODES[cleanName]) return DEFAULT_CRACKER_CODES[cleanName];
  const noParens = cleanName.replace(/\(.*?\)/g, '').trim();
  if (DEFAULT_CRACKER_CODES[noParens]) return DEFAULT_CRACKER_CODES[noParens];

  return '';
};

const getRateForType = (prod: ProductCatalogOption | undefined | null, rType: string, isPriceMapActive?: boolean): number => {
  if (!prod) return 0;
  if (isPriceMapActive) {
    return Number(prod.rate) || 0;
  }
  const mrp = Number(prod.mrp) || 0;
  const netRate = Number(prod.rate) || 0;
  const wholesaleRate = Number(prod.wholesaleRate) || (prod.productType === 'Wholesale' ? netRate : netRate);
  const retailRate = Number(prod.retailRate) || (prod.productType === 'Retail' ? (netRate || mrp) : (mrp || netRate));

  switch (rType) {
    case 'Befor Rate':
    case 'Before Rate':
      return mrp > 0 ? mrp : netRate;
    case 'Net Rate':
      return netRate > 0 ? netRate : mrp;
    case 'Wholesale Rate':
      return wholesaleRate > 0 ? wholesaleRate : netRate;
    case 'Retail Rate':
      return retailRate > 0 ? retailRate : (mrp > 0 ? mrp : netRate);
    default:
      return netRate > 0 ? netRate : mrp;
  }
};

interface ParticularsPageProps {
  mode?: ParticularMode;
  initialCustomerName?: string;
  editBillData?: any | null;
  onEditSuccess?: () => void;
  onConvertToEstimate?: (billData?: any) => void;
}

const getInitialDateStr = () => {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
};

export const ParticularsPage: FC<ParticularsPageProps> = ({
  mode = 'ESTIMATE',
  initialCustomerName,
  editBillData,
  onEditSuccess,
  onConvertToEstimate,
}) => {
  const [storeSettings] = useState(() => getStoredSettings());
  const isWholesale = mode === 'WHOLESALE';
  const isQuotation = mode === 'QUOTATION';
  const unitDefault = isWholesale ? '1 Case' : '1 Box';
  const sessionLabelPrefix = isQuotation ? 'Quotation' : isWholesale ? 'Wholesale' : 'Bill';

  // Per-Module Print Settings Modal State (Estimate & Wholesale)
  const [moduleSettingsOpen, setModuleSettingsOpen] = useState(false);

  // History View State (Estimate & Wholesale)
  const [activeSubTab, setActiveSubTab] = useState<'create' | 'history'>('create');
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [historySearchTerm, setHistorySearchTerm] = useState<string>('');

  const handleOpenModuleSettings = () => {
    setModuleSettingsOpen(true);
  };

  // Year state synced with global Navbar/Settings
  const [selectedYear, setSelectedYear] = useState<number>(getActiveBillingYear);

  // Previous year billing history modal
  const [historyAlertOpen, setHistoryAlertOpen] = useState(false);
  const [customerHistoryInfo, setCustomerHistoryInfo] = useState<{
    customerName: string;
    currentYear: number;
    previousYears: { year: number; billCount: number }[];
  } | null>(null);

  const [hasClearedEditProp, setHasClearedEditProp] = useState<boolean>(false);
  const effectiveEditBillData = hasClearedEditProp ? null : editBillData;
  const isEditMode = Boolean(effectiveEditBillData && (effectiveEditBillData._id || effectiveEditBillData.id));

  // 0. Session Draft Management State
  const initialSessionData = useMemo(() => {
    if (editBillData) return { sessions: [], activeId: '' };
    return getParticularSessions(mode);
  }, [mode, Boolean(editBillData)]);

  const initialDraft = useMemo(() => {
    if (editBillData) return null;
    return initialSessionData.sessions.find((s) => s.id === initialSessionData.activeId) || initialSessionData.sessions[0] || null;
  }, [initialSessionData, Boolean(editBillData)]);

  const [sessions, setSessions] = useState<ParticularDraftSession[]>(() => initialSessionData.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => initialSessionData.activeId);
  const [activeEditingBillId, setActiveEditingBillId] = useState<string | null>(() => {
    if (editBillData && (editBillData._id || editBillData.id)) {
      return editBillData._id || editBillData.id;
    }
    return initialDraft?.editingBillId || null;
  });
  const [searchingBillNo, setSearchingBillNo] = useState<boolean>(false);

  // Dropdown options
  const [customerOptions, setCustomerOptions] = useState<CustomerOptionItem[]>([]);
  const [, setCompanyOptions] = useState<{ id: string; name: string }[]>([]);
  const [productOptions, setProductOptions] = useState<ProductCatalogOption[]>([]);
  const [rawProducts, setRawProducts] = useState<any[]>([]);
  const [priceMaps, setPriceMaps] = useState<PriceMapRecord[]>([]);
  const [priceMapOptions, setPriceMapOptions] = useState<string[]>([]);
  const [selectedPriceMap, setSelectedPriceMap] = useState<string>(() => {
    return initialDraft?.priceMap || localStorage.getItem('thulasi_selected_pricemap_name') || '';
  });

  // Dynamic Price Map Sync Refs to prevent stale closures across rapid product additions
  const selectedPriceMapRef = useRef<string>(selectedPriceMap);
  const productOptionsRef = useRef<ProductCatalogOption[]>(productOptions);
  const rawProductsRef = useRef<any[]>(rawProducts);
  const priceMapsRef = useRef<PriceMapRecord[]>(priceMaps);

  useEffect(() => {
    selectedPriceMapRef.current = selectedPriceMap;
  }, [selectedPriceMap]);

  useEffect(() => {
    productOptionsRef.current = productOptions;
  }, [productOptions]);

  useEffect(() => {
    rawProductsRef.current = rawProducts;
  }, [rawProducts]);

  useEffect(() => {
    priceMapsRef.current = priceMaps;
  }, [priceMaps]);

  // 1. Customer Info Left Box State
  const [customerNo, setCustomerNo] = useState<string>(() => initialDraft?.customerNo || '');
  const [billDate, setBillDate] = useState<string>(() => (isEditMode && editBillData?.date) ? editBillData.date : getInitialDateStr());
  const billDatePickerRef = useRef<HTMLInputElement>(null);
  const [billNo, setBillNo] = useState<string>(() => initialDraft?.billNo || '');
  const activeSessionAssignedBillNoRef = useRef<string>(initialDraft?.assignedBillNo || initialDraft?.billNo || '');
  const [rateType, setRateType] = useState<string>(() => initialDraft?.rateType || 'Befor Rate');
  const [customerGst, setCustomerGst] = useState<string>(() => initialDraft?.customerGst || '');

  const handleBillDateChange = (newDateStr: string) => {
    setBillDate(newDateStr);
    const dateYear = newDateStr.match(/\d{4}$/)?.[0];
    if (dateYear && Number(dateYear) !== selectedYear) {
      setSelectedYear(Number(dateYear));
    }
  };

  // 2. Customer Middle Selection & Right New Customer Form
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOptionItem | null>(null);
  const [wholesaleCustomers, setWholesaleCustomers] = useState<WholesaleCustomerRecord[]>([]);
  const [selectedWholesaleCustomer, setSelectedWholesaleCustomer] = useState<WholesaleCustomerRecord | null>(null);
  const [wholesaleCustomerId, setWholesaleCustomerId] = useState<string>(() => initialDraft?.wholesaleCustomerId || '');
  const wholesaleCustomerIdRef = useRef<string>(wholesaleCustomerId);
  wholesaleCustomerIdRef.current = wholesaleCustomerId;
  const appliedInitialCustomerRef = useRef<string>('');
  const hydratedEditIdRef = useRef<string>('');
  const [customerCompanyName, setCustomerCompanyName] = useState<string>(() => initialDraft?.customerCompanyName || '');
  const [customerState, setCustomerState] = useState<string>(() => initialDraft?.customerState || '');
  const [customerCity, setCustomerCity] = useState<string>(() => initialDraft?.customerCity || '');
  const [wholesaleCustomerModalOpen, setWholesaleCustomerModalOpen] = useState<boolean>(false);
  const [customerName, setCustomerName] = useState<string>(() => initialCustomerName || initialDraft?.customerName || '');
  const [agent, setAgent] = useState<string>(() => initialDraft?.agent || '');
  const [customerMobile, setCustomerMobile] = useState<string>(() => initialDraft?.customerMobile || '');
  const [customerAddress, setCustomerAddress] = useState<string>(() => initialDraft?.customerAddress || '');
  const [companyName, setCompanyName] = useState<string>(() => initialDraft?.companyName || storeSettings.companyName || 'THULASI CRACKERS');

  // 3. Product Selection Bar State
  const [quickCode, setQuickCode] = useState<string>('');
  const [selectedCatalogProduct, setSelectedCatalogProduct] = useState<ProductCatalogOption | null>(null);
  const [quickUnit, setQuickUnit] = useState<string>(unitDefault);
  const [quickQty, setQuickQty] = useState<string>('1');
  const [quickPcsInCase, setQuickPcsInCase] = useState<string>('');
  const [quickPcsValue, setQuickPcsValue] = useState<string>('');
  const [productCatalogModalOpen, setProductCatalogModalOpen] = useState<boolean>(false);
  const [catalogSearchTerm, setCatalogSearchTerm] = useState<string>('');

  const codeInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRef = useRef<HTMLInputElement>(null);
  const pcsInCaseInputRef = useRef<HTMLInputElement>(null);
  const pcsValueInputRef = useRef<HTMLInputElement>(null);

  // 4. Products Table Rows (Starts clean with empty rows or restored rows)
  const [productRows, setProductRows] = useState<ProductRowItem[]>(() => {
    if (initialDraft?.productRows && initialDraft.productRows.length > 0) {
      return initialDraft.productRows;
    }
    return [];
  });
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const rowInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // 5. Payment Info Right Box State
  const [discountPercent, setDiscountPercent] = useState<string>(() => initialDraft?.discountPercent || '0');
  const [discountRs, setDiscountRs] = useState<string>(() => initialDraft?.discountRs || '0');
  const [packingRs, setPackingRs] = useState<string>(() => initialDraft?.packingRs || '');
  const [packingPercent, setPackingPercent] = useState<string>(() => initialDraft?.packingPercent || '');
  const [taxType, setTaxType] = useState<'CGST_SGST' | 'IGST'>(() => (initialDraft?.taxType as any) || 'IGST');
  const [taxPercent, setTaxPercent] = useState<string>(() => initialDraft?.taxPercent ?? '18');
  const [applyGst, setApplyGst] = useState<boolean>(() => {
    const hasProductsOrEdit = Boolean(
      initialDraft && ((initialDraft.productRows?.length || 0) > 0 || initialDraft.isEdit)
    );
    if (hasProductsOrEdit && initialDraft?.applyGst !== undefined) {
      return Boolean(initialDraft.applyGst);
    }
    return false;
  });
  const [applyCharges, setApplyCharges] = useState<boolean>(() => {
    const hasProductsOrEdit = Boolean(
      initialDraft && ((initialDraft.productRows?.length || 0) > 0 || initialDraft.isEdit)
    );
    if (hasProductsOrEdit) {
      if (initialDraft?.applyCharges !== undefined) return Boolean(initialDraft.applyCharges);
      return Boolean(
        initialDraft &&
          ((parseFloat(initialDraft.discountPercent || '0') || 0) > 0 ||
            (parseFloat(initialDraft.discountRs || '0') || 0) > 0 ||
            (parseFloat(initialDraft.packingRs || '0') || 0) > 0 ||
            (parseFloat(initialDraft.packingPercent || '0') || 0) > 0)
      );
    }
    return true;
  });
  const [paidAmount, setPaidAmount] = useState<string>(() => initialDraft?.paidAmount || '');
  const [remarks, setRemarks] = useState<string>(() => initialDraft?.remarks || '');
  const [paymentMode, setPaymentMode] = useState<string>(() => initialDraft?.paymentMode || 'Cash');

  // Session Helper: Apply session data to form inputs
  const applySessionToForm = (sess: ParticularDraftSession) => {
    setCustomerNo(sess.customerNo || '');
    setBillDate(sess.billDate || getInitialDateStr());
    const sessBillNo = sess.billNo || sess.assignedBillNo || '';
    setBillNo(sessBillNo);
    activeSessionAssignedBillNoRef.current = sess.assignedBillNo || sessBillNo;
    setRateType(sess.rateType || 'Befor Rate');
    setCustomerGst(sess.customerGst || '');
    setCustomerName(sess.customerName || '');
    setWholesaleCustomerId(sess.wholesaleCustomerId || '');
    setCustomerCompanyName(sess.customerCompanyName || '');
    setCustomerState(sess.customerState || '');
    setCustomerCity(sess.customerCity || '');
    setSelectedWholesaleCustomer(
      sess.wholesaleCustomerId
        ? wholesaleCustomers.find((wc) => wc._id === sess.wholesaleCustomerId) || null
        : null
    );
    setAgent(sess.agent || '');
    setCustomerMobile(sess.customerMobile || '');
    setCustomerAddress(sess.customerAddress || '');
    setCompanyName(sess.companyName || storeSettings.companyName || 'THULASI CRACKERS');
    setActiveEditingBillId(sess.editingBillId || null);
    const hasDraftRows = Array.isArray(sess.productRows) && sess.productRows.length > 0;
    const storedMap = localStorage.getItem('thulasi_selected_pricemap_name') || '';
    const targetMap =
      sess.editingBillId || sess.isEdit || hasDraftRows
        ? (sess.priceMap !== undefined ? sess.priceMap : storedMap || 'Thulasi')
        : (storedMap || sess.priceMap || 'Thulasi');
    setSelectedPriceMap(targetMap);
    selectedPriceMapRef.current = targetMap;
    setSelectedCustomer(null);
    setProductRows(
      sess.productRows && sess.productRows.length > 0 ? sess.productRows : []
    );
    setDiscountPercent(sess.discountPercent || '0');
    setDiscountRs(sess.discountRs || '0');
    setPackingRs(sess.packingRs || '');
    setPackingPercent(sess.packingPercent || '');
    setTaxType((sess.taxType as any) || 'IGST');
    setTaxPercent(sess.taxPercent ?? '18');
    const sessHasProductsOrEdit = Boolean((sess.productRows?.length || 0) > 0 || sess.isEdit);
    setApplyGst(
      sessHasProductsOrEdit && sess.applyGst !== undefined ? Boolean(sess.applyGst) : false
    );
    setApplyCharges(
      sessHasProductsOrEdit
        ? sess.applyCharges !== undefined
          ? Boolean(sess.applyCharges)
          : (parseFloat(sess.discountPercent || '0') || 0) > 0 ||
            (parseFloat(sess.discountRs || '0') || 0) > 0 ||
            (parseFloat(sess.packingRs || '0') || 0) > 0 ||
            (parseFloat(sess.packingPercent || '0') || 0) > 0
        : true
    );
    setPaidAmount(sess.paidAmount || '');
    setRemarks(sess.remarks || '');
    setPaymentMode(sess.paymentMode || 'Cash');

    // Dynamically rebuild product options for restored session's price map
    const prods = rawProductsRef.current;
    const maps = priceMapsRef.current;
    if (prods.length > 0 && maps.length > 0) {
      const unified = buildProductOptions(prods, maps, targetMap);
      setProductOptions(unified);
      productOptionsRef.current = unified;
    }
  };

  // Real-time draft session autosave
  useEffect(() => {
    if (isEditMode || !activeSessionId) return;
    setSessions((prev) => {
      const updated = prev.map((s) => {
        if (s.id === activeSessionId) {
          return {
            ...s,
            customerNo,
            billDate,
            billNo,
            assignedBillNo: s.assignedBillNo || activeSessionAssignedBillNoRef.current || billNo,
            rateType,
            customerGst,
            customerName,
            wholesaleCustomerId,
            customerCompanyName,
            customerState,
            customerCity,
            agent,
            customerMobile,
            customerAddress,
            companyName,
            priceMap: selectedPriceMap,
            productRows,
            discountPercent,
            discountRs,
            packingRs,
            packingPercent,
            taxType,
            taxPercent,
            applyGst,
            applyCharges,
            paidAmount,
            remarks,
            paymentMode,
            lastUpdated: Date.now(),
            isEdit: Boolean(activeEditingBillId),
            editingBillId: activeEditingBillId || undefined,
          };
        }
        return s;
      });
      saveParticularSessions(mode, updated, activeSessionId);
      return updated;
    });
  }, [
    isEditMode,
    activeSessionId,
    activeEditingBillId,
    mode,
    customerNo,
    billDate,
    billNo,
    rateType,
    customerGst,
    customerName,
    wholesaleCustomerId,
    customerCompanyName,
    customerState,
    customerCity,
    agent,
    customerMobile,
    customerAddress,
    companyName,
    selectedPriceMap,
    productRows,
    discountPercent,
    discountRs,
    packingRs,
    packingPercent,
    taxType,
    taxPercent,
    applyGst,
    applyCharges,
    paidAmount,
    remarks,
    paymentMode,
  ]);

  // Create a brand new bill session (preserves existing bill sessions)
  const handleCreateNewSession = async () => {
    let nextNum = isWholesale ? 'WH-001' : '1001';
    try {
      const billNoType = mode === 'QUOTATION' ? 'QUOTATION' : isWholesale ? 'WHOLESALE' : 'REGULAR';
      const res = await ParticularsApi.getNextBillNo(billNoType, selectedYear);
      if (res?.nextBillNo) nextNum = res.nextBillNo;
    } catch {
      // fallback
    }

    const newIndex = sessions.length + 1;
    const newSession: ParticularDraftSession = {
      id: `session_${Date.now()}_${newIndex}`,
      title: `${sessionLabelPrefix} ${newIndex}`,
      mode,
      customerNo: '',
      billDate: getInitialDateStr(),
      billNo: nextNum,
      assignedBillNo: nextNum,
      rateType: 'Befor Rate',
      customerGst: '',
      customerName: '',
      wholesaleCustomerId: '',
      customerCompanyName: '',
      customerState: '',
      customerCity: '',
      agent: '',
      customerMobile: '',
      customerAddress: '',
      companyName: storeSettings.companyName || 'Thulasi Crackers',
      productRows: [],
      discountPercent: '0',
      discountRs: '0',
      packingRs: '',
      packingPercent: '',
      taxType: 'IGST',
      taxPercent: '18',
      applyCharges: true,
      applyGst: false,
      paidAmount: '',
      remarks: '',
      paymentMode: 'Cash',
      selectedYear,
      lastUpdated: Date.now(),
      isEdit: false,
      editingBillId: undefined,
    };

    const updated = [...sessions, newSession];
    setSessions(updated);
    setActiveSessionId(newSession.id);
    setActiveEditingBillId(null);
    saveParticularSessions(mode, updated, newSession.id);
    applySessionToForm(newSession);

    setSnackbarMessage(`New ${sessionLabelPrefix} session created. Previous draft is saved!`);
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
          customerNo,
          billDate,
          billNo,
          assignedBillNo: s.assignedBillNo || activeSessionAssignedBillNoRef.current || billNo,
          rateType,
          customerGst,
          customerName,
          wholesaleCustomerId,
          customerCompanyName,
          customerState,
          customerCity,
          agent,
          customerMobile,
          customerAddress,
          companyName,
          priceMap: selectedPriceMap,
          productRows,
          discountPercent,
          discountRs,
          packingRs,
          packingPercent,
          taxType,
          taxPercent,
          applyGst,
          paidAmount,
          remarks,
          paymentMode,
          lastUpdated: Date.now(),
          isEdit: Boolean(activeEditingBillId),
          editingBillId: activeEditingBillId || undefined,
        };
      }
      return s;
    });

    const targetSession = updated.find((s) => s.id === targetSessionId);
    if (!targetSession) return;

    setSessions(updated);
    setActiveSessionId(targetSessionId);
    saveParticularSessions(mode, updated, targetSessionId);
    applySessionToForm(targetSession);
  };

  // Close an individual draft session
  const handleCloseSession = (targetSessionId: string) => {
    if (sessions.length <= 1) {
      if (window.confirm(`Clear current ${mode === 'QUOTATION' ? 'Quotation' : 'Bill'} draft?`)) {
        handleExitReset();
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
    saveParticularSessions(mode, remaining, nextId);
  };

  // Lookup old bill by Bill No and load into a dedicated editable session
  const handleBillNoLookup = async (inputBillNo?: string) => {
    const targetNo = (inputBillNo !== undefined ? inputBillNo : billNo).trim();
    if (!targetNo) return;

    // Check if the current session is untouched/empty
    const isCurrentSessionUntouched =
      (!customerName || !customerName.trim()) &&
      (!productRows || productRows.length === 0 || (productRows.length === 1 && !productRows[0].particular.trim())) &&
      !activeEditingBillId;

    const currentSession = sessions.find((s) => s.id === activeSessionId);
    // Determine the true assigned bill number of the current draft so it is never lost or mutated
    const currentDraftOriginalBillNo = currentSession?.assignedBillNo || activeSessionAssignedBillNoRef.current || billNo || '1001';

    // If currently already editing this bill in active session, do nothing
    if (activeEditingBillId && currentSession && (currentSession.billNo === targetNo || currentSession.assignedBillNo === targetNo)) {
      return;
    }

    setSearchingBillNo(true);
    try {
      const bType = isQuotation ? 'QUOTATION' : isWholesale ? 'WHOLESALE' : 'REGULAR';
      const foundBill = await ParticularsApi.getByBillNo(targetNo, bType, selectedYear);

      if (foundBill && (foundBill._id || foundBill.id)) {
        const foundId = foundBill._id || foundBill.id;

        // Check if an existing open session already has this bill
        const existingSession = sessions.find(
          (s) => s.editingBillId === foundId || (s.isEdit && String(s.billNo).trim() === String(foundBill.billNo).trim())
        );
        if (existingSession) {
          // If current session was incomplete, restore its legitimate bill number so it is not mutated
          if (!isCurrentSessionUntouched && currentSession) {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === activeSessionId
                  ? { ...s, billNo: currentDraftOriginalBillNo, assignedBillNo: currentDraftOriginalBillNo }
                  : s
              )
            );
          }
          handleSwitchSession(existingSession.id);
          setSnackbarMessage(`Switched to open tab for ${mode === 'QUOTATION' ? 'Quotation' : 'Bill'} #${foundBill.billNo}`);
          setSnackbarOpen(true);
          return;
        }

        // Convert foundBill products to ProductRowItem format
        const loadedRows: ProductRowItem[] = (Array.isArray(foundBill.products) && foundBill.products.length > 0)
          ? foundBill.products.map((p: any, i: number) => ({
              id: `edit-row-${i}-${Date.now()}`,
              code: p.code
                ? String(p.code)
                : (p.itemCode
                  ? String(p.itemCode)
                  : (p.slNo
                    ? String(p.slNo)
                    : resolveProductCode({ particular: p.particular || p.productName || p.name || '' }, productOptionsRef.current, rawProductsRef.current))),
              particular: p.particular || p.productName || p.name || '',
              pktUnit: p.pktUnit || p.unit || '1 Box',
              rate: String(p.rate ?? '0'),
              quantity: String(p.quantity ?? '1'),
              pcs: String(p.pcs ?? '0'),
              amount: String(p.amount ?? (Number(p.quantity || 1) * Number(p.rate || 0)).toFixed(2)),
            }))
          : [{ id: '1', particular: '', pktUnit: '1 Box', rate: '0', quantity: '1', pcs: '0', amount: '0' }];

        const targetSessionId = isCurrentSessionUntouched && activeSessionId
          ? activeSessionId
          : `session_${Date.now()}_${sessions.length + 1}`;

        const billSession: ParticularDraftSession = {
          id: targetSessionId,
          title: `${mode === 'QUOTATION' ? 'Quot' : 'Bill'} #${foundBill.billNo}`,
          mode,
          customerNo: foundBill.customerNo || '',
          billDate: foundBill.date || getInitialDateStr(),
          billNo: String(foundBill.billNo || targetNo),
          assignedBillNo: String(foundBill.billNo || targetNo),
          rateType: foundBill.rateType || 'Befor Rate',
          customerGst: foundBill.customerGst || '',
          customerName: foundBill.customerName || '',
          wholesaleCustomerId: foundBill.wholesaleCustomerId ? String(foundBill.wholesaleCustomerId) : '',
          customerCompanyName: foundBill.customerCompanyName || '',
          customerState: foundBill.customerState || '',
          customerCity: foundBill.customerCity || '',
          agent: foundBill.agent || '',
          customerMobile: foundBill.customerPhone || '',
          customerAddress: foundBill.customerAddress || '',
          companyName: foundBill.companyName || storeSettings.companyName || 'THULASI CRACKERS',
          productRows: loadedRows,
          discountPercent: String(foundBill.discountPercent ?? '0'),
          discountRs: String(foundBill.discount ?? '0'),
          packingRs: (parseFloat(String(foundBill.packingPercent ?? '0')) || 0) > 0 ? '' : String(foundBill.packing ?? ''),
          packingPercent: String(foundBill.packingPercent ?? ''),
          taxType: (foundBill.taxType as any) || (parseFloat(String(foundBill.cgstTotal || 0)) > 0 ? 'CGST_SGST' : 'IGST'),
          taxPercent: String(foundBill.taxPercent ?? foundBill.gstRate ?? '18'),
          applyGst:
            foundBill.applyGst !== undefined
              ? Boolean(foundBill.applyGst)
              : parseFloat(String(foundBill.cgstTotal || 0)) > 0 ||
                parseFloat(String(foundBill.igstTotal || 0)) > 0 ||
                parseFloat(String(foundBill.tax || 0)) > 0,
          paidAmount: foundBill.paidAmount && parseFloat(String(foundBill.paidAmount)) > 0 ? String(foundBill.paidAmount) : '',
          remarks: foundBill.notes || '',
          paymentMode: foundBill.paymentMode || 'Cash',
          priceMap: foundBill.priceMap || 'Thulasi',
          selectedYear: foundBill.year ? Number(foundBill.year) : selectedYear,
          lastUpdated: Date.now(),
          isEdit: true,
          editingBillId: foundId,
        };

        let updatedSessions: ParticularDraftSession[];
        if (isCurrentSessionUntouched && activeSessionId) {
          updatedSessions = sessions.map((s) => (s.id === activeSessionId ? billSession : s));
        } else {
          // IMPORTANT: Strictly preserve the current incomplete bill's original bill number!
          updatedSessions = sessions
            .map((s) => {
              if (s.id === activeSessionId) {
                return {
                  ...s,
                  billNo: currentDraftOriginalBillNo,
                  assignedBillNo: currentDraftOriginalBillNo,
                };
              }
              return s;
            })
            .concat(billSession);
        }

        setSessions(updatedSessions);
        setActiveSessionId(targetSessionId);
        setActiveEditingBillId(foundId);
        activeSessionAssignedBillNoRef.current = String(foundBill.billNo || targetNo);
        saveParticularSessions(mode, updatedSessions, targetSessionId);
        applySessionToForm(billSession);

        if (!isCurrentSessionUntouched) {
          setSnackbarMessage(`Loaded Bill #${foundBill.billNo} in new tab. Incomplete Bill #${currentDraftOriginalBillNo} is safely preserved.`);
        } else {
          setSnackbarMessage(`Loaded ${mode === 'QUOTATION' ? 'Quotation' : 'Bill'} #${foundBill.billNo} (${foundBill.customerName || 'Customer'}) in editable mode.`);
        }
        setSnackbarOpen(true);
      } else {
        // Not found in database
        if (!isCurrentSessionUntouched) {
          // Revert current incomplete draft's billNo so it is not mutated
          setBillNo(currentDraftOriginalBillNo);
          setSessions((prev) =>
            prev.map((s) =>
              s.id === activeSessionId
                ? { ...s, billNo: currentDraftOriginalBillNo, assignedBillNo: currentDraftOriginalBillNo }
                : s
            )
          );
          setSnackbarMessage(`Bill #${targetNo} not found in database. Incomplete bill #${currentDraftOriginalBillNo} preserved.`);
        } else {
          setSnackbarMessage(`Bill #${targetNo} not found in existing records. Using as new bill number.`);
        }
        setSnackbarOpen(true);
      }
    } catch (err) {
      console.error('Error in handleBillNoLookup:', err);
      if (!isCurrentSessionUntouched) {
        setBillNo(currentDraftOriginalBillNo);
      }
      setSnackbarMessage(`Failed to lookup Bill #${targetNo}. Please try again.`);
      setSnackbarOpen(true);
    } finally {
      setSearchingBillNo(false);
    }
  };

  // UI status
  const [savingBill, setSavingBill] = useState<boolean>(false);
  const [snackbarMessage, setSnackbarMessage] = useState<string>('');
  const [snackbarOpen, setSnackbarOpen] = useState<boolean>(false);
  const [printModalOpen, setPrintModalOpen] = useState<boolean>(false);
  const [selectedBillForPrint, setSelectedBillForPrint] = useState<BillPrintData | null>(null);

  // Quantity restriction dialog state for Estimate billing
  const [qtyWarningDialog, setQtyWarningDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    items: QtyWarningItem[];
  }>({
    open: false,
    title: '',
    message: '',
    items: [],
  });

  // Check customer previous history
  const checkPreviousHistory = async (name: string, targetYear: number = selectedYear) => {
    if (!name || !name.trim() || isEditMode) return;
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
      console.error('Error checking customer billing history:', err);
    }
  };

  // Helper to build product options strictly matching Product Master Retail Sales products
  const buildProductOptions = (
    prodList: any[],
    priceMapsList: PriceMapRecord[],
    mapName: string
  ): ProductCatalogOption[] => {
    const cleanMap = (mapName || '').trim().toLowerCase().replace(/[\s\-_]/g, '');

    // Flexible matching: exact match, cleaned match, or startsWith / includes (e.g. "Thulasi Price Map" matches "Thulasi")
    const targetMap = cleanMap
      ? priceMapsList.find((m) => {
          const mClean = (m.name || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
          return mClean === cleanMap || cleanMap.startsWith(mClean) || mClean.startsWith(cleanMap);
        })
      : priceMapsList.find((m) => (m.name || '').trim().toLowerCase() === 'thulasi') || priceMapsList[0];

    const existingRatesMap = new Map<string, { estimateRate: number; wholesaleRate: number }>();
    const codeLookup = new Map<string, { estimateRate: number; wholesaleRate: number }>();
    const idLookup = new Map<string, { estimateRate: number; wholesaleRate: number }>();

    if (targetMap && Array.isArray(targetMap.rates)) {
      targetMap.rates.forEach((r) => {
        const estRaw =
          r.estimateRate !== undefined && r.estimateRate !== null ? Number(r.estimateRate) : Number(r.rate);
        const whRaw =
          r.wholesaleRate !== undefined && r.wholesaleRate !== null ? Number(r.wholesaleRate) : Number(r.rate);
        const estVal = !isNaN(estRaw) && estRaw >= 0 ? estRaw : 0;
        const whVal = !isNaN(whRaw) && whRaw >= 0 ? whRaw : 0;
        const pair = { estimateRate: estVal, wholesaleRate: whVal };

        if (r.productId) idLookup.set(String(r.productId), pair);
        if (r.productName) existingRatesMap.set(r.productName.trim().toLowerCase(), pair);
        if (r.code !== undefined && r.code !== null && String(r.code).trim() !== '') {
          codeLookup.set(String(r.code).trim().toLowerCase(), pair);
        }
      });
    }

    // 1. Strictly use Wholesale products in WHOLESALE mode, or Retail Sales products in ESTIMATE/QUOTATION mode
    const retailProducts = isWholesale
      ? getNormalizedWholesaleProducts(prodList)
      : getNormalizedRetailProducts(prodList);

    const combinedOptions: ProductCatalogOption[] = retailProducts.map((p) => {
      const pId = p.id || p._id ? String(p.id || p._id) : '';
      const lowerKey = p.name ? p.name.trim().toLowerCase() : '';
      const slStr = p.slNo !== undefined ? String(p.slNo).trim().toLowerCase() : '';

      const fallbackRate = Number(p.rate) || 0;
      let estRate = fallbackRate;
      let whRate = fallbackRate;

      // Priority lookup in active price map: ID -> Name -> Code
      const matchedRates =
        (pId && idLookup.get(pId)) ||
        (lowerKey && existingRatesMap.get(lowerKey)) ||
        (slStr && codeLookup.get(slStr));

      if (matchedRates) {
        estRate = matchedRates.estimateRate;
        whRate = matchedRates.wholesaleRate;
      }

      const activeModeRate = isWholesale ? whRate : estRate;

      return {
        id: p.id,
        sku: String(p.slNo),
        slNo: String(p.slNo),
        name: p.name,
        category: p.category || 'General',
        rate: activeModeRate,
        mrp: (cleanMap && targetMap) ? activeModeRate : (p.mrp || activeModeRate),
        wholesaleRate: whRate,
        retailRate: estRate,
        productType: p.productType,
        unit: p.unit || '1 Box',
        qty: typeof p.qty === 'number' ? p.qty : (Number(p.qty) || 0),
        pcs: typeof p.pcs === 'number' ? p.pcs : (Number(p.pcs) || 0),
        isOutOfStock: Boolean(p.isOutOfStock || (typeof p.qty === 'number' && p.qty <= 0)),
      };
    });

    // Strictly sort by slNo numeric order ascending (1, 2, 3...)
    return combinedOptions.sort((a, b) => Number(a.slNo) - Number(b.slNo));
  };

  // Switch Price Map and recalculate rates dynamically for all rows in the bill
  const handlePriceMapChange = async (mapVal: string) => {
    setSelectedPriceMap(mapVal);
    selectedPriceMapRef.current = mapVal;
    if (mapVal) {
      localStorage.setItem('thulasi_selected_pricemap_name', mapVal);
    }

    // Always ensure fresh price maps
    let currentMaps = priceMapsRef.current;
    if (!currentMaps || currentMaps.length === 0) {
      currentMaps = getLocalPriceMaps(selectedYear);
      if (!currentMaps || currentMaps.length === 0) {
        currentMaps = await fetchPriceMaps(selectedYear).catch(() => []);
      }
      if (currentMaps && currentMaps.length > 0) {
        setPriceMaps(currentMaps);
        priceMapsRef.current = currentMaps;
      }
    }

    let prods = rawProductsRef.current;
    if (!prods || prods.length === 0) {
      prods = await ProductsApi.getAll(undefined, selectedYear).catch(() => []);
      if (prods && prods.length > 0) {
        setRawProducts(prods);
        rawProductsRef.current = prods;
      }
    }

    const updatedOptions = buildProductOptions(prods, currentMaps, mapVal);
    setProductOptions(updatedOptions);
    productOptionsRef.current = updatedOptions;

    // Immediately update currently selected / staged product in top bar if present
    setSelectedCatalogProduct((prevSelected) => {
      if (!prevSelected) return null;
      const matched = updatedOptions.find(
        (p) =>
          (p.id && prevSelected.id && String(p.id) === String(prevSelected.id)) ||
          p.name.toLowerCase().trim() === prevSelected.name.toLowerCase().trim() ||
          (p.slNo && prevSelected.slNo && String(p.slNo) === String(prevSelected.slNo))
      );
      if (matched && isWholesale) {
        setQuickPcsValue(String(getRateForType(matched, rateType, Boolean(mapVal))));
      }
      return matched || prevSelected;
    });

    // Automatically recalculate all product rows in the bill with the new Price Map rates
    setProductRows((prev) =>
      prev.map((row) => {
        if (!row.particular.trim()) return row;
        const matched = updatedOptions.find(
          (p) =>
            p.name.toLowerCase().trim() === row.particular.toLowerCase().trim() ||
            (row.code && (String(p.slNo) === String(row.code) || String(p.sku) === String(row.code)))
        );
        if (matched) {
          const newRate = getRateForType(matched, rateType, Boolean(mapVal));
          const q = parseFloat(row.quantity) || 1;
          const pcsInCaseVal = isWholesale ? (parseFloat(row.pcs || '1') || 1) : 1;
          const amt = String(Math.round(q * pcsInCaseVal * newRate));
          return {
            ...row,
            rate: String(newRate),
            amount: amt,
            pktUnit: matched.unit || row.pktUnit,
          };
        }
        return row;
      })
    );

    if (mapVal) {
      setSnackbarMessage(`Price Map set to "${mapVal}". All bill product prices updated.`);
      setSnackbarOpen(true);
    } else {
      setSnackbarMessage('Price Map reset to default rates.');
      setSnackbarOpen(true);
    }
  };

  // Load backend data for a specific year
  const loadOptions = async (targetYear: number = selectedYear, targetPriceMap?: string) => {
    try {
      const activeMap = targetPriceMap !== undefined ? targetPriceMap : selectedPriceMapRef.current;
      const nextBillType = mode === 'QUOTATION' ? 'QUOTATION' : isWholesale ? 'WHOLESALE' : 'REGULAR';
      const [custRes, wholesaleCustRes, compRes, prodRes, priceMapsRes, lastBillRes] = await Promise.all([
        isWholesale ? Promise.resolve([]) : CustomersApi.getAll(targetYear).catch(() => []),
        isWholesale ? WholesaleCustomersApi.getAll().catch(() => []) : Promise.resolve([]),
        CompaniesApi.getAll().catch(() => []),
        ProductsApi.getAll(undefined, targetYear).catch(() => []),
        fetchPriceMaps(targetYear).catch(() => []),
        ParticularsApi.getNextBillNo(nextBillType, targetYear).catch(() => ({
          nextBillNo: isWholesale ? 'WH-001' : '1001',
        })),
      ]);

      if (isWholesale && Array.isArray(wholesaleCustRes)) {
        setWholesaleCustomers(wholesaleCustRes);
        const currentWcId = wholesaleCustomerIdRef.current;
        if (currentWcId) {
          const matchedWc = wholesaleCustRes.find((wc) => wc._id === currentWcId);
          if (matchedWc) setSelectedWholesaleCustomer(matchedWc);
        } else if (initialCustomerName && appliedInitialCustomerRef.current !== initialCustomerName) {
          appliedInitialCustomerRef.current = initialCustomerName;
          const matchedWc = wholesaleCustRes.find(
            (wc) => (wc.customerName || '').toLowerCase().trim() === initialCustomerName.toLowerCase().trim()
          );
          if (matchedWc) {
            setSelectedWholesaleCustomer(matchedWc);
            setWholesaleCustomerId(matchedWc._id);
            wholesaleCustomerIdRef.current = matchedWc._id;
            setCustomerName(
              matchedWc.customerName || matchedWc.companyName || matchedWc.mobileNumber || matchedWc.idCode || ''
            );
            setCustomerCompanyName(matchedWc.companyName || '');
            setCustomerMobile(matchedWc.mobileNumber || '');
            setCustomerGst(matchedWc.gstNumber || '');
            setCustomerAddress(matchedWc.billingAddress || '');
            setCustomerState(matchedWc.state || '');
            setCustomerCity(matchedWc.city || '');
            setCustomerNo(matchedWc.idCode || '');
          }
        }
      }

      if (Array.isArray(custRes) && custRes.length > 0) {
        const mapped: CustomerOptionItem[] = custRes.map((c: any) => ({
          id: c._id || c.id,
          idCode: c.idCode || '',
          name: c.name,
          agent: c.agent || '',
          mobile: c.mobile && c.mobile !== 'N/A' && c.mobile !== '-' ? c.mobile : '',
          address: c.address && c.address !== 'N/A' && c.address !== '-' ? c.address : '',
          gst: c.gst && c.gst !== 'N/A' && c.gst !== '-' ? c.gst : '',
        }));
        setCustomerOptions(mapped);

        // Match initial customer if provided (only once per prop value)
        if (initialCustomerName && appliedInitialCustomerRef.current !== initialCustomerName) {
          appliedInitialCustomerRef.current = initialCustomerName;
          const match = mapped.find(
            (c) => c.name.toLowerCase().trim() === initialCustomerName.toLowerCase().trim()
          );
          if (match) {
            setSelectedCustomer(match);
            setCustomerName(match.name);
            setAgent(match.agent || '');
            setCustomerMobile(match.mobile || '');
            setCustomerAddress(match.address || '');
            setCustomerGst(match.gst || '');
            setCustomerNo(match.idCode || '');
            checkPreviousHistory(match.name, targetYear);
          }
        }
      }

      if (Array.isArray(compRes) && compRes.length > 0) {
        setCompanyOptions(compRes.map((c: any) => ({ id: c._id || c.id, name: c.name })));
      }

      // Auto-assign Next Bill No if not editing
      if (!isEditMode) {
        setBillNo(lastBillRes.nextBillNo || '1001');
      }

      const productsArray = Array.isArray(prodRes) ? prodRes : [];
      const mapsArray = Array.isArray(priceMapsRes) ? priceMapsRes : [];
      setRawProducts(productsArray);
      rawProductsRef.current = productsArray;
      setPriceMaps(mapsArray);
      priceMapsRef.current = mapsArray;

      // Build dynamic price map options strictly from Price Map Master records
      const dynamicMaps = new Set<string>();
      mapsArray.forEach((pm: PriceMapRecord) => {
        if (pm.name && pm.name.trim()) dynamicMaps.add(pm.name.trim());
      });
      if (Array.isArray(compRes)) {
        compRes.forEach((c: any) => {
          if (c.name && c.name.trim()) dynamicMaps.add(c.name.trim());
        });
      }
      const dynamicList = Array.from(dynamicMaps);
      setPriceMapOptions(dynamicList);

      const resolvedMap =
        activeMap && dynamicList.some((m) => m.toLowerCase() === activeMap.toLowerCase())
          ? activeMap
          : dynamicList[0] || '';
      if (resolvedMap !== activeMap) {
        setSelectedPriceMap(resolvedMap);
        selectedPriceMapRef.current = resolvedMap;
      }

      const unified = buildProductOptions(productsArray, mapsArray, resolvedMap);
      setProductOptions(unified);
      productOptionsRef.current = unified;
    } catch (err) {
      console.error('Error loading data for Quotation / Estimate page:', err);
    }
  };

  useEffect(() => {
    loadOptions(selectedYear);

    const handleGlobalYear = (e: any) => {
      if (e.detail?.year && e.detail.year !== selectedYear) {
        setSelectedYear(e.detail.year);
        setBillDate(getInitialDateStr());
        loadOptions(e.detail.year);
      }
    };

    const handlePriceMapsUpdated = () => {
      const latestMap = localStorage.getItem('thulasi_selected_pricemap_name') || '';
      const mapToLoad = (!activeEditingBillId && latestMap) ? latestMap : selectedPriceMapRef.current;
      if (!activeEditingBillId && latestMap && latestMap !== selectedPriceMapRef.current) {
        setSelectedPriceMap(latestMap);
        selectedPriceMapRef.current = latestMap;
      }
      loadOptions(selectedYear, mapToLoad);
    };

    window.addEventListener(YEAR_CHANGE_EVENT, handleGlobalYear);
    window.addEventListener(PRICEMAP_CHANGE_EVENT, handlePriceMapsUpdated);
    window.addEventListener('thulasi_products_updated', handlePriceMapsUpdated);
    window.addEventListener('thulasi_selected_pricemap_changed', handlePriceMapsUpdated);
    const handleWholesaleCustUpdate = () => {
      if (isWholesale) {
        WholesaleCustomersApi.getAll()
          .then((list) => {
            if (Array.isArray(list)) {
              setWholesaleCustomers(list);
              const currentWcId = wholesaleCustomerIdRef.current;
              if (currentWcId) {
                const matched = list.find((wc) => wc._id === currentWcId);
                setSelectedWholesaleCustomer(matched || null);
              } else {
                setSelectedWholesaleCustomer(null);
              }
            }
          })
          .catch(() => {});
      }
    };
    window.addEventListener('thulasi_wholesale_customers_updated', handleWholesaleCustUpdate);
    window.addEventListener('thulasi_wholesale_ledger_updated', handleWholesaleCustUpdate);
    return () => {
      window.removeEventListener(YEAR_CHANGE_EVENT, handleGlobalYear);
      window.removeEventListener(PRICEMAP_CHANGE_EVENT, handlePriceMapsUpdated);
      window.removeEventListener('thulasi_products_updated', handlePriceMapsUpdated);
      window.removeEventListener('thulasi_selected_pricemap_changed', handlePriceMapsUpdated);
      window.removeEventListener('thulasi_wholesale_customers_updated', handleWholesaleCustUpdate);
      window.removeEventListener('thulasi_wholesale_ledger_updated', handleWholesaleCustUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYear]);

  const fetchBillHistory = async (targetYear: number | string = selectedYear) => {
    setLoadingHistory(true);
    try {
      const queryType = isWholesale ? 'WHOLESALE' : isQuotation ? 'QUOTATION' : 'REGULAR';
      const res = await ParticularsApi.getAll(undefined, queryType, targetYear);
      const raw = Array.isArray(res) ? res : [];
      const filtered = isWholesale
        ? raw.filter(
            (b: any) =>
              b.billType === 'WHOLESALE' ||
              (b.billNo && String(b.billNo).toUpperCase().startsWith('WH-'))
          )
        : isQuotation
        ? raw.filter((b: any) => b.billType === 'QUOTATION')
        : raw.filter(
            (b: any) =>
              b.billType !== 'GST' &&
              b.billType !== 'WHOLESALE' &&
              b.billType !== 'QUOTATION' &&
              !(b.billNo && /^(GST|WH-)/i.test(String(b.billNo)))
          );
      setHistoryList(filtered);
    } catch (err) {
      console.error('Failed to fetch bill history:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchBillHistory(selectedYear);
    const onSaved = () => fetchBillHistory(selectedYear);
    window.addEventListener('thulasi_bill_saved', onSaved);
    return () => window.removeEventListener('thulasi_bill_saved', onSaved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedYear]);

  const handleEditBillFromHistory = (foundBill: any) => {
    const foundId = String(foundBill._id || foundBill.id || '');
    const loadedRows: ProductRowItem[] =
      Array.isArray(foundBill.products) && foundBill.products.length > 0
        ? foundBill.products.map((p: any, i: number) => ({
            id: `edit-row-${i}-${Date.now()}`,
            code: p.code
              ? String(p.code)
              : p.itemCode
              ? String(p.itemCode)
              : p.slNo
              ? String(p.slNo)
              : resolveProductCode(
                  { particular: p.particular || p.productName || p.name || '' },
                  productOptionsRef.current,
                  rawProductsRef.current
                ),
            particular: p.particular || p.productName || p.name || '',
            pktUnit: p.pktUnit || p.unit || unitDefault,
            rate: String(p.rate ?? '0'),
            quantity: String(p.quantity ?? '1'),
            pcs: String(p.pcs ?? '0'),
            amount: String(
              p.amount ?? (Number(p.quantity || 1) * Number(p.rate || 0)).toFixed(2)
            ),
          }))
        : [{ id: '1', particular: '', pktUnit: unitDefault, rate: '0', quantity: '1', pcs: '0', amount: '0' }];

    const isCurrentSessionUntouched =
      !activeEditingBillId &&
      productRows.every((r) => !r.particular.trim()) &&
      !customerName.trim();

    const targetSessionId =
      isCurrentSessionUntouched && activeSessionId
        ? activeSessionId
        : `session_${Date.now()}_${sessions.length + 1}`;

    const billSession: ParticularDraftSession = {
      id: targetSessionId,
      title: `${isWholesale ? 'Wholesale' : isQuotation ? 'Quot' : 'Bill'} #${foundBill.billNo}`,
      mode,
      customerNo: foundBill.customerNo || '',
      billDate: foundBill.date || getInitialDateStr(),
      billNo: String(foundBill.billNo || ''),
      assignedBillNo: String(foundBill.billNo || ''),
      rateType: foundBill.rateType || 'Befor Rate',
      customerGst: foundBill.customerGst || '',
      customerName: foundBill.customerName || '',
      wholesaleCustomerId: foundBill.wholesaleCustomerId ? String(foundBill.wholesaleCustomerId) : '',
      customerCompanyName: foundBill.customerCompanyName || '',
      customerState: foundBill.customerState || '',
      customerCity: foundBill.customerCity || '',
      agent: foundBill.agent || '',
      customerMobile: foundBill.customerPhone || '',
      customerAddress: foundBill.customerAddress || '',
      companyName: foundBill.companyName || storeSettings.companyName || 'THULASI CRACKERS',
      productRows: loadedRows,
      discountPercent: String(foundBill.discountPercent ?? '0'),
      discountRs: String(foundBill.discount ?? '0'),
      packingRs:
        (parseFloat(String(foundBill.packingPercent ?? '0')) || 0) > 0
          ? ''
          : String(foundBill.packing ?? ''),
      packingPercent: String(foundBill.packingPercent ?? ''),
      taxType:
        (foundBill.taxType as any) ||
        (parseFloat(String(foundBill.cgstTotal || 0)) > 0 ? 'CGST_SGST' : 'IGST'),
      taxPercent: String(foundBill.taxPercent ?? foundBill.gstRate ?? '18'),
      applyGst:
        foundBill.applyGst !== undefined
          ? Boolean(foundBill.applyGst)
          : parseFloat(String(foundBill.cgstTotal || 0)) > 0 ||
            parseFloat(String(foundBill.igstTotal || 0)) > 0 ||
            parseFloat(String(foundBill.tax || 0)) > 0,
      paidAmount:
        foundBill.paidAmount && parseFloat(String(foundBill.paidAmount)) > 0
          ? String(foundBill.paidAmount)
          : '',
      remarks: foundBill.notes || '',
      paymentMode: foundBill.paymentMode || 'Cash',
      priceMap: foundBill.priceMap || selectedPriceMap || 'Thulasi',
      selectedYear: foundBill.year ? Number(foundBill.year) : selectedYear,
      lastUpdated: Date.now(),
      isEdit: true,
      editingBillId: foundId,
    };

    const existingIdx = sessions.findIndex(
      (s) => s.editingBillId === foundId || (s.isEdit && s.billNo === billSession.billNo)
    );
    let updatedSessions: ParticularDraftSession[];
    let finalSessionId = targetSessionId;
    if (existingIdx >= 0) {
      finalSessionId = sessions[existingIdx].id;
      updatedSessions = sessions.map((s, i) =>
        i === existingIdx ? { ...billSession, id: finalSessionId } : s
      );
    } else if (isCurrentSessionUntouched && activeSessionId) {
      updatedSessions = sessions.map((s) => (s.id === activeSessionId ? billSession : s));
    } else {
      updatedSessions = [...sessions, billSession];
    }

    setSessions(updatedSessions);
    setActiveSessionId(finalSessionId);
    setActiveEditingBillId(foundId || null);
    activeSessionAssignedBillNoRef.current = String(foundBill.billNo || '');
    saveParticularSessions(mode, updatedSessions, finalSessionId);
    applySessionToForm({ ...billSession, id: finalSessionId });
    setActiveSubTab('create');
    setSnackbarMessage(
      `Loaded ${isWholesale ? 'Wholesale' : isQuotation ? 'Quotation' : 'Estimate'} Bill #${foundBill.billNo} for editing.`
    );
    setSnackbarOpen(true);
  };

  const handlePrintBillFromHistory = (bill: any) => {
    const printData: BillPrintData = {
      billNo: bill.billNo || '',
      date: bill.date || '',
      customerName: bill.customerName || '',
      agent: bill.agent || '',
      customerPhone: bill.customerPhone || bill.customerMobile || '',
      customerAddress: bill.customerAddress || bill.address || '',
      customerGst: bill.customerGst || bill.gst || '',
      companyName:
        bill.companyName && bill.companyName.trim() !== '' && bill.companyName !== 'General'
          ? bill.companyName
          : storeSettings.companyName || 'THULASI CRACKERS',
      companyAddress: storeSettings.address,
      companyCity: storeSettings.city,
      companyPincode: storeSettings.pincode,
      companyState: storeSettings.state,
      companyPhone: storeSettings.phone,
      companyWhatsapp: storeSettings.whatsapp,
      logoUrl: storeSettings.logoUrl,
      transport: String(bill.transport || '0'),
      caseCount: String(bill.caseCount || '0'),
      discount: String(bill.discount || '0'),
      discountPercent: bill.discountPercent !== undefined ? bill.discountPercent : undefined,
      packing: String(bill.packing || bill.packingCharges || '0'),
      packingCharges: bill.packingCharges,
      packingPercent: bill.packingPercent,
      tax: String(bill.tax || '0'),
      taxType: bill.taxType,
      taxPercent: bill.taxPercent,
      gstRate: bill.gstRate,
      cgstPercent: bill.cgstPercent,
      cgstTotal: bill.cgstTotal,
      sgstPercent: bill.sgstPercent,
      sgstTotal: bill.sgstTotal,
      igstPercent: bill.igstPercent,
      igstTotal: bill.igstTotal,
      roundOff: bill.roundOff,
      subtotal: bill.subtotal || bill.amount,
      amount: String(bill.amount || bill.total || '0'),
      total: String(bill.total || '0'),
      paidAmount: bill.paidAmount,
      applyGst: bill.applyGst,
      isWholesale: isWholesale || bill.billType === 'WHOLESALE',
      priceMap: bill.priceMap || '',
      invoiceTitle: isWholesale || bill.billType === 'WHOLESALE'
        ? 'WHOLESALE ESTIMATE'
        : isQuotation
        ? 'QUOTATION'
        : 'ESTIMATE',
      pdfData: bill.pdfData || bill.pdfUrl || '',
      pdfUrl: bill.pdfUrl || '',
      products: (bill.products || []).map((p: any) => ({
        code: p.code || p.itemCode || p.slNo || '',
        particular: p.particular || p.name || '',
        quantity: p.quantity || '0',
        rate: p.rate || '0',
        pktUnit: p.pktUnit || p.unit || '1',
        content: p.content || p.unit || p.pktUnit || '1',
        amount: p.amount || '0',
      })),
    };
    setSelectedBillForPrint(printData);
    setPrintModalOpen(true);
  };

  const handleDeleteBillFromHistory = async (bill: any) => {
    const id = bill._id || bill.id;
    if (!id) return;
    const label = isWholesale ? 'Wholesale Bill' : isQuotation ? 'Quotation' : 'Estimate Bill';
    if (!window.confirm(`Delete ${label} #${bill.billNo || ''} for ${bill.customerName || 'Customer'}?`)) return;
    try {
      await ParticularsApi.delete(id);
      setHistoryList((prev) => prev.filter((item) => (item._id || item.id) !== id));
      window.dispatchEvent(new Event('thulasi_bill_saved'));
      if (isWholesale) {
        window.dispatchEvent(new Event('thulasi_wholesale_ledger_updated'));
      }
      setSnackbarMessage(`${label} #${bill.billNo} deleted successfully.`);
      setSnackbarOpen(true);
    } catch (err: any) {
      console.error('Failed to delete bill:', err);
      setSnackbarMessage(err?.message || 'Failed to delete bill');
      setSnackbarOpen(true);
    }
  };

  // Re-sync sessions if mode changes (ESTIMATE <-> QUOTATION)
  useEffect(() => {
    if (!editBillData) {
      const data = getParticularSessions(mode);
      setSessions(data.sessions);
      setActiveSessionId(data.activeId);
      const activeSess = data.sessions.find((s) => s.id === data.activeId) || data.sessions[0];
      if (activeSess) {
        applySessionToForm(activeSess);
      }
    }
  }, [mode]);

  // Handle Edit Mode population (hydrate once per editBillData id so post-save reset stays cleared)
  useEffect(() => {
    setHasClearedEditProp(false);
    const incomingEditId = editBillData ? String(editBillData._id || editBillData.id || '') : '';
    if (editBillData && incomingEditId && hydratedEditIdRef.current !== incomingEditId) {
      hydratedEditIdRef.current = incomingEditId;
      setActiveEditingBillId(incomingEditId);
      setCustomerName(editBillData.customerName || '');
      const editWcId = editBillData.wholesaleCustomerId ? String(editBillData.wholesaleCustomerId) : '';
      setWholesaleCustomerId(editWcId);
      setCustomerCompanyName(editBillData.customerCompanyName || '');
      setCustomerState(editBillData.customerState || '');
      setCustomerCity(editBillData.customerCity || '');
      if (editWcId && wholesaleCustomers.length > 0) {
        const matchedWc = wholesaleCustomers.find((wc) => wc._id === editWcId);
        if (matchedWc) setSelectedWholesaleCustomer(matchedWc);
      }
      setAgent(editBillData.agent || '');
      setCustomerMobile(editBillData.customerPhone || '');
      setCustomerAddress(editBillData.customerAddress || '');
      setCustomerGst(editBillData.customerGst || '');
      setBillNo(String(editBillData.billNo || ''));
      setBillDate(editBillData.date || getInitialDateStr());
      if (editBillData.rateType) setRateType(editBillData.rateType);
      if (editBillData.priceMap) setSelectedPriceMap(editBillData.priceMap);
      setDiscountRs(String(editBillData.discount ?? '0'));
      setDiscountPercent(String(editBillData.discountPercent ?? '0'));
      const editPackPct = parseFloat(String(editBillData.packingPercent ?? '0')) || 0;
      if (editPackPct > 0) {
        setPackingPercent(String(editBillData.packingPercent));
        setPackingRs('');
      } else {
        setPackingPercent('');
        setPackingRs(String(editBillData.packing ?? ''));
      }
      setApplyCharges(
        (parseFloat(String(editBillData.discount ?? '0')) || 0) > 0 ||
          (parseFloat(String(editBillData.discountPercent ?? '0')) || 0) > 0 ||
          (parseFloat(String(editBillData.packing ?? '0')) || 0) > 0 ||
          editPackPct > 0
      );
      setTaxType((editBillData.taxType as any) || (parseFloat(String(editBillData.cgstTotal || 0)) > 0 ? 'CGST_SGST' : 'IGST'));
      setTaxPercent(String(editBillData.taxPercent ?? editBillData.gstRate ?? '18'));
      setApplyGst(
        editBillData.applyGst !== undefined
          ? Boolean(editBillData.applyGst)
          : parseFloat(String(editBillData.cgstTotal || 0)) > 0 ||
            parseFloat(String(editBillData.igstTotal || 0)) > 0 ||
            parseFloat(String(editBillData.tax || 0)) > 0
      );
      setPaidAmount(
        editBillData.paidAmount && parseFloat(String(editBillData.paidAmount)) > 0
          ? String(editBillData.paidAmount)
          : ''
      );
      setCompanyName(editBillData.companyName || storeSettings.companyName || 'THULASI CRACKERS');
      setPaymentMode(editBillData.paymentMode || 'Cash');
      if (editBillData.notes) setRemarks(editBillData.notes);

      if (Array.isArray(editBillData.products) && editBillData.products.length > 0) {
        setProductRows(
          editBillData.products.map((p: any, i: number) => ({
            id: `edit-${i}-${Date.now()}`,
            code: p.code
              ? String(p.code)
              : (p.itemCode
                ? String(p.itemCode)
                : (p.slNo
                  ? String(p.slNo)
                  : resolveProductCode({ particular: p.particular || p.name || '' }, productOptionsRef.current, rawProductsRef.current))),
            particular: p.particular || p.name || '',
            quantity: String(p.quantity ?? '1'),
            pcs: String(p.pcs ?? '0'),
            rate: String(p.rate ?? '0'),
            pktUnit: p.pktUnit || p.unit || '1 Box',
            amount: String(p.amount ?? ((parseFloat(p.quantity) || 0) * (parseFloat(p.rate) || 0)).toFixed(2)),
          }))
        );
      }
    }
  }, [editBillData, storeSettings]);

  // When Wholesale Customer dropdown is selected (Wholesale Mode ONLY)
  const applyWholesaleCustomerSelection = (wc: WholesaleCustomerRecord | null) => {
    setSelectedWholesaleCustomer(wc);
    if (wc) {
      setWholesaleCustomerId(wc._id);
      setCustomerName(wc.customerName || wc.companyName || wc.mobileNumber || wc.idCode || '');
      setCustomerCompanyName(wc.companyName || '');
      setCustomerMobile(wc.mobileNumber || '');
      setCustomerGst(wc.gstNumber || '');
      setCustomerAddress(wc.billingAddress || '');
      setCustomerState(wc.state || '');
      setCustomerCity(wc.city || '');
      if (wc.idCode) setCustomerNo(wc.idCode);
    } else {
      setWholesaleCustomerId('');
      setCustomerName('');
      setCustomerCompanyName('');
      setCustomerMobile('');
      setCustomerGst('');
      setCustomerAddress('');
      setCustomerState('');
      setCustomerCity('');
    }
  };

  // When Customer dropdown is selected (Retail / Quotation)
  const handleSelectCustomer = (_: any, opt: CustomerOptionItem | null) => {
    setSelectedCustomer(opt);
    if (opt) {
      setCustomerName(opt.name);
      setAgent(opt.agent || '');
      setCustomerMobile(opt.mobile || '');
      setCustomerAddress(opt.address || '');
      setCustomerGst(opt.gst || '');
      if (opt.idCode) setCustomerNo(opt.idCode);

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
      }
    }
  };

  // Calculations
  const subtotal = useMemo(() => {
    return productRows.reduce((sum, r) => {
      const q = parseFloat(r.quantity) || 0;
      const rateVal = parseFloat(r.rate) || 0;
      if (isWholesale) {
        const pcsInCaseVal = parseFloat(r.pcs || '0') || 0;
        return sum + q * pcsInCaseVal * rateVal;
      }
      return sum + q * rateVal;
    }, 0);
  }, [productRows, isWholesale]);

  const hasDiscountRs = (parseFloat(discountRs) || 0) > 0;
  const hasDiscountPercent = !hasDiscountRs && (parseFloat(discountPercent) || 0) > 0;
  const hasPackingRs = (parseFloat(packingRs) || 0) > 0;
  const hasPackingPercent = !hasPackingRs && (parseFloat(packingPercent) || 0) > 0;

  const discountAmount = useMemo(() => {
    if (!applyCharges) return 0;
    const dVal = parseFloat(discountRs) || 0;
    const dPct = parseFloat(discountPercent) || 0;
    if (dVal > 0) return dVal;
    if (dPct > 0) return (subtotal * dPct) / 100;
    return 0;
  }, [applyCharges, discountRs, discountPercent, subtotal]);

  const packingAmount = useMemo(() => {
    if (!applyCharges) return 0;
    const pVal = parseFloat(packingRs) || 0;
    const pPct = parseFloat(packingPercent) || 0;
    if (pVal > 0) return pVal;
    if (pPct > 0) return (subtotal * pPct) / 100;
    return 0;
  }, [applyCharges, packingRs, packingPercent, subtotal]);

  const taxableBase = useMemo(() => {
    return Math.max(0, subtotal - discountAmount + packingAmount);
  }, [subtotal, discountAmount, packingAmount]);

  const wholesaleGst = useMemo(() => {
    if (!applyGst || isQuotation) {
      return {
        cgstPct: '0',
        cgstRs: '0.00',
        sgstPct: '0',
        sgstRs: '0.00',
        igstPct: '0',
        igstRs: '0.00',
        totalTax: 0,
        roundOff: '0.00',
        netAmountRounded: Math.round(taxableBase),
      };
    }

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
      cgstRs = (taxableBase * halfTax) / 100;
      sgstRs = (taxableBase * halfTax) / 100;
    } else {
      igstPct = taxNum.toString();
      igstRs = (taxableBase * taxNum) / 100;
    }

    const totalTax = cgstRs + sgstRs + igstRs;
    const exactTotal = taxableBase + totalTax;
    const roundedTotal = Math.round(exactTotal);
    const roundOff = (roundedTotal - exactTotal).toFixed(2);

    return {
      cgstPct,
      cgstRs: cgstRs.toFixed(2),
      sgstPct,
      sgstRs: sgstRs.toFixed(2),
      igstPct,
      igstRs: igstRs.toFixed(2),
      totalTax,
      roundOff,
      netAmountRounded: roundedTotal,
    };
  }, [applyGst, isQuotation, taxableBase, taxType, taxPercent]);

  const netPayment = useMemo(() => {
    return (isWholesale || applyGst) ? wholesaleGst.netAmountRounded : taxableBase;
  }, [isWholesale, applyGst, wholesaleGst.netAmountRounded, taxableBase]);

  // Row Management
  const handleRowChange = (id: string, field: keyof ProductRowItem, val: string) => {
    let inlineStockWarning: QtyWarningItem | null = null;
    if (field === 'quantity' && mode !== 'QUOTATION') {
      const targetRow = productRows.find((r) => r.id === id);
      if (targetRow) {
        const qAttempt = parseFloat(val) || 0;
        const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
        const match =
          currentOptions.find((p) => p.name.trim().toLowerCase() === targetRow.particular.trim().toLowerCase()) ||
          findProductByCode(targetRow.code, currentOptions);
        if (match) {
          const maxAllowed = getMaxAllowedStock(match);
          if (qAttempt > maxAllowed) {
            inlineStockWarning = {
              productId: match.id,
              slNo: match.slNo || targetRow.code,
              name: match.name,
              requestedQty: qAttempt,
              availableStock: maxAllowed,
              unit: targetRow.pktUnit || match.unit,
              issue: maxAllowed <= 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
            };
          }
        }
      }
    }

    setProductRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const updated = { ...row, [field]: val };

        if (field === 'particular') {
          const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
          const match = currentOptions.find((p) => p.name.trim().toLowerCase() === val.trim().toLowerCase());
          if (match) {
            updated.particular = match.name;
            const calculatedRate = getRateForType(match, rateType, Boolean(selectedPriceMapRef.current));
            updated.rate = String(calculatedRate);
            if (match.unit) updated.pktUnit = match.unit;
            const matchCode = match.slNo !== undefined && match.slNo !== null && String(match.slNo) !== ''
              ? String(match.slNo)
              : String(match.sku || (match as any).code || '');
            if (matchCode) updated.code = matchCode;
            if (isWholesale) {
              updated.pcs = match.pcs && match.pcs > 0 ? String(match.pcs) : '1';
            } else if (match.pcs !== undefined && match.pcs !== null && match.pcs > 0) {
              const qVal = parseFloat(updated.quantity) || 1;
              updated.pcs = String(Number(match.pcs) * qVal);
            } else if (match.pcs !== undefined) {
              updated.pcs = String(match.pcs);
            }
          }
        }

        const rawQty = field === 'quantity' ? val : updated.quantity;
        let q = parseFloat(rawQty) || 0;
        const r = parseFloat(field === 'rate' ? val : updated.rate) || 0;
        updated.quantity = rawQty;

        // Enforce stock cap on inline quantity change (Estimate & Wholesale)
        if (field === 'quantity' && mode !== 'QUOTATION') {
          const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
          const match =
            currentOptions.find((p) => p.name.trim().toLowerCase() === updated.particular.trim().toLowerCase()) ||
            findProductByCode(updated.code, currentOptions);
          if (match) {
            const maxAllowed = getMaxAllowedStock(match);
            if (q > maxAllowed) {
              q = maxAllowed;
              updated.quantity = String(maxAllowed);
            }
          }
        }

        if (isWholesale) {
          const pcsInCaseVal = parseFloat(field === 'pcs' ? val : (updated.pcs ?? '0')) || 0;
          updated.amount = String(Math.round(q * pcsInCaseVal * r));
        } else {
          updated.amount = String(Math.round(q * r));

          // When quantity changes, auto update pieces if product has pcs defined
          if (field === 'quantity') {
            const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
            const match =
              currentOptions.find((p) => p.name.trim().toLowerCase() === updated.particular.trim().toLowerCase()) ||
              findProductByCode(updated.code, currentOptions);
            if (match && match.pcs !== undefined && match.pcs !== null && match.pcs > 0) {
              updated.pcs = String(Number(match.pcs) * (q || 1));
            }
          }
        }

        return updated;
      })
    );
    if (inlineStockWarning) {
      showQuantityWarningDialog([inlineStockWarning]);
    }
  };

  const handleDeleteRow = (id: string) => {
    setProductRows((prev) => prev.filter((r) => r.id !== id));
  };

  // Helper to get max allowed stock for a product (adding back qty already on saved bill when editing)
  const getMaxAllowedStock = (matchedProd: ProductCatalogOption | undefined | null): number => {
    if (!matchedProd) return Infinity;
    const dbQty = typeof matchedProd.qty === 'number' ? matchedProd.qty : 0;
    if (!activeEditingBillId || !editBillData || !Array.isArray(editBillData.products) || mode === 'QUOTATION') {
      return dbQty;
    }
    const mName = matchedProd.name.trim().toLowerCase();
    const mCode = String(matchedProd.slNo || matchedProd.sku || '').trim().toLowerCase();
    const origQty = editBillData.products.reduce((s: number, ep: any) => {
      const epName = String(ep.particular || ep.name || '').trim().toLowerCase();
      const epCode = String(ep.code || '').trim().toLowerCase();
      return epName === mName || (mCode && epCode === mCode) ? s + (parseFloat(ep.quantity) || 0) : s;
    }, 0);
    return dbQty + origQty;
  };

  // Remaining stock after subtracting quantities already added in current bill's productRows
  const getRemainingStock = (opt: ProductCatalogOption | null | undefined): number => {
    if (!opt) return 0;
    const maxAllowed = getMaxAllowedStock(opt);
    if (mode === 'QUOTATION') return maxAllowed;
    const optName = opt.name.trim().toLowerCase();
    const optCode = String(opt.slNo || opt.sku || '').trim().toLowerCase();
    const alreadyAdded = productRows.reduce((sum, r) => {
      const rName = (r.particular || '').trim().toLowerCase();
      if (!rName) return sum;
      const rCode = (r.code || '').trim().toLowerCase();
      if (rName === optName || (optCode !== '' && rCode !== '' && rCode === optCode)) {
        return sum + (parseFloat(r.quantity) || 0);
      }
      return sum;
    }, 0);
    return Math.max(0, maxAllowed - alreadyAdded);
  };

  const isOptionOutOfStock = (opt: ProductCatalogOption | null | undefined): boolean => {
    if (!opt || mode === 'QUOTATION') return false;
    const maxAllowed = getMaxAllowedStock(opt);
    if (opt.isOutOfStock && maxAllowed <= 0) return true;
    return getRemainingStock(opt) <= 0;
  };

  // Helper to validate product quantities and out-of-stock status for billing
  const validateEstimateQuantities = (rows: ProductRowItem[]): QtyWarningItem[] => {
    const problematic: QtyWarningItem[] = [];
    const validRows = rows.filter((r) => r.particular && r.particular.trim() !== '');
    const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;

    validRows.forEach((r, idx) => {
      const q = parseFloat(r.quantity);

      // Check if product is Out of Stock or Insufficient Stock
      const matchedProd =
        currentOptions.find((p) => p.name.trim().toLowerCase() === r.particular.trim().toLowerCase()) ||
        findProductByCode(r.code, currentOptions);

      if (matchedProd && mode !== 'QUOTATION') {
        const maxAllowed = getMaxAllowedStock(matchedProd);
        if (matchedProd.isOutOfStock || maxAllowed <= 0) {
          problematic.push({
            productId: matchedProd.id,
            slNo: matchedProd.slNo || idx + 1,
            name: r.particular,
            requestedQty: r.quantity || '0',
            availableStock: 0,
            unit: r.pktUnit,
            issue: 'OUT_OF_STOCK',
          });
          return;
        }
        if (!isNaN(q) && q > maxAllowed) {
          problematic.push({
            productId: matchedProd.id,
            slNo: matchedProd.slNo || idx + 1,
            name: r.particular,
            requestedQty: q,
            availableStock: maxAllowed,
            unit: r.pktUnit,
            issue: 'INSUFFICIENT_STOCK',
          });
          return;
        }
      }

      if ((mode === 'ESTIMATE' || isWholesale) && (!r.quantity || isNaN(q) || q <= 0)) {
        problematic.push({
          slNo: idx + 1,
          name: r.particular,
          requestedQty: r.quantity || '0',
          unit: r.pktUnit,
          issue: 'MISSING_QTY',
        });
      }
    });

    return problematic;
  };

  const showQuantityWarningDialog = (items: QtyWarningItem[]) => {
    const hasOutOfStock = items.some((i) => i.issue === 'OUT_OF_STOCK');
    const hasInsufficient = items.some((i) => i.issue === 'INSUFFICIENT_STOCK');
    setQtyWarningDialog({
      open: true,
      title: hasInsufficient
        ? '⚠️ Insufficient Stock'
        : hasOutOfStock
        ? '⚠️ Cannot Bill - Product Out of Stock'
        : isWholesale
        ? '⚠️ Product Case Missing'
        : '⚠️ Product Quantity Missing',
      message: hasInsufficient
        ? items.length === 1
          ? `Only ${items[0].availableStock ?? 0} qty available for "${items[0].name}" (Requested: ${items[0].requestedQty}). Please reduce the quantity.`
          : 'Some products exceed available stock in Product Master. Please reduce the quantities:'
        : hasOutOfStock
        ? 'The following product(s) are OUT OF STOCK and cannot be billed. Please update stock in Product Master or remove them from the bill:'
        : isWholesale
        ? 'In Wholesale billing, each product must have a valid Case count (minimum 1). Please enter Case for the following product(s):'
        : 'In Estimate billing, each product must have a valid quantity (minimum 1). Please enter quantity for the following product(s):',
      items,
    });
  };

  const handleQuickAddStockFromDialog = async (
    item: QtyWarningItem,
    addQty: number
  ): Promise<{ ok: boolean; newAvailable?: number; error?: string }> => {
    try {
      const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
      const matched =
        (item.productId && currentOptions.find((p) => String(p.id) === String(item.productId))) ||
        currentOptions.find((p) => p.name.trim().toLowerCase() === item.name.trim().toLowerCase()) ||
        (item.slNo !== undefined ? findProductByCode(String(item.slNo), currentOptions) : null);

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
      const applyStockUpdate = (list: ProductCatalogOption[]) =>
        list.map((p) => {
          const isTarget =
            (matched?.id && String(p.id) === String(matched.id)) ||
            p.name.trim().toLowerCase() === cleanMatchName;
          return isTarget ? { ...p, qty: newDbQty, isOutOfStock: newDbQty <= 0 } : p;
        });

      const updatedOpts = applyStockUpdate(currentOptions);
      setProductOptions(updatedOpts);
      productOptionsRef.current = updatedOpts;
      setSelectedCatalogProduct((prev) =>
        prev && ((matched?.id && String(prev.id) === String(matched.id)) || prev.name.trim().toLowerCase() === cleanMatchName)
          ? { ...prev, qty: newDbQty, isOutOfStock: newDbQty <= 0 }
          : prev
      );
      setRawProducts((prev) =>
        prev.map((rp) => {
          const rpId = String(rp._id || rp.id || '');
          const isTarget =
            (matched?.id && rpId === String(matched.id)) ||
            String(rp.name || '').trim().toLowerCase() === cleanMatchName;
          return isTarget ? { ...rp, qty: newDbQty, isOutOfStock: newDbQty <= 0 } : rp;
        })
      );

      const alreadyOnBill = productRows.reduce((sum, r) => {
        const rName = (r.particular || '').trim().toLowerCase();
        if (!rName) return sum;
        const rCode = (r.code || '').trim().toLowerCase();
        const mCode = String(matched?.slNo || matched?.sku || item.slNo || '').trim().toLowerCase();
        if (rName === cleanMatchName || (mCode !== '' && rCode === mCode)) {
          return sum + (parseFloat(r.quantity) || 0);
        }
        return sum;
      }, 0);

      const origQty =
        activeEditingBillId && editBillData && Array.isArray(editBillData.products) && mode !== 'QUOTATION'
          ? editBillData.products.reduce((s: number, ep: any) => {
              const epName = String(ep.particular || ep.name || '').trim().toLowerCase();
              return epName === cleanMatchName ? s + (parseFloat(ep.quantity) || 0) : s;
            }, 0)
          : 0;

      const updatedItemAvail =
        item.issue === 'INSUFFICIENT_STOCK'
          ? Math.max(0, newDbQty + origQty)
          : Math.max(0, newDbQty + origQty - alreadyOnBill);

      setSnackbarMessage(`Added +${addQty} qty to "${matched?.name || item.name}". Total stock: ${newDbQty}.`);
      setSnackbarOpen(true);

      return { ok: true, newAvailable: updatedItemAvail };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update stock.' };
    }
  };

  // Add selected product from top product bar
  const handleAddProductFromBar = (prod: ProductCatalogOption | null, qtyVal: string = quickQty) => {
    if (!prod) return;

    // Always fetch latest rate using active Price Map and current options
    const activeMap = selectedPriceMapRef.current;
    const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;

    // Ensure we use the freshly mapped product rate for the active price map
    const freshProd = currentOptions.find(
      (p) =>
        (p.id && prod.id && String(p.id) === String(prod.id)) ||
        p.name.toLowerCase().trim() === prod.name.toLowerCase().trim() ||
        (p.slNo && prod.slNo && String(p.slNo) === String(prod.slNo))
    ) || prod;

    // Block adding Out of Stock / exhausted product
    if (isOptionOutOfStock(freshProd)) {
      const rem = getRemainingStock(freshProd);
      const maxAllowed = getMaxAllowedStock(freshProd);
      showQuantityWarningDialog([
        {
          productId: freshProd.id,
          slNo: freshProd.slNo,
          name: freshProd.name,
          requestedQty: qtyVal || '1',
          availableStock: maxAllowed > 0 ? rem : 0,
          unit: freshProd.unit || quickUnit || '1 Box',
          issue: maxAllowed <= 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
        },
      ]);
      return;
    }

    const q = parseFloat(qtyVal);

    if (mode === 'ESTIMATE' || isWholesale) {
      // Missing or invalid quantity / case entered (less than or equal to 0, or empty)
      if (!qtyVal || isNaN(q) || q <= 0) {
        showQuantityWarningDialog([
          {
            name: freshProd.name,
            requestedQty: qtyVal || '0',
            unit: freshProd.unit || quickUnit || unitDefault,
            issue: 'MISSING_QTY',
          },
        ]);
        return;
      }
    }

    const rateVal = getRateForType(freshProd, rateType, Boolean(activeMap));
    const validQ = isNaN(q) || q <= 0 ? 1 : q;
    const wholesalePcsInCase = Math.max(
      0,
      parseFloat(quickPcsInCase) || (freshProd.pcs && freshProd.pcs > 0 ? Number(freshProd.pcs) : 1)
    );
    const wholesalePcsVal =
      quickPcsValue.trim() !== '' && !isNaN(parseFloat(quickPcsValue))
        ? Math.max(0, parseFloat(quickPcsValue))
        : rateVal;
    const effectiveRowRate = isWholesale ? wholesalePcsVal : rateVal;
    const computedPcs = isWholesale
      ? String(wholesalePcsInCase)
      : freshProd.pcs
      ? String(Number(freshProd.pcs) * validQ)
      : '0';
    const computedAmount = isWholesale
      ? String(Math.round(validQ * wholesalePcsInCase * wholesalePcsVal))
      : String(Math.round(validQ * rateVal));
    const codeVal = freshProd.slNo !== undefined && freshProd.slNo !== null && String(freshProd.slNo) !== ''
      ? String(freshProd.slNo)
      : String(freshProd.sku || (freshProd as any).code || '');
    const codeClean = codeVal.trim().toLowerCase();
    const nameClean = freshProd.name.trim().toLowerCase();

    // Check stock availability including any existing quantity already in productRows
    if (mode !== 'QUOTATION') {
      const existingRow = productRows.find((r) => {
        const rName = (r.particular || '').trim().toLowerCase();
        if (!rName) return false;
        const rCode = (r.code || '').trim().toLowerCase();
        return rName === nameClean || (codeClean !== '' && rCode !== '' && rCode === codeClean);
      });
      const alreadyOnBill = existingRow ? parseFloat(existingRow.quantity) || 0 : 0;
      const maxAllowed = getMaxAllowedStock(freshProd);
      if (alreadyOnBill + validQ > maxAllowed) {
        showQuantityWarningDialog([
          {
            productId: freshProd.id,
            slNo: freshProd.slNo,
            name: freshProd.name,
            requestedQty: alreadyOnBill + validQ,
            availableStock: maxAllowed,
            unit: freshProd.unit || quickUnit || unitDefault,
            issue: 'INSUFFICIENT_STOCK',
          },
        ]);
        return;
      }
    }

    const newRow: ProductRowItem = {
      id: String(Date.now()),
      code: codeVal,
      particular: freshProd.name,
      pktUnit: freshProd.unit || quickUnit || '1 Box',
      pcs: computedPcs,
      rate: String(effectiveRowRate),
      quantity: String(validQ),
      amount: computedAmount,
    };

    setProductRows((prev) => {
      const existingIdx = prev.findIndex((r) => {
        const rName = (r.particular || '').trim().toLowerCase();
        if (!rName) return false;
        const rCode = (r.code || '').trim().toLowerCase();
        return rName === nameClean || (codeClean !== '' && rCode !== '' && rCode === codeClean);
      });

      if (existingIdx !== -1) {
        return prev.map((r, idx) => {
          if (idx !== existingIdx) return r;
          const prevQ = parseFloat(r.quantity) || 0;
          const newQ = prevQ + validQ;
          if (isWholesale) {
            const effPcsInCase = wholesalePcsInCase > 0 ? wholesalePcsInCase : (parseFloat(r.pcs || '1') || 1);
            const effPcsVal = wholesalePcsVal > 0 ? wholesalePcsVal : (parseFloat(r.rate) || 0);
            return {
              ...r,
              quantity: String(newQ),
              pcs: String(effPcsInCase),
              rate: String(effPcsVal),
              amount: String(Math.round(newQ * effPcsInCase * effPcsVal)),
            };
          }
          const prevPcs = parseFloat(r.pcs || '0') || 0;
          const addPcs = parseFloat(computedPcs) || 0;
          const prevRate = parseFloat(r.rate);
          const effectiveRate = !isNaN(prevRate) && prevRate > 0 ? prevRate : rateVal;
          return {
            ...r,
            quantity: String(newQ),
            pcs: String(prevPcs + addPcs),
            rate: String(effectiveRate),
            amount: String(Math.round(newQ * effectiveRate)),
          };
        });
      }

      if (prev.length === 1 && !prev[0].particular.trim() && (prev[0].amount === '0' || !prev[0].amount)) {
        return [newRow];
      }
      return [...prev, newRow];
    });
    setSelectedCatalogProduct(null);
    setQuickCode('');
    setQuickQty('1');
    setQuickPcsInCase('');
    setQuickPcsValue('');
    setTimeout(() => {
      codeInputRef.current?.focus();
    }, 50);
  };

  // Code field auto-fill & Enter handler
  const handleQuickCodeChange = (val: string) => {
    setQuickCode(val);
    const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
    const match = findProductByCode(val, currentOptions);
    if (match) {
      setSelectedCatalogProduct(match);
      if (match.unit) setQuickUnit(match.unit);
      if (isWholesale) {
        setQuickPcsInCase(match.pcs && match.pcs > 0 ? String(match.pcs) : '1');
        setQuickPcsValue(String(getRateForType(match, rateType, Boolean(selectedPriceMapRef.current))));
      }
    } else {
      setSelectedCatalogProduct(null);
      if (isWholesale) {
        setQuickPcsInCase('');
        setQuickPcsValue('');
      }
    }
  };

  const handleQuickCodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
      const match = findProductByCode(quickCode, currentOptions) || selectedCatalogProduct;
      if (match) {
        setSelectedCatalogProduct(match);
        if (match.unit) setQuickUnit(match.unit);
        if (isWholesale) {
          setQuickPcsInCase(match.pcs && match.pcs > 0 ? String(match.pcs) : '1');
          setQuickPcsValue(String(getRateForType(match, rateType, Boolean(selectedPriceMapRef.current))));
        }
        // Move focus directly to Quantity / No. of Cases field and select its value for rapid typing
        qtyInputRef.current?.focus();
        qtyInputRef.current?.select();
      }
    }
  };

  const handleQuickQtyKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (isWholesale) {
        pcsInCaseInputRef.current?.focus();
        pcsInCaseInputRef.current?.select();
        return;
      }
      const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
      const prod = selectedCatalogProduct || findProductByCode(quickCode, currentOptions);
      if (prod) {
        handleAddProductFromBar(prod, quickQty);
      }
    }
  };

  // Execute Save Quotation / Bill
  const executeSaveBill = async () => {
    if (!customerName.trim()) {
      setSnackbarMessage('Please enter or select Customer Name.');
      setSnackbarOpen(true);
      return;
    }

    if (isWholesale && !wholesaleCustomerId) {
      setSnackbarMessage('Please select a Wholesale Customer from Master (or click "+ Add Customer").');
      setSnackbarOpen(true);
      return;
    }

    const mobileErr = validateMobileNumber(customerMobile);
    if (mobileErr) {
      setSnackbarMessage(mobileErr);
      setSnackbarOpen(true);
      return;
    }

    if (isWholesale) {
      const cleanGst = customerGst.trim().toUpperCase();
      if (cleanGst && !/^[A-Z0-9]{15}$/.test(cleanGst)) {
        setSnackbarMessage('GST Number must be exactly 15 alphanumeric characters.');
        setSnackbarOpen(true);
        return;
      }
    }

    // Validate bill date matches selected year
    if (!validateDateMatchesYear(billDate, selectedYear)) {
      setSnackbarMessage(`Bill date (${billDate}) does not belong to the selected year ${selectedYear}. Please select a date from ${selectedYear}.`);
      setSnackbarOpen(true);
      return;
    }

    const validRows = productRows.filter((r) => r.particular.trim() !== '');
    if (validRows.length === 0) {
      setSnackbarMessage('Please add at least one product item.');
      setSnackbarOpen(true);
      return;
    }

    // In Estimate / Wholesale mode, validate product quantities / cases and stock
    if (mode === 'ESTIMATE' || isWholesale) {
      const problematic = validateEstimateQuantities(productRows);
      if (problematic.length > 0) {
        showQuantityWarningDialog(problematic);
        return;
      }
    }

    setSavingBill(true);
    try {
      const totalCaseCount = validRows.reduce((sum, r) => sum + (parseFloat(r.quantity) || 0), 0);
      const modulePrintCfg = !isQuotation ? getModulePrintSettings(isWholesale ? 'wholesale' : 'estimate') : null;
      const enteredPaidAmt = Math.max(0, parseFloat(paidAmount) || 0);
      const resolvedStatus: 'PAID' | 'PARTIAL' | 'UNPAID' =
        enteredPaidAmt >= netPayment && netPayment > 0
          ? 'PAID'
          : enteredPaidAmt > 0
          ? 'PARTIAL'
          : 'UNPAID';
      const payload = {
        customerName: customerName.trim(),
        ...(isWholesale
          ? {
              wholesaleCustomerId: wholesaleCustomerId || undefined,
              customerCompanyName: customerCompanyName.trim(),
              customerState: customerState.trim(),
              customerCity: customerCity.trim(),
            }
          : {}),
        agent: agent.trim(),
        customerPhone: customerMobile.trim(),
        customerAddress: customerAddress.trim(),
        customerGst: customerGst.trim(),
        companyName: (modulePrintCfg?.companyName?.trim()) || companyName || storeSettings.companyName || 'THULASI CRACKERS',
        billNo: billNo || (isWholesale ? 'WH-001' : '1001'),
        date: billDate,
        rateType: rateType,
        year: selectedYear,
        caseCount: String(totalCaseCount),
        discount: String(discountAmount),
        packing: String(packingAmount),
        transport: '0',
        applyGst: Boolean(applyGst && !isQuotation),
        tax: applyGst && !isQuotation ? wholesaleGst.totalTax.toFixed(2) : '0',
        ...(applyGst && !isQuotation
          ? {
              taxType,
              taxPercent,
              gstRate: taxPercent,
              cgstPercent: wholesaleGst.cgstPct,
              cgstTotal: wholesaleGst.cgstRs,
              sgstPercent: wholesaleGst.sgstPct,
              sgstTotal: wholesaleGst.sgstRs,
              igstPercent: wholesaleGst.igstPct,
              igstTotal: wholesaleGst.igstRs,
              roundOff: wholesaleGst.roundOff,
              subTotal: taxableBase.toFixed(2),
            }
          : isWholesale
          ? {
              taxType,
              taxPercent: '0',
              gstRate: '0',
              cgstPercent: '0',
              cgstTotal: '0.00',
              sgstPercent: '0',
              sgstTotal: '0.00',
              igstPercent: '0',
              igstTotal: '0.00',
              roundOff: wholesaleGst.roundOff,
              subTotal: taxableBase.toFixed(2),
            }
          : {}),
        amount: subtotal.toFixed(2),
        total: netPayment.toFixed(2),
        netAmount: netPayment.toFixed(2),
        paymentMode: isWholesale ? 'CREDIT' : (paymentMode || 'Cash'),
        paymentStatus: resolvedStatus,
        paidAmount: enteredPaidAmt.toFixed(2),
        notes: remarks,
        priceMap: selectedPriceMap,
        billType: isQuotation ? 'QUOTATION' : isWholesale ? 'WHOLESALE' : 'REGULAR',
        products: validRows.map((r) => ({
          code: resolveProductCode(r, productOptionsRef.current, rawProductsRef.current),
          particular: r.particular,
          quantity: r.quantity,
          pcs: r.pcs || '0',
          rate: r.rate,
          pktUnit: r.pktUnit,
          amount: r.amount,
        })),
      };

      const targetEditId = activeEditingBillId;

      if (targetEditId) {
        await ParticularsApi.update(targetEditId, payload);
        setSnackbarMessage(
          isQuotation
            ? 'Quotation updated successfully!'
            : isWholesale
            ? 'Wholesale Bill updated successfully!'
            : 'Estimate / Bill updated successfully!'
        );
      } else {
        await ParticularsApi.create(payload);
        setSnackbarMessage(
          isQuotation
            ? 'Quotation saved successfully! (Not added to sales)'
            : isWholesale
            ? 'Wholesale Bill saved successfully! Added to Sales.'
            : 'Estimate / Bill saved successfully! Added to Sales.'
        );
      }

      // Refresh product options so reduced stock quantities update immediately
      await loadOptions(selectedYear, selectedPriceMapRef.current);

      // Construct bill data and open PDF Preview & Print Modal immediately
      const savedBillData: BillPrintData = {
        billNo: billNo || (isWholesale ? 'WH-001' : '1001'),
        date: billDate,
        rateType: rateType,
        customerName: customerName.trim() || '',
        agent: agent.trim(),
        customerPhone: customerMobile.trim(),
        customerAddress: customerAddress.trim(),
        customerGst: customerGst.trim(),
        companyName: companyName || storeSettings.companyName || 'THULASI CRACKERS',
        companyAddress: storeSettings.address,
        companyCity: storeSettings.city,
        companyPincode: storeSettings.pincode,
        companyState: storeSettings.state,
        companyPhone: storeSettings.phone,
        companyWhatsapp: storeSettings.whatsapp,
        logoUrl: storeSettings.logoUrl,
        caseCount: String(totalCaseCount),
        subtotal: subtotal,
        discount: hasDiscountRs ? `₹${discountAmount}` : discountAmount,
        discountPercent: hasDiscountPercent ? discountPercent : '',
        packing: packingAmount,
        packingCharges: packingAmount,
        packingPercent: hasPackingPercent ? packingPercent : '',
        applyGst: Boolean(applyGst && !isQuotation),
        tax: applyGst && !isQuotation ? wholesaleGst.totalTax.toFixed(2) : '0',
        paidAmount: enteredPaidAmt,
        ...(applyGst && !isQuotation
          ? {
              taxType,
              taxPercent,
              gstRate: taxPercent,
              cgstPercent: wholesaleGst.cgstPct,
              cgstTotal: wholesaleGst.cgstRs,
              sgstPercent: wholesaleGst.sgstPct,
              sgstTotal: wholesaleGst.sgstRs,
              igstPercent: wholesaleGst.igstPct,
              igstTotal: wholesaleGst.igstRs,
              roundOff: wholesaleGst.roundOff,
            }
          : {}),
        total: netPayment,
        priceMap: selectedPriceMap || localStorage.getItem('thulasi_selected_pricemap_name') || '',
        isWholesale,
        invoiceTitle: isQuotation ? 'QUOTATION' : isWholesale ? 'WHOLESALE ESTIMATE' : 'ESTIMATE',
        products: validRows.map((r) => ({
          code: resolveProductCode(r, productOptionsRef.current, rawProductsRef.current),
          particular: r.particular,
          quantity: r.quantity,
          rate: r.rate,
          pktUnit: r.pktUnit,
          content: r.pktUnit || '1',
          amount: r.amount,
        })),
      };

      setSelectedBillForPrint(savedBillData);
      setPrintModalOpen(true);

      // Immediately reset and clear form (including customer) so user is ready for a fresh new bill
      await resetFormForNewBill();

      window.dispatchEvent(new Event('thulasi_bill_saved'));
      if (isWholesale) {
        window.dispatchEvent(new Event('thulasi_wholesale_ledger_updated'));
      }
      setSnackbarOpen(true);
    } catch (err: any) {
      console.error('Failed to save bill:', err);
      setSnackbarMessage(err.message || `Failed to save ${mode === 'QUOTATION' ? 'Quotation' : 'Estimate Bill'}.`);
      setSnackbarOpen(true);
    } finally {
      setSavingBill(false);
    }
  };

  const handleConvertToEstimateDirectly = async () => {
    if (!customerName.trim()) {
      setSnackbarMessage('Please enter or select Customer Name first.');
      setSnackbarOpen(true);
      return;
    }
    const validRows = productRows.filter((r) => r.particular.trim() !== '');
    if (validRows.length === 0) {
      setSnackbarMessage('Please add at least one product item.');
      setSnackbarOpen(true);
      return;
    }

    // Validate quantities and stock before converting to Estimate
    const problematic = validateEstimateQuantities(productRows);
    if (problematic.length > 0) {
      showQuantityWarningDialog(problematic);
      return;
    }

    if (!window.confirm('Convert this Quotation to an official Estimate Bill? It will be added to Sales Register and Account Ledger.')) return;

    setSavingBill(true);
    try {
      const targetEditId = activeEditingBillId;
      if (targetEditId) {
        const id = targetEditId;
        const res = await ParticularsApi.convertToBill(id);
        const converted = res?.data || res;
        setSnackbarMessage(`Quotation converted to Estimate Bill #${converted.billNo || ''} successfully! Added to Sales.`);
        setSnackbarOpen(true);
        if (onEditSuccess) onEditSuccess();
        if (onConvertToEstimate) onConvertToEstimate(converted);
      } else {
        const payload = {
          customerName: customerName.trim(),
          agent: agent.trim(),
          customerPhone: customerMobile.trim(),
          customerAddress: customerAddress.trim(),
          customerGst: customerGst.trim(),
          companyName: companyName || storeSettings.companyName || 'THULASI CRACKERS',
          date: billDate,
          rateType: rateType,
          year: selectedYear,
          discount: String(discountAmount),
          packing: String(packingAmount),
          transport: '0',
          tax: '0',
          amount: subtotal.toFixed(2),
          total: netPayment.toFixed(2),
          paymentMode: paymentMode || 'Cash',
          paymentStatus: paymentMode === 'Cash' || paymentMode === 'UPI' ? 'PAID' : 'UNPAID',
          paidAmount: paymentMode === 'Cash' || paymentMode === 'UPI' ? netPayment.toFixed(2) : '0.00',
          notes: remarks,
          billType: 'REGULAR',
          products: validRows.map((r) => ({
            code: resolveProductCode(r, productOptionsRef.current, rawProductsRef.current),
            particular: r.particular,
            quantity: r.quantity,
            pcs: r.pcs || '0',
            rate: r.rate,
            pktUnit: r.pktUnit,
            amount: r.amount,
          })),
        };
        const res = await ParticularsApi.create(payload);
        const created = res?.data || res;
        setSnackbarMessage(`Saved & converted to Estimate Bill #${created.billNo || ''} successfully! Added to Sales.`);
        setSnackbarOpen(true);
        if (onEditSuccess) onEditSuccess();
        if (onConvertToEstimate) onConvertToEstimate(created);
      }
    } catch (err: any) {
      console.error('Failed to convert quotation to bill:', err);
      setSnackbarMessage(err.message || 'Failed to convert to Estimate Bill.');
      setSnackbarOpen(true);
    } finally {
      setSavingBill(false);
    }
  };

  const handleSaveBill = async () => {
    // In Estimate / Wholesale mode, validate product quantities / cases and stock before saving
    if (mode === 'ESTIMATE' || isWholesale) {
      const validRows = productRows.filter((r) => r.particular.trim() !== '');
      if (validRows.length === 0) {
        setSnackbarMessage('Please add at least one product item.');
        setSnackbarOpen(true);
        return;
      }
      const problematic = validateEstimateQuantities(productRows);
      if (problematic.length > 0) {
        showQuantityWarningDialog(problematic);
        return;
      }
    }

    const currentSystemYear = new Date().getFullYear();
    const currentSystemYearStr = currentSystemYear.toString();
    const selectedViewYear = getSelectedBillYear();

    if (Number(selectedYear) !== currentSystemYear || (!isEditMode && String(selectedViewYear) !== currentSystemYearStr)) {
      triggerYearRestrictionDialog({
        selectedYear: String(selectedYear || selectedViewYear),
        currentSystemYear: currentSystemYearStr,
        onProceed: () => executeSaveBill(),
      });
      return;
    }
    executeSaveBill();
  };

  // Direct Print / PDF Handler (Ensures bill is saved then previewed)
  const handlePrint = () => {
    const validRows = productRows.filter((r) => r.particular.trim() !== '');
    const enteredPaidAmt = Math.max(0, parseFloat(paidAmount) || 0);
    const billData: BillPrintData = {
      billNo: billNo || '1001',
      date: billDate,
      rateType: rateType,
      customerName: customerName || '',
      agent: agent.trim(),
      customerPhone: customerMobile,
      customerAddress: customerAddress,
      customerGst: customerGst,
      companyName: companyName || storeSettings.companyName || 'THULASI CRACKERS',
      companyAddress: storeSettings.address,
      companyCity: storeSettings.city,
      companyPincode: storeSettings.pincode,
      companyState: storeSettings.state,
      companyPhone: storeSettings.phone,
      companyWhatsapp: storeSettings.whatsapp,
      logoUrl: storeSettings.logoUrl,
      subtotal: subtotal,
      discount: hasDiscountRs ? `₹${discountAmount}` : discountAmount,
      discountPercent: hasDiscountPercent ? discountPercent : '',
      packing: packingAmount,
      packingCharges: packingAmount,
      packingPercent: hasPackingPercent ? packingPercent : '',
      applyGst: Boolean(applyGst && !isQuotation),
      tax: applyGst && !isQuotation ? wholesaleGst.totalTax.toFixed(2) : '0',
      paidAmount: enteredPaidAmt,
      ...(applyGst && !isQuotation
        ? {
            taxType,
            taxPercent,
            gstRate: taxPercent,
            cgstPercent: wholesaleGst.cgstPct,
            cgstTotal: wholesaleGst.cgstRs,
            sgstPercent: wholesaleGst.sgstPct,
            sgstTotal: wholesaleGst.sgstRs,
            igstPercent: wholesaleGst.igstPct,
            igstTotal: wholesaleGst.igstRs,
            roundOff: wholesaleGst.roundOff,
          }
        : {}),
      total: netPayment,
      priceMap: selectedPriceMap || localStorage.getItem('thulasi_selected_pricemap_name') || '',
      isWholesale,
      invoiceTitle: isQuotation ? 'QUOTATION' : isWholesale ? 'WHOLESALE ESTIMATE' : 'ESTIMATE',
      products: validRows.map((r) => ({
        code: resolveProductCode(r, productOptionsRef.current, rawProductsRef.current),
        particular: r.particular,
        quantity: r.quantity,
        rate: r.rate,
        pktUnit: r.pktUnit,
        content: r.pktUnit || '1',
        amount: r.amount,
      })),
    };

    setSelectedBillForPrint(billData);
    setPrintModalOpen(true);
  };

  // Helper to completely clear the form and reset draft session for a fresh new bill
  const resetFormForNewBill = async (overrideNextBillNo?: string) => {
    wholesaleCustomerIdRef.current = '';
    setHasClearedEditProp(true);
    setActiveEditingBillId(null);
    setCustomerName('');
    setWholesaleCustomerId('');
    setSelectedWholesaleCustomer(null);
    setCustomerCompanyName('');
    setCustomerState('');
    setCustomerCity('');
    setAgent('');
    setCustomerMobile('');
    setCustomerAddress('');
    setCustomerGst('');
    setCustomerNo('');
    setSelectedCustomer(null);
    setCustomerHistoryInfo(null);
    setQuickCode('');
    setSelectedCatalogProduct(null);
    setQuickUnit(unitDefault);
    setQuickQty('1');
    setQuickPcsInCase('');
    setQuickPcsValue('');
    setProductRows([]);
    setRateType('Befor Rate');
    setDiscountRs('0');
    setDiscountPercent('0');
    setPackingRs('');
    setPackingPercent('');
    setTaxType('IGST');
    setTaxPercent('18');
    setApplyGst(false);
    setApplyCharges(true);
    setPaidAmount('');
    setRemarks('');
    setPaymentMode('Cash');
    setBillDate(getInitialDateStr());
    const freshMap = localStorage.getItem('thulasi_selected_pricemap_name') || selectedPriceMapRef.current;
    if (freshMap && freshMap !== selectedPriceMapRef.current) {
      setSelectedPriceMap(freshMap);
      selectedPriceMapRef.current = freshMap;
      if (rawProductsRef.current.length > 0 && priceMapsRef.current.length > 0) {
        const rebuilt = buildProductOptions(rawProductsRef.current, priceMapsRef.current, freshMap);
        setProductOptions(rebuilt);
        productOptionsRef.current = rebuilt;
      }
    }

    // Synchronously clear active draft session in localStorage before async billNo fetch
    if (activeSessionId) {
      setSessions((prev) => {
        const updated = prev.map((s) => {
          if (s.id === activeSessionId) {
            const idx = prev.findIndex((item) => item.id === activeSessionId);
            return {
              ...s,
              title: `${sessionLabelPrefix} ${idx >= 0 ? idx + 1 : 1}`,
              customerNo: '',
              billDate: getInitialDateStr(),
              rateType: 'Befor Rate',
              customerGst: '',
              customerName: '',
              wholesaleCustomerId: '',
              customerCompanyName: '',
              customerState: '',
              customerCity: '',
              agent: '',
              customerMobile: '',
              customerAddress: '',
              companyName: storeSettings.companyName || 'Thulasi Crackers',
              productRows: [],
              discountPercent: '0',
              discountRs: '0',
              packingRs: '',
              packingPercent: '',
              taxType: 'IGST' as const,
              taxPercent: '18',
              applyCharges: true,
              applyGst: false,
              paidAmount: '',
              remarks: '',
              paymentMode: 'Cash',
              lastUpdated: Date.now(),
              isEdit: false,
              editingBillId: undefined,
            };
          }
          return s;
        });
        saveParticularSessions(mode, updated, activeSessionId);
        return updated;
      });
    }

    let nextNum = overrideNextBillNo;
    if (!nextNum) {
      try {
        const billNoType = mode === 'QUOTATION' ? 'QUOTATION' : isWholesale ? 'WHOLESALE' : 'REGULAR';
        const nextRes = await ParticularsApi.getNextBillNo(billNoType, selectedYear);
        if (nextRes?.nextBillNo) nextNum = nextRes.nextBillNo;
      } catch (err) {
        console.warn('Could not fetch next bill no:', err);
      }
    }
    const freshBillNo = nextNum || (isWholesale ? 'WH-001' : '1001');
    setBillNo(freshBillNo);
    activeSessionAssignedBillNoRef.current = freshBillNo;

    // Update billNo in active session
    if (activeSessionId) {
      setSessions((prev) => {
        const updated = prev.map((s) => {
          if (s.id === activeSessionId) {
            return {
              ...s,
              billNo: freshBillNo,
              assignedBillNo: freshBillNo,
            };
          }
          return s;
        });
        saveParticularSessions(mode, updated, activeSessionId);
        return updated;
      });
    }

    setTimeout(() => {
      codeInputRef.current?.focus();
    }, 100);
  };

  // Reset / Exit Form
  const handleExitReset = () => {
    resetFormForNewBill();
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
      const skuStr = p.sku ? String(p.sku).trim().toLowerCase() : '';
      const matchSlNo = slStr ? (slStr.startsWith(cleanTerm) || (digits ? slStr.startsWith(digits) : false)) : false;
      const matchSku = skuStr ? skuStr.startsWith(cleanTerm) : false;
      const matchCat = p.category ? p.category.toLowerCase().trim().startsWith(term) : false;
      return matchName || matchSku || matchSlNo || matchCat;
    });
  }, [productOptions, catalogSearchTerm]);

  // Generate visual empty filler rows to mirror the classic ERP look in the screenshot
  const minRowsDisplay = 12;
  const emptyRowsCount = Math.max(0, minRowsDisplay - productRows.length);

  return (
    <Box sx={{ width: '100%', p: { xs: 1, sm: 1.5 }, bgcolor: '#D9E4F2', minHeight: 'calc(100vh - 70px)' }}>
      {/* Outer Window / Card */}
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
        {/* Window Title Header Bar: "Customer Factory" */}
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
          {/* Window Icon + Title */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap', minWidth: 0 }}>
            <HubRoundedIcon sx={{ fontSize: 18, color: isQuotation ? '#D97706' : isWholesale ? '#7C3AED' : '#0284C7', flexShrink: 0 }} />
            <Typography
              sx={{
                fontSize: '13px',
                fontWeight: 700,
                color: '#0F172A',
                letterSpacing: '0.01em',
              }}
            >
              {isQuotation
                ? 'Customer Factory (Sample Quotation)'
                : isWholesale
                ? 'Customer Factory (Wholesale / Bill Entry)'
                : 'Customer Factory (Estimate / Bill Entry)'}
            </Typography>
            <Typography
              sx={{
                fontSize: '11px',
                fontWeight: 600,
                color: isQuotation ? '#92400E' : isWholesale ? '#6D28D9' : '#047857',
                bgcolor: isQuotation ? '#FEF3C7' : isWholesale ? '#F3E8FF' : '#ECFDF5',
                px: 1,
                py: 0.2,
                borderRadius: '3px',
                border: `1px solid ${isQuotation ? '#FDE68A' : isWholesale ? '#DDD6FE' : '#A7F3D0'}`,
              }}
            >
              {isQuotation
                ? 'Sample Only - No Sales Impact'
                : isWholesale
                ? 'Wholesale Entry (Case) - Adds to Sales'
                : 'Official Entry - Adds to Sales'}
            </Typography>
          </Box>

          {/* Top-right Actions: History Toggle + Per-Module Print Settings */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
            <Button
              size="small"
              onClick={() => {
                const nextTab = activeSubTab === 'create' ? 'history' : 'create';
                setActiveSubTab(nextTab);
                if (nextTab === 'history') fetchBillHistory(selectedYear);
              }}
              startIcon={
                activeSubTab === 'create' ? (
                  <HistoryRoundedIcon sx={{ fontSize: 14 }} />
                ) : (
                  <ArrowBackRoundedIcon sx={{ fontSize: 14 }} />
                )
              }
              sx={{
                height: '26px',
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
              {activeSubTab === 'create'
                ? `History (${historyList.length})`
                : isWholesale
                ? 'Wholesale Form'
                : isQuotation
                ? 'Quotation Form'
                : 'Estimate Form'}
            </Button>

            {!isQuotation && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<SettingsRoundedIcon sx={{ fontSize: 15 }} />}
                onClick={handleOpenModuleSettings}
                sx={{
                  height: '26px',
                  px: 1.2,
                  bgcolor: '#FFFFFF',
                  borderColor: isWholesale ? '#7C3AED' : '#047857',
                  color: isWholesale ? '#6D28D9' : '#047857',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  textTransform: 'none',
                  borderRadius: '3px',
                  '&:hover': {
                    bgcolor: isWholesale ? '#F3E8FF' : '#ECFDF5',
                    borderColor: isWholesale ? '#5B21B6' : '#065F46',
                  },
                }}
              >
                Settings
              </Button>
            )}
          </Box>
        </Box>

        {/* Inner Form vs History Content */}
        {activeSubTab === 'create' ? (
        <Box sx={{ p: { xs: 1, sm: 1.5 }, bgcolor: '#F0F5FA' }}>
          {/* ========================================================= */}
          {/* BILLING SESSIONS / MULTI-BILL DRAFT TABS BAR */}
          {/* ========================================================= */}
          {!isEditMode && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.8,
                mb: 1.2,
                overflowX: 'auto',
                pb: 0.5,
                borderBottom: '1px solid #CBD5E1',
              }}
            >
              <Typography sx={{ fontSize: '11.5px', fontWeight: 800, color: '#475569', whiteSpace: 'nowrap', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <ReceiptLongRoundedIcon sx={{ fontSize: 16, color: '#1E40AF' }} />
                Active Sessions:
              </Typography>

              {sessions.map((sess, idx) => {
                const isActive = sess.id === activeSessionId;
                const rowCount = Array.isArray(sess.productRows) ? sess.productRows.filter(r => r.particular && r.particular.trim()).length : 0;
                const displayName = sess.customerName && sess.customerName.trim() ? sess.customerName.trim() : `${sessionLabelPrefix} ${idx + 1}`;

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
                    {(sess.editingBillId || sess.isEdit) && (
                      <span
                        style={{
                          fontSize: '9px',
                          padding: '1px 5px',
                          borderRadius: '3px',
                          backgroundColor: isActive ? '#F59E0B' : '#FEF3C7',
                          color: isActive ? '#FFFFFF' : '#92400E',
                          fontWeight: 700,
                          letterSpacing: '0.3px',
                        }}
                      >
                        EDIT
                      </span>
                    )}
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
                onClick={handleCreateNewSession}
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
                + New {sessionLabelPrefix} Session
              </Button>
            </Box>
          )}

          {/* ========================================================= */}
          {/* TOP SECTION: 4 FIELDSET PANELS (Customer Info, Selection, New Customer, Address) */}
          {/* ========================================================= */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                md: '260px 1fr 280px 240px',
              },
              gap: 1,
              mb: 1,
              alignItems: 'stretch',
            }}
          >
            {/* Box 1: Customer Info (Left) */}
            <fieldset className="erp-fieldset">
              <legend className="erp-legend">Customer Info</legend>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6 }}>
                {/* Custmer No */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '75px' }}>
                    Custmer No
                  </Typography>
                  <input
                    type="text"
                    value={customerNo}
                    onChange={(e) => setCustomerNo(e.target.value)}
                    className="erp-input"
                    style={{ width: '120px' }}
                  />
                </Box>

                {/* Date */}
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '75px' }}>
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

                {/* Bill No */}
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.3 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.5 }}>
                    <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '60px' }}>
                      Bill No
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <input
                        type="text"
                        value={billNo}
                        onChange={(e) => setBillNo(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleBillNoLookup(billNo);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            const currentSession = sessions.find((s) => s.id === activeSessionId);
                            const revert = currentSession?.assignedBillNo || activeSessionAssignedBillNoRef.current || billNo;
                            setBillNo(revert);
                          }
                        }}
                        placeholder="Auto"
                        className="erp-input"
                        style={{
                          width: '100px',
                          borderColor: activeEditingBillId ? '#D97706' : undefined,
                          backgroundColor: activeEditingBillId ? '#FFFBEB' : undefined,
                        }}
                        title="Enter old bill no and press Enter or search button to load"
                      />
                      <IconButton
                        size="small"
                        onClick={() => handleBillNoLookup(billNo)}
                        disabled={searchingBillNo || !billNo.trim()}
                        title="Search & load bill"
                        sx={{
                          p: '3px',
                          bgcolor: '#EFF6FF',
                          border: '1px solid #BFDBFE',
                          borderRadius: '3px',
                          color: '#1D4ED8',
                          '&:hover': { bgcolor: '#DBEAFE' },
                        }}
                      >
                        {searchingBillNo ? <CircularProgress size={13} color="inherit" /> : <SearchRoundedIcon sx={{ fontSize: 15 }} />}
                      </IconButton>
                    </Box>
                  </Box>
                  {activeEditingBillId && (
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 0.5 }}>
                      <span style={{ fontSize: '9.5px', color: '#B45309', fontWeight: 700 }}>
                        ● Editing Existing {mode === 'QUOTATION' ? 'Quotation' : 'Bill'}
                      </span>
                      <span
                        onClick={() => {
                          setActiveEditingBillId(null);
                          const billNoType = mode === 'QUOTATION' ? 'QUOTATION' : isWholesale ? 'WHOLESALE' : 'REGULAR';
                          ParticularsApi.getNextBillNo(billNoType, selectedYear)
                            .then((res) => { if (res?.nextBillNo) setBillNo(res.nextBillNo); })
                            .catch(() => {});
                          setSnackbarMessage('Switched back to new bill creation.');
                          setSnackbarOpen(true);
                        }}
                        style={{ fontSize: '9.5px', color: '#2563EB', textDecoration: 'underline', cursor: 'pointer', fontWeight: 600 }}
                      >
                        New Bill
                      </span>
                    </Box>
                  )}
                </Box>

              </Box>
            </fieldset>

            {/* Box 2 & 3 & 4: Wholesale Customer Master Auto-Fill (WHOLESALE ONLY) OR Existing Retail Customer Panels */}
            {isWholesale ? (
              <>
                {/* Box 2 (Wholesale): Searchable Wholesale Customer Selector + Outstanding Balance + Quick Add */}
                <fieldset className="erp-fieldset" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '8px' }}>
                  <legend className="erp-legend">Wholesale Customer Master</legend>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                    <Autocomplete
                      size="small"
                      fullWidth
                      options={wholesaleCustomers}
                      value={selectedWholesaleCustomer}
                      onChange={(_, val) => applyWholesaleCustomerSelection(val)}
                      filterOptions={(opts, state) => {
                        const q = state.inputValue.toLowerCase().trim();
                        if (!q) return opts;
                        return opts.filter(
                          (o) =>
                            (o.customerName || '').toLowerCase().includes(q) ||
                            (o.companyName || '').toLowerCase().includes(q) ||
                            (o.mobileNumber || '').toLowerCase().includes(q)
                        );
                      }}
                      getOptionLabel={(opt) =>
                        `${opt.customerName || opt.companyName || opt.idCode || 'Customer'}${opt.customerName && opt.companyName ? ` (${opt.companyName})` : ''}${opt.mobileNumber ? ` - ${opt.mobileNumber}` : ''}`
                      }
                      renderOption={(props, opt) => {
                        const meta = getBalanceMeta(opt.outstandingBalance);
                        return (
                          <li {...props} key={opt._id}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 1 }}>
                              <Box>
                                <Typography sx={{ fontSize: '12px', fontWeight: 700 }}>
                                  {opt.customerName || opt.companyName || opt.idCode || 'Customer'}
                                </Typography>
                                <Typography sx={{ fontSize: '10.5px', color: '#64748B' }}>
                                  {[opt.companyName, opt.mobileNumber, opt.city].filter(Boolean).join(' • ') || opt.idCode}
                                </Typography>
                              </Box>
                              <Chip
                                size="small"
                                label={meta.label}
                                sx={{
                                  bgcolor: meta.bgColor,
                                  color: meta.textColor,
                                  border: `1px solid ${meta.borderColor}`,
                                  fontWeight: 700,
                                  fontSize: '10.5px',
                                  height: '20px',
                                }}
                              />
                            </Box>
                          </li>
                        );
                      }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          placeholder="Search by customer, company or mobile..."
                          sx={{
                            '& .MuiOutlinedInput-root': {
                              height: '30px',
                              fontSize: '12px',
                              padding: '0 4px',
                              bgcolor: '#FFFFFF',
                            },
                          }}
                        />
                      )}
                    />
                    <Button
                      size="small"
                      variant="contained"
                      onClick={() => setWholesaleCustomerModalOpen(true)}
                      startIcon={<AddRoundedIcon sx={{ fontSize: 14 }} />}
                      sx={{
                        height: '30px',
                        px: 1.2,
                        bgcolor: '#1E3A8A',
                        color: '#FFFFFF',
                        fontSize: '11px',
                        fontWeight: 700,
                        textTransform: 'none',
                        whiteSpace: 'nowrap',
                        '&:hover': { bgcolor: '#1E40AF' },
                      }}
                    >
                      Add Customer
                    </Button>
                  </Box>

                  {/* Current Outstanding Balance Display */}
                  {selectedWholesaleCustomer ? (
                    (() => {
                      const balMeta = getBalanceMeta(selectedWholesaleCustomer.outstandingBalance);
                      return (
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            px: 1,
                            py: 0.5,
                            borderRadius: '3px',
                            bgcolor: balMeta.bgColor,
                            border: `1px solid ${balMeta.borderColor}`,
                          }}
                        >
                          <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#334155' }}>
                            Current Outstanding Balance:
                          </Typography>
                          <Typography sx={{ fontSize: '12.5px', fontWeight: 900, color: balMeta.textColor }}>
                            {balMeta.label}
                          </Typography>
                        </Box>
                      );
                    })()
                  ) : (
                    <Typography sx={{ fontSize: '11px', color: '#64748B', fontStyle: 'italic' }}>
                      Select a wholesale customer to auto-fill details & post Debit to their ledger.
                    </Typography>
                  )}
                </fieldset>

                {/* Box 3 (Wholesale): Auto-Populated Customer Details */}
                <fieldset className="erp-fieldset">
                  <legend className="erp-legend">Customer & Tax Info</legend>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '68px' }}>
                        Name
                      </Typography>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '68px' }}>
                        Company
                      </Typography>
                      <input
                        type="text"
                        value={customerCompanyName}
                        onChange={(e) => setCustomerCompanyName(e.target.value)}
                        placeholder="Company name..."
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '68px' }}>
                        Mobile No
                      </Typography>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={customerMobile}
                        onChange={(e) =>
                          setCustomerMobile(e.target.value.replace(/\D/g, '').slice(0, 10))
                        }
                        placeholder="10 digits..."
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '68px' }}>
                        GSTIN
                      </Typography>
                      <input
                        type="text"
                        maxLength={15}
                        value={customerGst}
                        onChange={(e) =>
                          setCustomerGst(
                            e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15)
                          )
                        }
                        placeholder="15 alphanumeric chars..."
                        className="erp-input"
                        style={{ flex: 1, textTransform: 'uppercase' }}
                      />
                    </Box>
                  </Box>
                </fieldset>

                {/* Box 4 (Wholesale): Billing Address & State */}
                <fieldset className="erp-fieldset">
                  <legend className="erp-legend">Address & State</legend>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6 }}>
                    <textarea
                      rows={2}
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder="Billing address..."
                      className="erp-input"
                      style={{ width: '100%', resize: 'none', fontSize: '11.5px' }}
                    />
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                      <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#0F172A', minWidth: '38px' }}>
                        State
                      </Typography>
                      <input
                        type="text"
                        value={customerState}
                        onChange={(e) => setCustomerState(e.target.value)}
                        placeholder="State..."
                        className="erp-input"
                        style={{ flex: 1 }}
                      />
                    </Box>
                  </Box>
                </fieldset>
              </>
            ) : (
              <>
            {/* Box 2: Customer Selection (Middle) with bold blue OR */}
            <fieldset className="erp-fieldset" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <legend className="erp-legend">Customer Info</legend>
              <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', whiteSpace: 'nowrap' }}>
                  Customer
                </Typography>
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
                      placeholder="Select / Search Customer..."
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

              {/* Bold Blue OR Label in center */}
              <Typography
                sx={{
                  fontWeight: 900,
                  fontSize: '14px',
                  color: '#1E40AF',
                  px: 1,
                  userSelect: 'none',
                }}
              >
                OR
              </Typography>
            </fieldset>

            {/* Box 3: New Customer Form */}
            <fieldset className="erp-fieldset">
              <legend className="erp-legend">New Customer</legend>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.8 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '65px' }}>
                    Name
                  </Typography>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="erp-input"
                    style={{ flex: 1 }}
                  />
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '65px' }}>
                    Agent
                  </Typography>
                  <input
                    type="text"
                    value={agent}
                    onChange={(e) => setAgent(e.target.value)}
                    placeholder="Agent name..."
                    className="erp-input"
                    style={{ flex: 1 }}
                  />
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#0F172A', minWidth: '65px' }}>
                    Mobile No
                  </Typography>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10 digits..."
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(sanitizeMobileInput(e.target.value))}
                    className="erp-input"
                    style={{ flex: 1 }}
                  />
                </Box>
              </Box>
            </fieldset>

            {/* Box 4: Address Field */}
            <fieldset className="erp-fieldset">
              <legend className="erp-legend">Address</legend>
              <textarea
                rows={3}
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Enter customer address..."
                className="erp-input"
                style={{
                  width: '100%',
                  height: 'calc(100% - 6px)',
                  resize: 'none',
                  fontSize: '12px',
                }}
              />
            </fieldset>
              </>
            )}
          </Box>

          {/* ========================================================= */}
          {/* PRODUCT SELECTION BAR: Price Map | Code [...] Select Product A/cy */}
          {/* ========================================================= */}
          <Box sx={{ mb: 1 }}>
            <Typography
              sx={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                mb: 0.4,
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              }}
            >
              <span>Price Map - Product</span>
              {selectedPriceMap && (
                <span
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: '#1E40AF',
                    backgroundColor: '#EFF6FF',
                    padding: '1px 8px',
                    borderRadius: '10px',
                    border: '1px solid #BFDBFE',
                  }}
                >
                  Active Price Map: {selectedPriceMap}
                </span>
              )}
            </Typography>

            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                bgcolor: '#FFFFFF',
                border: '1px solid #B0C4DE',
                borderRadius: '4px',
                p: 0.8,
                flexWrap: 'wrap',
              }}
            >
              {/* Price Map Selector */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap' }}>
                  Price Map
                </Typography>
                <select
                  value={selectedPriceMap}
                  onChange={(e) => handlePriceMapChange(e.target.value)}
                  className="erp-input"
                  style={{
                    height: '26px',
                    fontSize: '12px',
                    fontWeight: selectedPriceMap ? 700 : 500,
                    color: selectedPriceMap ? '#1E40AF' : '#475569',
                    backgroundColor: selectedPriceMap ? '#EFF6FF' : '#FFFFFF',
                    borderColor: selectedPriceMap ? '#1E40AF' : '#94A3B8',
                    minWidth: '155px',
                    cursor: 'pointer',
                  }}
                >
                  <option value="">--Select Price Map--</option>
                  {priceMapOptions.map((mapName) => (
                    <option key={mapName} value={mapName}>
                      {mapName}
                    </option>
                  ))}
                </select>
              </Box>

              {/* Code */}
              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', ml: 0.5 }}>
                Code
              </Typography>
              <input
                ref={codeInputRef}
                type="text"
                value={quickCode}
                onChange={(e) => handleQuickCodeChange(e.target.value)}
                onKeyDown={handleQuickCodeKeyDown}
                placeholder="Code / No"
                className="erp-input"
                style={{ width: '85px', textAlign: 'center', fontWeight: 700, color: '#1E40AF' }}
                title="Enter S.No / Code to auto-fill product (Press Enter to jump to Quantity)"
              />

              {/* Product Dropdown */}
              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', ml: 1 }}>
                Product
              </Typography>
            <Autocomplete
              size="small"
              sx={{ flex: 1, minWidth: '220px' }}
              options={productOptions}
              getOptionLabel={(opt) => {
                const isOut = isOptionOutOfStock(opt);
                return `${opt.name} - ₹${getRateForType(opt, rateType, Boolean(selectedPriceMap))}${isOut ? ' [OUT OF STOCK - ADD QTY]' : ''}`;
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
                      {opt.name} - ₹{getRateForType(opt, rateType, Boolean(selectedPriceMap))}
                    </span>
                    {isOut && (
                      <span style={{ fontSize: '10px', color: '#B91C1C', fontWeight: 800, backgroundColor: '#FEE2E2', border: '1px solid #FCA5A5', padding: '1px 6px', borderRadius: '3px', marginLeft: '6px' }}>
                        OUT OF STOCK • + ADD QTY
                      </span>
                    )}
                  </li>
                );
              }}
              filterOptions={(options, state) => {
                const input = state.inputValue.toLowerCase().trim();
                if (!input) return options;
                return options.filter((opt) => {
                  const cleanName = opt.name.toLowerCase().trim();
                  const strippedName = cleanName.replace(/^[^a-z0-9]+/i, '');
                  return cleanName.startsWith(input) || strippedName.startsWith(input);
                });
              }}
              value={selectedCatalogProduct}
              onChange={(_, opt) => {
                if (opt && isOptionOutOfStock(opt)) {
                  const rem = getRemainingStock(opt);
                  const maxAllowed = getMaxAllowedStock(opt);
                  showQuantityWarningDialog([
                    {
                      productId: opt.id,
                      slNo: opt.slNo,
                      name: opt.name,
                      requestedQty: quickQty || '1',
                      availableStock: maxAllowed > 0 ? rem : 0,
                      unit: opt.unit || quickUnit || unitDefault,
                      issue: maxAllowed <= 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK',
                    },
                  ]);
                  return;
                }
                setSelectedCatalogProduct(opt);
                if (opt) {
                  if (opt.slNo) setQuickCode(String(opt.slNo));
                  else if (opt.sku) setQuickCode(String(opt.sku));
                  if (opt.unit) setQuickUnit(opt.unit);
                  if (isWholesale) {
                    setQuickPcsInCase(opt.pcs && opt.pcs > 0 ? String(opt.pcs) : '1');
                    setQuickPcsValue(
                      String(getRateForType(opt, rateType, Boolean(selectedPriceMapRef.current)))
                    );
                  }
                  setTimeout(() => {
                    qtyInputRef.current?.focus();
                    qtyInputRef.current?.select();
                  }, 50);
                } else if (isWholesale) {
                  setQuickPcsInCase('');
                  setQuickPcsValue('');
                }
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  placeholder="Select or Search Product by Name..."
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

            {/* A/cy / Content (Retail & Quotation) */}
            {!isWholesale && (
              <>
                <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', ml: 1 }}>
                  A/cy
                </Typography>
                <input
                  type="text"
                  value={quickUnit}
                  onChange={(e) => setQuickUnit(e.target.value)}
                  placeholder="1 Box"
                  className="erp-input"
                  style={{ width: '85px' }}
                />
              </>
            )}

            {/* Quantity / No. of Cases Field */}
            <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#1E40AF', ml: 1 }}>
              {isWholesale ? 'No. of Cases' : 'Qty'}
            </Typography>
            <input
              ref={qtyInputRef}
              type="number"
              min="1"
              value={quickQty}
              onChange={(e) => setQuickQty(e.target.value)}
              onWheel={(e) => (e.target as HTMLElement).blur()}
              onKeyDown={handleQuickQtyKeyDown}
              placeholder={isWholesale ? 'Cases' : 'Qty'}
              className="erp-input"
              style={{
                width: '72px',
                textAlign: 'center',
                fontWeight: 700,
                color: '#0F172A',
                border: '1.5px solid #1E40AF',
                backgroundColor: '#EFF6FF',
              }}
              title={isWholesale ? 'Enter no. of cases and press Enter' : 'Enter quantity and press Enter to add product'}
            />

            {/* Wholesale Only: Total Pcs in Case + Pcs Value */}
            {isWholesale && (
              <>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#1E40AF', ml: 0.5 }}>
                  Total Pcs in Case
                </Typography>
                <input
                  ref={pcsInCaseInputRef}
                  type="number"
                  min="1"
                  value={quickPcsInCase}
                  onChange={(e) => setQuickPcsInCase(e.target.value)}
                  onWheel={(e) => (e.target as HTMLElement).blur()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      pcsValueInputRef.current?.focus();
                      pcsValueInputRef.current?.select();
                    }
                  }}
                  placeholder="Pcs/Case"
                  className="erp-input"
                  style={{
                    width: '80px',
                    textAlign: 'center',
                    fontWeight: 700,
                    color: '#0F172A',
                    border: '1.5px solid #1E40AF',
                    backgroundColor: '#EFF6FF',
                  }}
                  title="Enter total pieces in 1 case and press Enter"
                />

                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#15803D', ml: 0.5 }}>
                  Pcs Value (₹)
                </Typography>
                <input
                  ref={pcsValueInputRef}
                  type="number"
                  min="0"
                  step="0.01"
                  value={quickPcsValue}
                  onChange={(e) => setQuickPcsValue(e.target.value)}
                  onWheel={(e) => (e.target as HTMLElement).blur()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
                      const prod = selectedCatalogProduct || findProductByCode(quickCode, currentOptions);
                      if (prod) {
                        handleAddProductFromBar(prod, quickQty);
                      }
                    }
                  }}
                  placeholder="Pcs Value"
                  className="erp-input"
                  style={{
                    width: '90px',
                    textAlign: 'right',
                    fontWeight: 800,
                    color: '#15803D',
                    border: '1.5px solid #15803D',
                    backgroundColor: '#F0FDF4',
                  }}
                  title="Pcs value from Product Price Map (Press Enter to add product)"
                />
              </>
            )}

            {/* Add / Enter Action Button */}
            <Button
              onClick={() => {
                const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
                const prod = selectedCatalogProduct || findProductByCode(quickCode, currentOptions);
                if (prod) {
                  handleAddProductFromBar(prod, quickQty);
                }
              }}
              disabled={
                !selectedCatalogProduct &&
                !findProductByCode(quickCode, productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions)
              }
              size="small"
              sx={{
                height: '26px',
                bgcolor: Boolean(
                  (selectedCatalogProduct && isOptionOutOfStock(selectedCatalogProduct)) ||
                  (() => {
                    const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
                    const m = findProductByCode(quickCode, currentOptions);
                    return m && isOptionOutOfStock(m);
                  })()
                ) ? '#DC2626' : '#1E40AF',
                color: '#FFFFFF',
                fontSize: '11.5px',
                fontWeight: 700,
                px: 1.5,
                textTransform: 'none',
                '&:hover': {
                  bgcolor: Boolean(
                    (selectedCatalogProduct && isOptionOutOfStock(selectedCatalogProduct)) ||
                    (() => {
                      const currentOptions = productOptionsRef.current.length > 0 ? productOptionsRef.current : productOptions;
                      const m = findProductByCode(quickCode, currentOptions);
                      return m && isOptionOutOfStock(m);
                    })()
                  ) ? '#B91C1C' : '#1E3A8A',
                },
                '&:disabled': {
                  bgcolor: '#E2E8F0',
                  color: '#94A3B8',
                },
              }}
            >
              {Boolean(
                (selectedCatalogProduct && isOptionOutOfStock(selectedCatalogProduct)) ||
                (() => {
                  const m = findProductByCode(quickCode, productOptions);
                  return m && isOptionOutOfStock(m);
                })()
              ) ? 'Out of Stock (Add Qty)' : 'Add Product ↵'}
            </Button>
          </Box>
        </Box>

          {/* ========================================================= */}
          {/* MAIN SPLIT SECTION: TABLE (Left ~68%) | PAYMENT INFO (Right ~32%) */}
          {/* ========================================================= */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', lg: '1fr 340px' },
              gap: 1.5,
              alignItems: 'start',
            }}
          >
            {/* Left Side: Products Table */}
            <Box
              sx={{
                bgcolor: '#FFFFFF',
                border: '1px solid #B0C4DE',
                borderRadius: '3px',
                overflow: 'hidden',
              }}
            >
              <TableContainer sx={{ maxHeight: '520px', minHeight: '380px' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#DCE7F5' }}>
                      <TableCell sx={{ width: '45px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5' }}>
                        S.No
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, bgcolor: '#DCE7F5' }}>
                        Product
                      </TableCell>
                      <TableCell sx={{ width: '85px', fontWeight: 700, bgcolor: '#DCE7F5' }}>
                        Content
                      </TableCell>
                      {isWholesale ? (
                        <>
                          <TableCell sx={{ width: '95px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5' }}>
                            No. of Cases
                          </TableCell>
                          <TableCell sx={{ width: '115px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5' }}>
                            Total Pcs in Case
                          </TableCell>
                          <TableCell
                            sx={{
                              width: '110px',
                              minWidth: '105px',
                              whiteSpace: 'nowrap',
                              textAlign: 'right',
                              fontWeight: 700,
                              bgcolor: '#DCE7F5',
                              color: '#1E40AF',
                            }}
                          >
                            Pcs Value (₹)
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell
                            sx={{
                              width: '115px',
                              minWidth: '110px',
                              whiteSpace: 'nowrap',
                              textAlign: 'right',
                              fontWeight: 700,
                              bgcolor: '#DCE7F5',
                              color: '#1E40AF',
                            }}
                          >
                            Rate (Rs.)
                          </TableCell>
                          <TableCell sx={{ width: '65px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5' }}>
                            Qty
                          </TableCell>
                          <TableCell sx={{ width: '65px', textAlign: 'center', fontWeight: 700, bgcolor: '#DCE7F5' }}>
                            Pcs
                          </TableCell>
                        </>
                      )}
                      <TableCell sx={{ width: '95px', textAlign: 'right', fontWeight: 700, bgcolor: '#DCE7F5' }}>
                        Total
                      </TableCell>
                      <TableCell sx={{ width: '35px', textAlign: 'center', bgcolor: '#DCE7F5', p: 0.5 }} />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {/* Active Product Rows */}
                    {productRows.map((row, idx) => (
                      <TableRow
                        key={row.id}
                        onClick={(e) => {
                          setSelectedRowId(row.id);
                          if ((e.target as HTMLElement)?.tagName !== 'INPUT') {
                            rowInputRefs.current[`${row.id}:particular`]?.focus();
                          }
                        }}
                        sx={selectedRowId === row.id ? BILLING_ACTIVE_ROW_SX : BILLING_INACTIVE_ROW_SX}
                      >
                        {/* S.No */}
                        <TableCell sx={{ textAlign: 'center', fontSize: '12px', fontWeight: 600 }}>
                          {idx + 1}
                        </TableCell>

                        {/* Product Name */}
                        <TableCell sx={{ p: 0.5 }}>
                          <input
                            ref={(el) => { rowInputRefs.current[`${row.id}:particular`] = el; }}
                            type="text"
                            value={row.particular}
                            onFocus={() => setSelectedRowId(row.id)}
                            onKeyDown={(e) => handleBillingTableArrowNavigation(e, idx, 'particular', productRows, rowInputRefs, setSelectedRowId)}
                            onChange={(e) => handleRowChange(row.id, 'particular', e.target.value)}
                            placeholder="Enter item name..."
                            style={{
                              width: '100%',
                              border: 'none',
                              outline: 'none',
                              background: 'transparent',
                              fontSize: '12.5px',
                              fontWeight: 600,
                              color: '#0F172A',
                            }}
                          />
                        </TableCell>

                        {/* Content */}
                        <TableCell sx={{ p: 0.5 }}>
                          <input
                            ref={(el) => { rowInputRefs.current[`${row.id}:pktUnit`] = el; }}
                            type="text"
                            value={row.pktUnit}
                            onFocus={() => setSelectedRowId(row.id)}
                            onKeyDown={(e) => handleBillingTableArrowNavigation(e, idx, 'pktUnit', productRows, rowInputRefs, setSelectedRowId)}
                            onChange={(e) => handleRowChange(row.id, 'pktUnit', e.target.value)}
                            style={{
                              width: '100%',
                              border: 'none',
                              outline: 'none',
                              background: 'transparent',
                              fontSize: '12px',
                              color: '#334155',
                            }}
                          />
                        </TableCell>

                        {isWholesale ? (
                          <>
                            {/* No. of Cases */}
                            <TableCell sx={{ textAlign: 'center', p: 0.5 }}>
                              <input
                                ref={(el) => { rowInputRefs.current[`${row.id}:quantity`] = el; }}
                                type="number"
                                min="1"
                                value={row.quantity}
                                onFocus={() => setSelectedRowId(row.id)}
                                onKeyDown={(e) => handleBillingTableArrowNavigation(e, idx, 'quantity', productRows, rowInputRefs, setSelectedRowId)}
                                onChange={(e) => handleRowChange(row.id, 'quantity', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12.5px',
                                  textAlign: 'center',
                                  fontWeight: 600,
                                  color: !row.quantity || parseFloat(row.quantity) <= 0 ? '#DC2626' : '#0F172A',
                                }}
                              />
                            </TableCell>

                            {/* Total Pcs in Case */}
                            <TableCell sx={{ textAlign: 'center', p: 0.5 }}>
                              <input
                                ref={(el) => { rowInputRefs.current[`${row.id}:pcs`] = el; }}
                                type="number"
                                min="0"
                                value={row.pcs ?? '0'}
                                onFocus={() => setSelectedRowId(row.id)}
                                onKeyDown={(e) => handleBillingTableArrowNavigation(e, idx, 'pcs', productRows, rowInputRefs, setSelectedRowId)}
                                onChange={(e) => handleRowChange(row.id, 'pcs', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12.5px',
                                  textAlign: 'center',
                                  fontWeight: 600,
                                  color: '#2563EB',
                                }}
                              />
                            </TableCell>

                            {/* Pcs Value (Rs.) */}
                            <TableCell sx={{ textAlign: 'right', p: 0.5 }}>
                              <input
                                ref={(el) => { rowInputRefs.current[`${row.id}:rate`] = el; }}
                                type="number"
                                value={row.rate}
                                onFocus={() => setSelectedRowId(row.id)}
                                onKeyDown={(e) => handleBillingTableArrowNavigation(e, idx, 'rate', productRows, rowInputRefs, setSelectedRowId)}
                                onChange={(e) => handleRowChange(row.id, 'rate', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12.5px',
                                  textAlign: 'right',
                                  fontWeight: 600,
                                  color: '#15803D',
                                }}
                              />
                            </TableCell>
                          </>
                        ) : (
                          <>
                            {/* Rate */}
                            <TableCell sx={{ textAlign: 'right', p: 0.5 }}>
                              <input
                                ref={(el) => { rowInputRefs.current[`${row.id}:rate`] = el; }}
                                type="number"
                                value={row.rate}
                                onFocus={() => setSelectedRowId(row.id)}
                                onKeyDown={(e) => handleBillingTableArrowNavigation(e, idx, 'rate', productRows, rowInputRefs, setSelectedRowId)}
                                onChange={(e) => handleRowChange(row.id, 'rate', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12.5px',
                                  textAlign: 'right',
                                  fontWeight: 600,
                                  color: '#0F172A',
                                }}
                              />
                            </TableCell>

                            {/* Qty */}
                            <TableCell sx={{ textAlign: 'center', p: 0.5 }}>
                              <input
                                ref={(el) => { rowInputRefs.current[`${row.id}:quantity`] = el; }}
                                type="number"
                                min="1"
                                value={row.quantity}
                                onFocus={() => setSelectedRowId(row.id)}
                                onKeyDown={(e) => handleBillingTableArrowNavigation(e, idx, 'quantity', productRows, rowInputRefs, setSelectedRowId)}
                                onChange={(e) => handleRowChange(row.id, 'quantity', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12.5px',
                                  textAlign: 'center',
                                  fontWeight: 600,
                                  color: !row.quantity || parseFloat(row.quantity) <= 0 ? '#DC2626' : '#0F172A',
                                }}
                              />
                            </TableCell>

                            {/* Pcs */}
                            <TableCell sx={{ textAlign: 'center', p: 0.5 }}>
                              <input
                                ref={(el) => { rowInputRefs.current[`${row.id}:pcs`] = el; }}
                                type="number"
                                min="0"
                                value={row.pcs ?? '0'}
                                onFocus={() => setSelectedRowId(row.id)}
                                onKeyDown={(e) => handleBillingTableArrowNavigation(e, idx, 'pcs', productRows, rowInputRefs, setSelectedRowId)}
                                onChange={(e) => handleRowChange(row.id, 'pcs', e.target.value)}
                                onWheel={(e) => (e.target as HTMLElement).blur()}
                                style={{
                                  width: '100%',
                                  border: 'none',
                                  outline: 'none',
                                  background: 'transparent',
                                  fontSize: '12.5px',
                                  textAlign: 'center',
                                  fontWeight: 600,
                                  color: '#2563EB',
                                }}
                              />
                            </TableCell>
                          </>
                        )}

                        {/* Total */}
                        <TableCell sx={{ textAlign: 'right', fontSize: '12.5px', fontWeight: 700, color: '#0F172A' }}>
                          {row.amount}
                        </TableCell>

                        {/* Delete Button */}
                        <TableCell sx={{ textAlign: 'center', p: 0.2 }}>
                          <IconButton
                            size="small"
                            onClick={() => handleDeleteRow(row.id)}
                            sx={{ color: '#94A3B8', '&:hover': { color: '#DC2626' }, p: 0.2 }}
                          >
                            <DeleteOutlineRoundedIcon sx={{ fontSize: 15 }} />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}

                    {/* Empty Grid Visual Fillers to match the software screenshot height */}
                    {Array.from({ length: emptyRowsCount }).map((_, i) => (
                      <TableRow key={`empty-${i}`} sx={{ height: '28px', '& td': { borderBottom: '1px solid #F1F5F9' } }}>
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
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {/* Right Side: Payment Info & Action Buttons */}
            <Box
              sx={{
                bgcolor: '#FFFFFF',
                border: '1px solid #B0C4DE',
                borderRadius: '3px',
                p: 1.5,
                display: 'flex',
                flexDirection: 'column',
                gap: 0.8,
              }}
            >
              <Typography sx={{ fontSize: '12.5px', fontWeight: 700, color: '#1E3A8A', borderBottom: '1px solid #E2E8F0', pb: 0.5, mb: 0.5 }}>
                Payment Info
              </Typography>

              {/* Total ( Rs. ) */}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                  Total ( Rs. )
                </Typography>
                <input
                  type="text"
                  readOnly
                  value={subtotal.toFixed(0)}
                  className="erp-input"
                  style={{ width: '150px', fontWeight: 700, textAlign: 'right', backgroundColor: '#F8FAFC' }}
                />
              </Box>

              {/* Apply Charges Toggle (Packing Charges & Discount for Estimate & Wholesale) */}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pt: 0.4, borderTop: '1px dashed #CBD5E1' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#1E3A8A', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={applyCharges}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setApplyCharges(checked);
                      if (!checked) {
                        setDiscountPercent('0');
                        setDiscountRs('0');
                        setPackingRs('');
                        setPackingPercent('');
                      }
                    }}
                    style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                  />
                  Apply Charges
                </label>
                <Typography sx={{ fontSize: '10.5px', color: applyCharges ? '#15803D' : '#64748B', fontWeight: 600 }}>
                  {applyCharges ? 'Charges Applied' : 'No Charges'}
                </Typography>
              </Box>

              {applyCharges && (
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.7,
                    p: 0.9,
                    bgcolor: '#F8FAFC',
                    border: '1px solid #CBD5E1',
                    borderRadius: '3px',
                  }}
                >
                  {/* Discount ( % ) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      Discount ( % )
                    </Typography>
                    <input
                      type="number"
                      value={discountPercent}
                      disabled={hasDiscountRs}
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value;
                        setDiscountPercent(val);
                        if ((parseFloat(val) || 0) > 0) {
                          setDiscountRs('');
                        }
                      }}
                      onWheel={(e) => (e.target as HTMLElement).blur()}
                      className="erp-input"
                      style={{
                        width: '142px',
                        textAlign: 'right',
                        backgroundColor: hasDiscountRs ? '#E2E8F0' : undefined,
                        color: hasDiscountRs ? '#94A3B8' : undefined,
                        cursor: hasDiscountRs ? 'not-allowed' : undefined,
                      }}
                    />
                  </Box>

                  {/* Discount ( Rs. ) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      Discount ( Rs. )
                    </Typography>
                    <input
                      type="number"
                      value={discountRs}
                      disabled={hasDiscountPercent}
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value;
                        setDiscountRs(val);
                        if ((parseFloat(val) || 0) > 0) {
                          setDiscountPercent('');
                        }
                      }}
                      onWheel={(e) => (e.target as HTMLElement).blur()}
                      className="erp-input"
                      style={{
                        width: '142px',
                        textAlign: 'right',
                        backgroundColor: hasDiscountPercent ? '#E2E8F0' : undefined,
                        color: hasDiscountPercent ? '#94A3B8' : undefined,
                        cursor: hasDiscountPercent ? 'not-allowed' : undefined,
                      }}
                    />
                  </Box>

                  {/* Packing ( Rs. ) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      Packing ( Rs. )
                    </Typography>
                    <input
                      type="number"
                      value={packingRs}
                      disabled={hasPackingPercent}
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value;
                        setPackingRs(val);
                        if ((parseFloat(val) || 0) > 0) {
                          setPackingPercent('');
                        }
                      }}
                      onWheel={(e) => (e.target as HTMLElement).blur()}
                      className="erp-input"
                      style={{
                        width: '142px',
                        textAlign: 'right',
                        backgroundColor: hasPackingPercent ? '#E2E8F0' : undefined,
                        color: hasPackingPercent ? '#94A3B8' : undefined,
                        cursor: hasPackingPercent ? 'not-allowed' : undefined,
                      }}
                    />
                  </Box>

                  {/* Packing ( % ) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      Packing ( % )
                    </Typography>
                    <input
                      type="number"
                      value={packingPercent}
                      disabled={hasPackingRs}
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value;
                        setPackingPercent(val);
                        if ((parseFloat(val) || 0) > 0) {
                          setPackingRs('');
                        }
                      }}
                      onWheel={(e) => (e.target as HTMLElement).blur()}
                      className="erp-input"
                      style={{
                        width: '142px',
                        textAlign: 'right',
                        backgroundColor: hasPackingRs ? '#E2E8F0' : undefined,
                        color: hasPackingRs ? '#94A3B8' : undefined,
                        cursor: hasPackingRs ? 'not-allowed' : undefined,
                      }}
                    />
                  </Box>
                </Box>
              )}

              {/* GST Apply Toggle (Estimate & Wholesale) */}
              {!isQuotation && (
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pt: 0.4, borderTop: '1px dashed #CBD5E1' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#1E3A8A', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={applyGst}
                      onChange={(e) => setApplyGst(e.target.checked)}
                      style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                    />
                    Apply GST
                  </label>
                  <Typography sx={{ fontSize: '10.5px', color: applyGst ? '#15803D' : '#64748B', fontWeight: 600 }}>
                    {applyGst ? 'GST Details Included' : 'No GST'}
                  </Typography>
                </Box>
              )}

              {/* GST Controls (Shown when Apply GST is enabled) */}
              {!isQuotation && applyGst && (
                <>
                  {/* Tax Type: CGST/SGST vs IGST Radio buttons */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', my: 0.3 }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      Tax Type
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, width: '150px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="wholesaleTaxType"
                          checked={taxType === 'CGST_SGST'}
                          onChange={() => setTaxType('CGST_SGST')}
                          style={{ cursor: 'pointer' }}
                        />
                        CGST/SGST
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="wholesaleTaxType"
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
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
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
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      CGST (%)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={wholesaleGst.cgstPct}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* CGST (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      CGST (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={wholesaleGst.cgstRs}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* SGST (%) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      SGST (%)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={wholesaleGst.sgstPct}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* SGST (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      SGST (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={wholesaleGst.sgstRs}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* IGST (%) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      IGST (%)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={wholesaleGst.igstPct}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* IGST (Rs.) */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      IGST (Rs.)
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={wholesaleGst.igstRs}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>

                  {/* Round off */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>
                      Round off
                    </Typography>
                    <input
                      type="text"
                      readOnly
                      value={wholesaleGst.roundOff}
                      className="erp-input"
                      style={{ width: '150px', textAlign: 'right', backgroundColor: '#F8FAFC' }}
                    />
                  </Box>
                </>
              )}

              {/* Net Payment ( Rs. ) */}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.5 }}>
                <Typography sx={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A' }}>
                  Net Payment ( Rs. )
                </Typography>
                <input
                  type="text"
                  readOnly
                  value={netPayment.toFixed(0)}
                  className="erp-input"
                  style={{
                    width: '150px',
                    fontWeight: 900,
                    fontSize: '13.5px',
                    textAlign: 'right',
                    color: '#0F172A',
                    backgroundColor: '#F1F5F9',
                  }}
                />
              </Box>

              {/* Paid Amount (Rs.) & Balance Due (Replacing Remarks) */}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.4 }}>
                <Typography sx={{ fontSize: '12px', fontWeight: 700, color: '#047857' }}>
                  Paid Amount ( Rs. )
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
                    fontWeight: 800,
                    fontSize: '13px',
                    textAlign: 'right',
                    color: '#047857',
                    backgroundColor: '#ECFDF5',
                    borderColor: '#6EE7B7',
                  }}
                />
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography sx={{ fontSize: '11.5px', fontWeight: 600, color: '#B91C1C' }}>
                  Balance Due ( Rs. )
                </Typography>
                <input
                  type="text"
                  readOnly
                  value={Math.max(0, netPayment - (parseFloat(paidAmount) || 0)).toFixed(0)}
                  className="erp-input"
                  style={{
                    width: '150px',
                    fontWeight: 700,
                    textAlign: 'right',
                    color: '#B91C1C',
                    backgroundColor: '#FEF2F2',
                  }}
                />
              </Box>

              {/* Action Buttons: Neatly aligned in 2 rows */}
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
                {/* Primary Action Buttons Row: Save, Print, Exit */}
                <Box sx={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 0.8 }}>
                  <Button
                    onClick={handleSaveBill}
                    disabled={savingBill}
                    variant="contained"
                    sx={{
                      bgcolor: '#741748',
                      color: '#FFFFFF',
                      fontWeight: 700,
                      fontSize: '12px',
                      py: 0.7,
                      borderRadius: '3px',
                      textTransform: 'none',
                      whiteSpace: 'nowrap',
                      boxShadow: 'none',
                      '&:hover': { bgcolor: '#580e34' },
                    }}
                  >
                    {savingBill ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : (
                      (activeEditingBillId || isEditMode)
                        ? (isQuotation ? 'Update Quotation' : isWholesale ? 'Update Wholesale' : 'Update Bill')
                        : (isQuotation ? 'Save Quotation' : isWholesale ? 'Save Wholesale' : 'Save Bill')
                    )}
                  </Button>

                  <Button
                    onClick={handlePrint}
                    variant="outlined"
                    startIcon={<PrintOutlinedIcon sx={{ fontSize: 14 }} />}
                    sx={{
                      bgcolor: '#E5ECF4',
                      borderColor: '#94A3B8',
                      color: '#0F172A',
                      fontWeight: 700,
                      fontSize: '12px',
                      py: 0.7,
                      borderRadius: '3px',
                      textTransform: 'none',
                      whiteSpace: 'nowrap',
                      '&:hover': { bgcolor: '#D9E4F2' },
                    }}
                  >
                    Print
                  </Button>

                  <Button
                    onClick={handleExitReset}
                    variant="outlined"
                    sx={{
                      bgcolor: '#F1F5F9',
                      borderColor: '#CBD5E1',
                      color: '#475569',
                      fontWeight: 700,
                      fontSize: '12px',
                      py: 0.7,
                      borderRadius: '3px',
                      textTransform: 'none',
                      whiteSpace: 'nowrap',
                      '&:hover': { bgcolor: '#E2E8F0' },
                    }}
                  >
                    Exit
                  </Button>
                </Box>

                {/* Secondary Actions: Convert to Estimate (Quotation Mode) & Duplicate to Customers */}
                {mode === 'QUOTATION' && (
                  <Button
                    onClick={handleConvertToEstimateDirectly}
                    disabled={savingBill}
                    variant="contained"
                    fullWidth
                    startIcon={<span style={{ fontSize: '13px' }}>⚡</span>}
                    sx={{
                      bgcolor: '#059669',
                      color: '#FFFFFF',
                      fontWeight: 700,
                      fontSize: '12px',
                      py: 0.65,
                      borderRadius: '3px',
                      textTransform: 'none',
                      whiteSpace: 'nowrap',
                      boxShadow: 'none',
                      '&:hover': { bgcolor: '#047857' },
                    }}
                  >
                    Convert to Estimate / Bill
                  </Button>
                )}
              </Box>
            </Box>
          </Box>
        </Box>
        ) : (
          /* ========================================================= */
          /* BILLS HISTORY VIEW (ESTIMATE / WHOLESALE)                 */
          /* ========================================================= */
          <Box sx={{ p: { xs: 1.5, sm: 2 }, bgcolor: '#F0F5FA' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                mb: 2,
                flexWrap: 'wrap',
                gap: 1,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ fontSize: '14px', fontWeight: 700, color: '#0F172A' }}>
                  {isWholesale ? 'Wholesale Bills History' : isQuotation ? 'Quotation History' : 'Estimate Bills History'}
                </Typography>
                <Typography sx={{ fontSize: '12px', color: '#64748B', fontWeight: 600 }}>
                  ({historyList.length} Bills Found)
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <TextField
                  size="small"
                  placeholder="Search by Bill No, Customer, Mobile or City..."
                  value={historySearchTerm}
                  onChange={(e) => setHistorySearchTerm(e.target.value)}
                  slotProps={{
                    input: {
                      startAdornment: <SearchRoundedIcon sx={{ fontSize: 18, color: '#64748B', mr: 1 }} />,
                    },
                  }}
                  sx={{
                    width: { xs: '220px', sm: '320px' },
                    bgcolor: '#FFFFFF',
                    '& .MuiOutlinedInput-root': { height: '32px', fontSize: '12.5px' },
                  }}
                />
                <IconButton
                  size="small"
                  onClick={() => fetchBillHistory(selectedYear)}
                  sx={{ bgcolor: '#EDF4FB', border: '1px solid #94A3B8' }}
                  title="Refresh History"
                >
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
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '100px' }}>Bill No</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '105px' }}>Date</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Customer Name</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '120px' }}>Mobile</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Address / City</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'center', width: '80px' }}>Items</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'right', width: '115px' }}>Net Amount</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'right', width: '105px' }}>Paid (₹)</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'right', width: '110px' }}>Balance (₹)</TableCell>
                      <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'center', width: '125px' }}>Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {loadingHistory ? (
                      <TableRow>
                        <TableCell colSpan={11} sx={{ textAlign: 'center', py: 4 }}>
                          <CircularProgress size={24} />
                        </TableCell>
                      </TableRow>
                    ) : historyList.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={11} sx={{ textAlign: 'center', py: 4, color: '#64748B' }}>
                          No {isWholesale ? 'wholesale' : isQuotation ? 'quotation' : 'estimate'} bills saved yet for {selectedYear}.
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
                            (b.customerPhone && String(b.customerPhone).toLowerCase().includes(t)) ||
                            (b.customerAddress && String(b.customerAddress).toLowerCase().includes(t)) ||
                            (b.date && String(b.date).toLowerCase().includes(t))
                          );
                        })
                        .map((b, idx) => {
                          const netAmt = parseFloat(String(b.netAmount || b.total || b.amount || 0).replace(/,/g, '')) || 0;
                          const paidAmt = Math.max(0, parseFloat(String(b.paidAmount || 0).replace(/,/g, '')) || 0);
                          const balanceAmt = Math.max(0, netAmt - paidAmt);
                          const prodCount = Array.isArray(b.products) ? b.products.length : 0;
                          return (
                            <TableRow key={b._id || b.billNo || idx} hover sx={{ '& td': { py: 0.6 } }}>
                              <TableCell sx={{ textAlign: 'center', fontSize: '12px' }}>{idx + 1}</TableCell>
                              <TableCell sx={{ fontWeight: 700, color: '#1E40AF', fontSize: '12.5px' }}>
                                #{b.billNo}
                              </TableCell>
                              <TableCell sx={{ fontSize: '12px', whiteSpace: 'nowrap' }}>{b.date}</TableCell>
                              <TableCell sx={{ fontWeight: 600, fontSize: '12.5px' }}>
                                {b.customerName || 'Cash Customer'}
                              </TableCell>
                              <TableCell sx={{ fontSize: '12px', color: '#475569' }}>
                                {b.customerPhone || b.customerMobile || '-'}
                              </TableCell>
                              <TableCell sx={{ fontSize: '12px', color: '#475569' }}>
                                {b.customerAddress || b.address || '-'}
                              </TableCell>
                              <TableCell sx={{ textAlign: 'center', fontSize: '12px', fontWeight: 600 }}>
                                {prodCount}
                              </TableCell>
                              <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '13px', color: '#1E40AF' }}>
                                ₹{netAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </TableCell>
                              <TableCell sx={{ textAlign: 'right', fontWeight: 700, fontSize: '12.5px', color: '#15803D' }}>
                                ₹{paidAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </TableCell>
                              <TableCell sx={{ textAlign: 'right', fontWeight: 800, fontSize: '12.5px', color: balanceAmt > 0.01 ? '#DC2626' : '#15803D' }}>
                                ₹{balanceAmt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </TableCell>
                              <TableCell sx={{ textAlign: 'center' }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                                  <IconButton
                                    size="small"
                                    title="Edit Bill"
                                    onClick={() => handleEditBillFromHistory(b)}
                                    sx={{ color: '#0284C7', p: 0.4, '&:hover': { bgcolor: '#E0F2FE' } }}
                                  >
                                    <EditRoundedIcon sx={{ fontSize: 16 }} />
                                  </IconButton>

                                  <IconButton
                                    size="small"
                                    title="Print Bill"
                                    onClick={() => handlePrintBillFromHistory(b)}
                                    sx={{ color: '#1E40AF', p: 0.4 }}
                                  >
                                    <PrintOutlinedIcon sx={{ fontSize: 16 }} />
                                  </IconButton>

                                  <IconButton
                                    size="small"
                                    title="Delete Bill"
                                    onClick={() => handleDeleteBillFromHistory(b)}
                                    sx={{ color: '#DC2626', p: 0.4 }}
                                  >
                                    <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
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
        <DialogTitle sx={{ bgcolor: '#EDF4FB', borderBottom: '1px solid #B0C4DE', py: 1.2, fontSize: '14px', fontWeight: 700 }}>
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
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, width: '65px', textAlign: 'center' }}>S.No</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Product Name</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Category</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700 }}>Unit</TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'right', color: '#1E40AF', whiteSpace: 'nowrap', minWidth: '120px' }}>
                    Rate (Rs.)
                  </TableCell>
                  <TableCell sx={{ bgcolor: '#DCE7F5', fontWeight: 700, textAlign: 'center' }}>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredCatalog.map((prod) => (
                  <TableRow key={prod.id} hover>
                    <TableCell sx={{ fontSize: '12px', fontWeight: 700, color: '#1E40AF', textAlign: 'center' }}>
                      {prod.slNo ? `#${prod.slNo}` : (prod.sku || '-')}
                    </TableCell>
                    <TableCell sx={{ fontSize: '12.5px', fontWeight: 600 }}>{prod.name}</TableCell>
                    <TableCell sx={{ fontSize: '12px', color: '#475569' }}>{prod.category || 'General'}</TableCell>
                    <TableCell sx={{ fontSize: '12px' }}>{prod.unit || '1 Box'}</TableCell>
                    <TableCell sx={{ fontSize: '12.5px', fontWeight: 700, textAlign: 'right', color: '#1E40AF' }}>
                      ₹ {getRateForType(prod, rateType, Boolean(selectedPriceMap))}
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
                              const rem = getRemainingStock(prod);
                              const maxAllowed = getMaxAllowedStock(prod);
                              showQuantityWarningDialog([
                                {
                                  productId: prod.id,
                                  slNo: prod.slNo,
                                  name: prod.name,
                                  requestedQty: quickQty || '1',
                                  availableStock: maxAllowed > 0 ? rem : 0,
                                  unit: prod.unit || quickUnit || unitDefault,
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
                            if (prod.slNo) setQuickCode(String(prod.slNo));
                            else if (prod.sku) setQuickCode(String(prod.sku));
                            if (prod.unit) setQuickUnit(prod.unit);
                            setProductCatalogModalOpen(false);
                            setTimeout(() => {
                              qtyInputRef.current?.focus();
                              qtyInputRef.current?.select();
                            }, 100);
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
      {/* PRINT PREVIEW MODAL */}
      {/* ========================================================= */}
      {selectedBillForPrint && (
        <BillPrintModal
          open={printModalOpen}
          onClose={() => {
            setPrintModalOpen(false);
            setSelectedBillForPrint(null);
            if (isEditMode && onEditSuccess) {
              onEditSuccess();
            }
          }}
          bill={selectedBillForPrint}
        />
      )}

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
              handleExitReset();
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
      {/* PRODUCT QUANTITY WARNING + DIRECT ADD STOCK DIALOG        */}
      {/* ========================================================= */}
      <StockWarningAddQtyDialog
        open={qtyWarningDialog.open}
        onClose={() => setQtyWarningDialog((prev) => ({ ...prev, open: false }))}
        title={qtyWarningDialog.title || (isWholesale ? 'Product Case Missing' : 'Product Quantity Missing')}
        subtitle={
          isWholesale
            ? 'Wholesale Bill Restriction • Add stock qty directly or adjust Case count'
            : 'Estimate Bill Restriction • Add stock qty directly or adjust quantity'
        }
        message={qtyWarningDialog.message}
        items={qtyWarningDialog.items}
        isWholesale={isWholesale}
        onAddStock={handleQuickAddStockFromDialog}
      />

      {/* Estimate & Wholesale Print Settings Dialog */}
      {!isQuotation && (
        <ModulePrintSettingsDialog
          open={moduleSettingsOpen}
          onClose={() => setModuleSettingsOpen(false)}
          moduleKey={isWholesale ? 'wholesale' : 'estimate'}
          onSaved={() => {
            setSnackbarMessage(
              isWholesale ? 'Wholesale bill print settings saved!' : 'Estimate bill print settings saved!'
            );
            setSnackbarOpen(true);
          }}
        />
      )}

      {/* Direct Add Wholesale Customer Modal (Wholesale Billing Only) */}
      {isWholesale && (
        <WholesaleCustomerFormModal
          open={wholesaleCustomerModalOpen}
          onClose={() => setWholesaleCustomerModalOpen(false)}
          onSaved={(savedCustomer) => {
            setWholesaleCustomers((prev) => [savedCustomer, ...prev]);
            applyWholesaleCustomerSelection(savedCustomer);
            setSnackbarMessage(
              `Wholesale customer "${savedCustomer.customerName || savedCustomer.companyName || savedCustomer.idCode || 'Customer'}" added & selected!`
            );
            setSnackbarOpen(true);
          }}
        />
      )}

      {/* Snackbar Feedback */}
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

export default ParticularsPage;
