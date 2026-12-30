/**
 * Centralized API Service for Thulasi Crackers
 * Automatically resolves and normalizes backend base URL from Vite environment variables.
 */

const getApiBaseUrl = (): string => {
  // Check for standard VITE_API_URL or legacy VITE_API_BASE_URL
  const rawUrl = (
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    ''
  ).trim();

  // If explicit URL is provided in .env
  if (rawUrl) {
    if (rawUrl.startsWith('/')) {
      return rawUrl.replace(/\/+$/, '');
    }
    const sanitized = rawUrl.replace(/\/+$/, '');
    return sanitized.endsWith('/api') ? sanitized : `${sanitized}/api`;
  }

  // If in browser on production domain (e.g. thulasi-crackers.gemshine.tech)
  if (typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return '/api';
  }

  // Default to local backend server on Port 5017
  return 'http://localhost:5017/api';
};

export const API_BASE_URL = getApiBaseUrl();

export interface ApiResponse<T> {
  success: boolean;
  count?: number;
  data: T;
  error?: string;
  message?: string;
}

// Generic Request Helper
async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${normalizedEndpoint}`;

  // Retrieve auth token if stored in sessionStorage (or legacy localStorage)
  const token = typeof window !== 'undefined'
    ? (sessionStorage.getItem('thulasi_auth_token') || localStorage.getItem('thulasi_auth_token'))
    : null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    let json: any = {};
    const text = await response.text();
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = { error: text };
      }
    }

    if (!response.ok) {
      throw new Error(json.error || json.message || `HTTP error! Status: ${response.status}`);
    }

    return json.data !== undefined ? json.data : json;
  } catch (error) {
    console.error(`[API Error] Request to ${endpoint} failed:`, error);
    throw error;
  }
}

// Customers API
export const CustomersApi = {
  getAll: (year?: number | string) => request<any[]>(year ? `/customers?year=${year}` : '/customers'),
  getById: (id: string) => request<any>(`/customers/${id}`),
  create: (data: any) => request<any>('/customers', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/customers/${id}`, { method: 'DELETE' }),
};

// Companies API
export const CompaniesApi = {
  getAll: () => request<any[]>('/companies'),
  getById: (id: string) => request<any>(`/companies/${id}`),
  create: (data: any) => request<any>('/companies', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/companies/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/companies/${id}`, { method: 'DELETE' }),
};

export const ProductsApi = {
  getAll: (searchOrYear?: string | number, yearParam?: string | number, typeParam?: string) => {
    const query = new URLSearchParams();
    let search: string | undefined;
    let year: string | number | undefined;
    let type: string | undefined = typeParam;

    if (typeof searchOrYear === 'number' || (typeof searchOrYear === 'string' && /^\d{4}$/.test(searchOrYear.trim()))) {
      year = searchOrYear;
    } else if (typeof searchOrYear === 'string') {
      if (['Retail', 'Wholesale', 'Both', 'ALL'].includes(searchOrYear.trim())) {
        type = searchOrYear.trim();
        year = yearParam;
      } else {
        search = searchOrYear;
        year = yearParam;
      }
    } else {
      year = yearParam;
    }

    if (search && search.trim() !== '') query.append('search', search.trim());
    if (year !== undefined && year !== null && String(year).toUpperCase() !== 'ALL') {
      query.append('year', String(year));
    }
    if (type && type !== 'ALL') {
      query.append('type', type);
    }
    const qs = query.toString();
    return request<any[]>(`/products${qs ? `?${qs}` : ''}`);
  },
  getById: (id: string) => request<any>(`/products/${id}`),
  create: (data: any) => request<any>('/products', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/products/${id}`, { method: 'DELETE' }),
  bulkDelete: (ids: string[]) => request<any>('/products/bulk-delete', { method: 'POST', body: JSON.stringify({ ids }) }),
  bulkImport: (data: { items: any[]; defaultType?: string; replaceExisting?: boolean }) =>
    request<any>('/products/bulk-import', { method: 'POST', body: JSON.stringify(data) }),
};

// Categories API
export const CategoriesApi = {
  getAll: () => request<any[]>('/categories'),
  getById: (id: string) => request<any>(`/categories/${id}`),
  create: (data: any) => request<any>('/categories', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/categories/${id}`, { method: 'DELETE' }),
  clearAll: () => request<any>('/categories/clear/all', { method: 'DELETE' }),
};

// Price Lists API
export const PriceListsApi = {
  getAll: (params?: { category?: string; search?: string; year?: number | string }) => {
    const query = new URLSearchParams();
    if (params?.category && params.category !== 'ALL') query.append('category', params.category);
    if (params?.search) query.append('search', params.search);
    if (params?.year !== undefined && params?.year !== null && String(params.year).toUpperCase() !== 'ALL') {
      query.append('year', String(params.year));
    }
    const queryString = query.toString();
    return request<any[]>(`/pricelists${queryString ? `?${queryString}` : ''}`);
  },
  create: (data: any) => request<any>('/pricelists', { method: 'POST', body: JSON.stringify(data) }),
  bulkImport: (data: { items: any[]; batchName?: string; replaceExisting?: boolean; year?: number }) =>
    request<any>('/pricelists/bulk', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/pricelists/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/pricelists/${id}`, { method: 'DELETE' }),
  deleteBatch: (batchName: string) => request<any>(`/pricelists/batch/${encodeURIComponent(batchName)}`, { method: 'DELETE' }),
  clearAll: () => request<any>('/pricelists/clear/all', { method: 'DELETE' }),
};

// Price Maps API (for Price Map Master & Product Price Map)
export interface PriceMapRateItem {
  productId?: string;
  code: number | string;
  productName: string;
  quantity: number;
  rate: number;
  estimateRate?: number;
  wholesaleRate?: number;
}

export interface PriceMapRecord {
  _id?: string;
  name: string;
  description?: string;
  rates: PriceMapRateItem[];
  year?: number | string;
  createdAt?: string;
  updatedAt?: string;
}

export const PriceMapsApi = {
  getAll: (year?: number | string) => {
    const qs = year ? `?year=${year}` : '';
    return request<PriceMapRecord[]>(`/pricemaps${qs}`);
  },
  create: (data: { name: string; rates?: PriceMapRateItem[]; year?: number | string }) =>
    request<PriceMapRecord>('/pricemaps', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: Partial<PriceMapRecord>) =>
    request<PriceMapRecord>(`/pricemaps/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) =>
    request<any>(`/pricemaps/${id}`, { method: 'DELETE' }),
  saveAll: (priceMaps: PriceMapRecord[], year?: number | string, activeMapName?: string) =>
    request<PriceMapRecord[]>('/pricemaps/batch-save', {
      method: 'POST',
      body: JSON.stringify({ priceMaps, year, ...(activeMapName ? { activeMapName } : {}) }),
    }),
};

// Particulars API
export const ParticularsApi = {
  getAll: (
    customerName?: string,
    billType?: 'REGULAR' | 'GST' | 'QUOTATION' | 'ESTIMATE' | 'ALL' | string,
    year?: number | string,
    billNo?: string
  ) => {
    const params = new URLSearchParams();
    if (customerName && customerName !== 'ALL') params.append('customerName', customerName);
    if (billType && billType !== 'ALL') params.append('billType', billType);
    if (year !== undefined && year !== null && String(year).toUpperCase() !== 'ALL') params.append('year', String(year));
    if (billNo && billNo.trim()) params.append('billNo', billNo.trim());
    const qs = params.toString();
    return request<any[]>(`/particulars${qs ? `?${qs}` : ''}`);
  },
  getByBillNo: async (billNo: string, billType?: string, year?: number | string) => {
    const trimmed = billNo ? billNo.trim() : '';
    if (!trimmed) return null;
    const params = new URLSearchParams();
    params.append('billNo', trimmed);
    if (billType && billType !== 'ALL') params.append('billType', billType);
    if (year !== undefined && year !== null && String(year).toUpperCase() !== 'ALL') params.append('year', String(year));
    const qs = params.toString();
    try {
      const res = await request<any>(`/particulars?${qs}`);
      const list = Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
      if (list.length > 0) return list[0];

      // Fallback search across all years
      if (year && String(year).toUpperCase() !== 'ALL') {
        const fbParams = new URLSearchParams();
        fbParams.append('billNo', trimmed);
        if (billType && billType !== 'ALL') fbParams.append('billType', billType);
        const fbRes = await request<any>(`/particulars?${fbParams.toString()}`);
        const fbList = Array.isArray(fbRes) ? fbRes : (Array.isArray(fbRes?.data) ? fbRes.data : []);
        if (fbList.length > 0) return fbList[0];
      }
    } catch (err) {
      console.warn('[ParticularsApi.getByBillNo] Error fetching bill by billNo:', err);
    }
    return null;
  },
  getNextBillNo: (type?: string, year?: number | string, date?: string) => {
    const params = new URLSearchParams();
    if (type) params.append('type', type);
    if (year !== undefined && year !== null && year !== 'ALL') params.append('year', String(year));
    if (date) params.append('date', date);
    const qs = params.toString();
    return request<{ nextBillNo: string; financialYear?: number }>(`/particulars/next-bill-no${qs ? `?${qs}` : ''}`);
  },
  getCustomerHistory: (customerName: string, currentYear?: number) => {
    const params = new URLSearchParams();
    if (currentYear) params.append('currentYear', String(currentYear));
    const qs = params.toString();
    return request<{
      hasPreviousBills: boolean;
      currentYear: number;
      previousYears: { year: number; billCount: number }[];
    }>(`/particulars/customer/${encodeURIComponent(customerName)}/history${qs ? `?${qs}` : ''}`);
  },
  getById: (id: string) => request<any>(`/particulars/${id}`),
  create: (data: any) => request<any>('/particulars', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/particulars/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/particulars/${id}`, { method: 'DELETE' }),
  convertToBill: (id: string) => request<any>(`/particulars/${id}/convert-to-bill`, { method: 'POST' }),
  uploadPdf: (id: string, pdfData: string, pdfName: string) =>
    request<any>(`/particulars/${id}/pdf`, {
      method: 'POST',
      body: JSON.stringify({ pdfData, pdfName }),
    }),
  deletePdf: (id: string) =>
    request<any>(`/particulars/${id}/pdf`, {
      method: 'DELETE',
    }),
};

// Account / Ledger API
export const AccountsApi = {
  getAll: (customerName?: string) =>
    request<any[]>(`/accounts${customerName && customerName !== 'ALL' ? `?customerName=${encodeURIComponent(customerName)}` : ''}`),
  addCredit: (data: { customerName: string; companyName: string; creditAmount: string; date: string }) =>
    request<any>('/accounts/credit', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/accounts/${id}`, { method: 'DELETE' }),
};

// Auth API
export const AuthApi = {
  login: (credentials: { username: string; password: string }) =>
    request<{ token: string; user: { username: string; role: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    }),
  getMe: () => request<any>('/auth/me'),
  getUsers: () =>
    request<Array<{ username: string; role: string; updatedAt?: string; createdAt?: string }>>('/auth/users'),
  changePassword: (data: {
    operatorUsername?: string;
    targetUsername?: string;
    username?: string;
    currentPassword?: string;
    newPassword: string;
    confirmPassword?: string;
  }) =>
    request<{ success: boolean; message: string; user?: any }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// Settings API
export const SettingsApi = {
  get: () => request<any>('/settings'),
  update: (data: any) =>
    request<any>('/settings', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// Despatch API
export const DespatchApi = {
  getAll: (params?: { year?: string | number; search?: string; transport?: string; agent?: string }) => {
    const query = new URLSearchParams();
    if (params?.year && String(params.year).toUpperCase() !== 'ALL') query.append('year', String(params.year));
    if (params?.search) query.append('search', params.search);
    if (params?.transport) query.append('transport', params.transport);
    if (params?.agent) query.append('agent', params.agent);
    const qs = query.toString();
    return request<any>(`/despatches${qs ? `?${qs}` : ''}`);
  },
  getById: (id: string) => request<any>(`/despatches/${id}`),
  create: (data: any) => request<any>('/despatches', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => request<any>(`/despatches/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => request<any>(`/despatches/${id}`, { method: 'DELETE' }),
  getNextSNo: (year?: string | number) =>
    request<{ success: boolean; nextSNo: number }>(`/despatches/next-sno${year ? `?year=${year}` : ''}`),
  syncBills: (year?: string | number) =>
    request<{ success: boolean; message: string; createdCount: number; updatedCount: number }>(
      '/despatches/sync-bills',
      { method: 'POST', body: JSON.stringify({ year }) }
    ),
};

// Inventory / Purchase Entry API
export interface PurchaseEntryItemPayload {
  productId?: string;
  productName: string;
  sku?: string;
  category?: string;
  unit?: string;
  quantity: number;
  pcs?: number;
  rate: number;
  amount: number;
}

export interface PurchaseEntryRecord {
  _id?: string;
  purchaseNo: string;
  date: string;
  supplierName: string;
  invoiceNo?: string;
  destination: 'Godown' | 'Shop';
  items: PurchaseEntryItemPayload[];
  totalAmount: number;
  notes?: string;
  year: number;
  createdAt?: string;
}

export interface StockMaintenanceRow {
  productId: string;
  slNo: number;
  sku?: string;
  productName: string;
  category: string;
  unit: string;
  pcs: number;
  productType?: string;
  rate: number;
  godownStock: number;
  shopStock: number;
  totalStock: number;
  minStockAlert?: number;
}

export const InventoryApi = {
  getSummary: (year?: number | string) => {
    const qs = year && year !== 'ALL' ? `?year=${year}` : '';
    return request<StockMaintenanceRow[]>(`/inventory${qs}`);
  },
  updateStock: (data: {
    productId?: string;
    productName: string;
    location: 'Godown' | 'Shop';
    stockValue: number;
    minStockAlert?: number;
    pcsPerCase?: number;
  }) =>
    request<{
      productName: string;
      godownStock: number;
      shopStock: number;
      totalStock: number;
      minStockAlert: number;
    }>('/inventory/stock', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  transferStock: (data: {
    direction?: 'GODOWN_TO_SHOP' | 'SHOP_TO_GODOWN';
    updateTarget?: 'RETAIL_SALES' | 'PRICE_MAP' | 'BOTH' | 'NONE';
    targetPriceMapName?: string;
    year?: number;
    items?: Array<{
      productId?: string;
      productName: string;
      casesToTransfer: number;
      pcsToTransfer: number;
      pcsPerCase?: number;
    }>;
    productId?: string;
    productName?: string;
    casesToTransfer?: number;
    pcsToTransfer?: number;
    pcsPerCase?: number;
  }) =>
    request<{
      productId?: string;
      productName?: string;
      godownStock?: number;
      shopStock?: number;
      totalStock?: number;
      casesMoved?: number;
      pcsMoved?: number;
      updateTarget?: string;
      direction?: string;
      items?: Array<{
        productId?: string;
        productName: string;
        godownStock: number;
        shopStock: number;
        totalStock: number;
        casesMoved: number;
        pcsMoved: number;
      }>;
    }>('/inventory/transfer', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getPurchases: (year?: number | string) => {
    const qs = year && year !== 'ALL' ? `?year=${year}` : '';
    return request<PurchaseEntryRecord[]>(`/inventory/purchases${qs}`);
  },
  createPurchase: (data: Partial<PurchaseEntryRecord>) =>
    request<PurchaseEntryRecord>('/inventory/purchases', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updatePurchase: (id: string, data: Partial<PurchaseEntryRecord>) =>
    request<PurchaseEntryRecord>(`/inventory/purchases/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deletePurchase: (id: string) =>
    request<any>(`/inventory/purchases/${id}`, { method: 'DELETE' }),
};

// Purchase Payments API
export type PurchasePaymentMode = 'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque' | 'Other';

export interface PurchasePaymentRecord {
  _id: string;
  paymentNumber: string;
  purchaseId: string;
  purchaseNo: string;
  supplierName: string;
  paymentDate: string;
  paymentAmount: number;
  paymentMode: PurchasePaymentMode;
  transactionReferenceNumber?: string;
  notes?: string;
  year: number;
  createdAt?: string;
  updatedAt?: string;
}

export const PurchasePaymentsApi = {
  getAll: (year?: number | string, purchaseId?: string) => {
    const params = new URLSearchParams();
    if (year !== undefined && year !== null && String(year).toUpperCase() !== 'ALL') {
      params.append('year', String(year));
    }
    if (purchaseId) params.append('purchaseId', purchaseId);
    const qs = params.toString();
    return request<PurchasePaymentRecord[]>(`/inventory/purchase-payments${qs ? `?${qs}` : ''}`);
  },
  getNextPaymentNumber: () =>
    request<{ nextPaymentNumber: string }>('/inventory/purchase-payments/next-number'),
  create: (data: {
    purchaseId: string;
    paymentDate: string;
    paymentAmount: number;
    paymentMode: PurchasePaymentMode;
    transactionReferenceNumber?: string;
    notes?: string;
    paymentNumber?: string;
  }) =>
    request<PurchasePaymentRecord>('/inventory/purchase-payments', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (
    id: string,
    data: Partial<{
      purchaseId: string;
      paymentDate: string;
      paymentAmount: number;
      paymentMode: PurchasePaymentMode;
      transactionReferenceNumber: string;
      notes: string;
    }>
  ) =>
    request<PurchasePaymentRecord>(`/inventory/purchase-payments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    request<any>(`/inventory/purchase-payments/${id}`, { method: 'DELETE' }),
};

// Transactions API (Cash Entry & Journal Entry)
export interface TransactionRecord {
  _id?: string;
  entryType: 'CASH' | 'JOURNAL';
  voucherNo: string;
  date: string;
  year: number;
  cashType?: 'RECEIPT' | 'PAYMENT';
  partyName?: string;
  paymentMode?: 'CASH' | 'UPI' | 'BANK';
  debitAccount?: string;
  creditAccount?: string;
  amount: number;
  narration?: string;
  createdAt?: string;
}

export const TransactionsApi = {
  getAll: (entryType?: 'CASH' | 'JOURNAL', year?: number | string) => {
    const params = new URLSearchParams();
    if (entryType) params.append('entryType', entryType);
    if (year !== undefined && year !== null && String(year).toUpperCase() !== 'ALL') {
      params.append('year', String(year));
    }
    const qs = params.toString();
    return request<TransactionRecord[]>(`/transactions${qs ? `?${qs}` : ''}`);
  },
  getNextVoucherNo: (entryType: 'CASH' | 'JOURNAL', year?: number | string) => {
    const params = new URLSearchParams({ entryType });
    if (year !== undefined && year !== null && String(year).toUpperCase() !== 'ALL') {
      params.append('year', String(year));
    }
    return request<{ nextVoucherNo: string }>(`/transactions/next-voucher?${params.toString()}`);
  },
  create: (data: Partial<TransactionRecord>) =>
    request<TransactionRecord>('/transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Partial<TransactionRecord>) =>
    request<TransactionRecord>(`/transactions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    request<any>(`/transactions/${id}`, { method: 'DELETE' }),
};

// Wholesale Customer Management & Ledger API (Wholesale Billing ONLY)
export type OpeningBalanceType = 'DEBIT' | 'CREDIT';
export type WholesalePaymentMode = 'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque' | 'Other';

export interface WholesaleCustomerRecord {
  _id: string;
  idCode?: string;
  customerName: string;
  companyName?: string;
  mobileNumber: string;
  billingAddress: string;
  gstNumber?: string;
  state: string;
  city: string;
  openingBalance: number;
  openingBalanceType: OpeningBalanceType;
  openingBalanceDate: string;
  year?: number;
  totalBills?: number;
  totalPayments?: number;
  totalDebit?: number;
  totalCredit?: number;
  outstandingBalance?: number;
  balanceStatus?: 'DEBIT' | 'SETTLED' | 'CREDIT';
  billCount?: number;
  paymentCount?: number;
  lastTransactionDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface WholesaleCustomerTransactionRecord {
  _id: string;
  customerId: string;
  transactionDate: string;
  transactionType: 'OPENING' | 'DEBIT' | 'CREDIT';
  referenceId?: string;
  referenceNumber: string;
  description: string;
  debitAmount: number;
  creditAmount: number;
  balanceAfterTransaction: number;
  year?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface WholesaleCustomerPaymentRecord {
  _id: string;
  paymentNumber: string;
  customerId: any;
  customerName: string;
  paymentDate: string;
  paymentAmount: number;
  paymentMode: WholesalePaymentMode;
  transactionReferenceNumber?: string;
  notes?: string;
  year?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface WholesaleCustomerLedgerResponse {
  customer: WholesaleCustomerRecord;
  summary: {
    openingBalance: number;
    openingBalanceType: OpeningBalanceType;
    signedOpening: number;
    totalWholesaleBills: number;
    totalPaymentsReceived: number;
    totalDebit: number;
    totalCredit: number;
    currentOutstandingBalance: number;
    periodOpeningBalance: number;
  };
  dateRange: {
    range: string;
    startIso: string | null;
    endIso: string | null;
  };
  transactions: WholesaleCustomerTransactionRecord[];
}

export interface WholesaleOutstandingSummaryResponse {
  summary: {
    totalCustomers: number;
    totalOutstandingAmount: number;
    totalCreditBalanceAmount: number;
    totalPaymentsReceived: number;
    totalWholesaleBills: number;
    pendingPaymentsCount: number;
    zeroBalanceCount: number;
    creditBalanceCount: number;
  };
  customers: WholesaleCustomerRecord[];
}

export const WholesaleCustomersApi = {
  getAll: (params?: { search?: string }) => {
    const query = new URLSearchParams();
    if (params?.search && params.search.trim()) query.append('search', params.search.trim());
    const qs = query.toString();
    return request<WholesaleCustomerRecord[]>(`/wholesale-customers${qs ? `?${qs}` : ''}`);
  },
  getById: (id: string) => request<WholesaleCustomerRecord>(`/wholesale-customers/${id}`),
  create: (data: Partial<WholesaleCustomerRecord>) =>
    request<WholesaleCustomerRecord>('/wholesale-customers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: Partial<WholesaleCustomerRecord>) =>
    request<WholesaleCustomerRecord>(`/wholesale-customers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string, force = false) =>
    request<any>(`/wholesale-customers/${id}${force ? '?force=true' : ''}`, {
      method: 'DELETE',
    }),
  getOutstandingSummary: () =>
    request<WholesaleOutstandingSummaryResponse>('/wholesale-customers/outstanding-summary'),
};

export const WholesaleLedgerApi = {
  getLedger: (params: {
    customerId: string;
    range?: 'all' | 'today' | 'week' | 'month' | 'custom';
    fromDate?: string;
    toDate?: string;
  }) => {
    const query = new URLSearchParams({ customerId: params.customerId });
    if (params.range) query.append('range', params.range);
    if (params.fromDate) query.append('fromDate', params.fromDate);
    if (params.toDate) query.append('toDate', params.toDate);
    return request<WholesaleCustomerLedgerResponse>(`/wholesale-ledger/transactions?${query.toString()}`);
  },
  getPayments: (params?: { customerId?: string; search?: string; fromDate?: string; toDate?: string }) => {
    const query = new URLSearchParams();
    if (params?.customerId && params.customerId !== 'ALL') query.append('customerId', params.customerId);
    if (params?.search) query.append('search', params.search);
    if (params?.fromDate) query.append('fromDate', params.fromDate);
    if (params?.toDate) query.append('toDate', params.toDate);
    const qs = query.toString();
    return request<WholesaleCustomerPaymentRecord[]>(`/wholesale-ledger/payments${qs ? `?${qs}` : ''}`);
  },
  getNextPaymentNumber: () =>
    request<{ nextPaymentNumber: string }>('/wholesale-ledger/payments/next-no'),
  createPayment: (data: {
    customerId: string;
    paymentDate: string;
    paymentAmount: number;
    paymentMode: WholesalePaymentMode;
    transactionReferenceNumber?: string;
    notes?: string;
    paymentNumber?: string;
  }) =>
    request<any>('/wholesale-ledger/payments', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updatePayment: (
    id: string,
    data: Partial<{
      customerId: string;
      paymentDate: string;
      paymentAmount: number;
      paymentMode: WholesalePaymentMode;
      transactionReferenceNumber?: string;
      notes?: string;
    }>
  ) =>
    request<any>(`/wholesale-ledger/payments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deletePayment: (id: string) =>
    request<any>(`/wholesale-ledger/payments/${id}`, {
      method: 'DELETE',
    }),
};

// Health Check API
export const HealthApi = {
  check: () => request<{ status: string; message: string; port?: number | string; timestamp: string }>('/health'),
  ping: async (): Promise<{ connected: boolean; url: string; error?: string }> => {
    try {
      await request('/health');
      return { connected: true, url: API_BASE_URL };
    } catch (err: any) {
      return { connected: false, url: API_BASE_URL, error: err?.message || 'Connection failed' };
    }
  },
};

// Chit Management API Export
export * from './chitApi';

