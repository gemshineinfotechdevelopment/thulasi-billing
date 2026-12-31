// Billing Multi-Session and Draft Persistence Manager

export type ParticularMode = 'ESTIMATE' | 'QUOTATION' | 'WHOLESALE';

export interface ParticularDraftSession {
  id: string;
  title: string;
  mode: ParticularMode;
  customerNo: string;
  billDate: string;
  billNo: string;
  assignedBillNo?: string;
  rateType: string;
  customerGst: string;
  customerName: string;
  wholesaleCustomerId?: string;
  customerCompanyName?: string;
  customerState?: string;
  customerCity?: string;
  agent?: string;
  customerMobile: string;
  customerAddress: string;
  companyName: string;
  productRows: Array<{
    id: string;
    code?: string;
    particular: string;
    quantity: string;
    pcs?: string;
    rate: string;
    pktUnit: string;
    amount: string;
  }>;
  discountPercent: string;
  discountRs: string;
  packingRs: string;
  packingPercent: string;
  taxType?: 'CGST_SGST' | 'IGST';
  taxPercent?: string;
  applyGst?: boolean;
  applyCharges?: boolean;
  paidAmount?: string;
  remarks: string;
  paymentMode: string;
  priceMap?: string;
  selectedYear?: number;
  lastUpdated: number;
  isEdit?: boolean;
  editingBillId?: string;
}

export interface GstDraftSession {
  id: string;
  title: string;
  billNo: string;
  billDate: string;
  customerName: string;
  agent?: string;
  customerPhone?: string;
  customerMobile?: string;
  customerAddress: string;
  customerGst: string;
  customerAadhar: string;
  despatchedTo: string;
  lorryTransport: string;
  lrNo: string;
  lrDate: string;
  totalCases?: string;
  productRows: Array<{
    id: string;
    code?: string;
    particular: string;
    hsnCode?: string;
    quantity: string;
    pcs?: string;
    unit: string;
    rate: string;
    amount: string;
  }>;
  taxPercent: string;
  taxType: 'CGST_SGST' | 'IGST' | string;
  applyGst?: boolean;
  paidAmount?: string;
  billFlag?: boolean;
  selectedYear?: number;
  lastUpdated: number;
}

const PARTICULAR_SESSIONS_PREFIX = 'thulasi_particular_sessions_';
const GST_SESSIONS_PREFIX = 'thulasi_gst_sessions_';

const getTodayDateStr = (): string => {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
};

// Particular / Quotation / Wholesale Sessions
export const getParticularSessions = (mode: ParticularMode): { sessions: ParticularDraftSession[]; activeId: string } => {
  try {
    const raw = localStorage.getItem(`${PARTICULAR_SESSIONS_PREFIX}${mode.toLowerCase()}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
        const cleanupKey = `thulasi_cleaned_static_${mode.toLowerCase()}_v2`;
        const needsCleanup = !localStorage.getItem(cleanupKey);
        const defaultFlagsKey = `thulasi_default_gst_charges_v1_${mode.toLowerCase()}`;
        const needsDefaultFlags = !localStorage.getItem(defaultFlagsKey);

        const enrichedSessions = parsed.sessions.map((s: ParticularDraftSession) => {
          let rows = Array.isArray(s.productRows) ? s.productRows : [];
          if (needsCleanup) {
            rows = rows.filter((r) => {
              const name = (r.particular || '').trim().toLowerCase();
              const isZeroVal = (Number(r.rate) || 0) === 0 && (Number(r.amount) || 0) === 0;
              return !(name.includes('lakshmi') && isZeroVal) && name !== '';
            });
          }
          const isUntouchedEmpty = rows.length === 0 && !s.isEdit;
          return {
            ...s,
            productRows: rows,
            billDate: getTodayDateStr(),
            ...(needsDefaultFlags && isUntouchedEmpty
              ? { applyCharges: false, applyGst: mode !== 'QUOTATION' }
              : {}),
          };
        });

        if (needsDefaultFlags) {
          localStorage.setItem(defaultFlagsKey, '1');
        }
        if (needsCleanup || needsDefaultFlags) {
          if (needsCleanup) localStorage.setItem(cleanupKey, '1');
          localStorage.setItem(
            `${PARTICULAR_SESSIONS_PREFIX}${mode.toLowerCase()}`,
            JSON.stringify({ sessions: enrichedSessions, activeId: parsed.activeId || enrichedSessions[0].id })
          );
        }

        return {
          sessions: enrichedSessions,
          activeId: parsed.activeId || enrichedSessions[0].id,
        };
      }
    }
  } catch (err) {
    console.warn('Error reading particular sessions:', err);
  }

  const defaultSession: ParticularDraftSession = {
    id: `session_${Date.now()}_1`,
    title: mode === 'QUOTATION' ? 'Quotation 1' : mode === 'WHOLESALE' ? 'Wholesale 1' : 'Bill 1',
    mode,
    customerNo: '',
    billDate: getTodayDateStr(),
    billNo: '',
    rateType: 'Befor Rate',
    customerGst: '',
    customerName: '',
    customerMobile: '',
    customerAddress: '',
    companyName: '',
    productRows: [],
    discountPercent: '0',
    discountRs: '0',
    packingRs: '',
    packingPercent: '',
    applyCharges: false,
    applyGst: mode !== 'QUOTATION',
    remarks: '',
    paymentMode: 'Cash',
    lastUpdated: Date.now(),
  };

  return { sessions: [defaultSession], activeId: defaultSession.id };
};

export const saveParticularSessions = (mode: ParticularMode, sessions: ParticularDraftSession[], activeId: string) => {
  try {
    localStorage.setItem(
      `${PARTICULAR_SESSIONS_PREFIX}${mode.toLowerCase()}`,
      JSON.stringify({ sessions, activeId })
    );
  } catch (err) {
    console.warn('Error saving particular sessions:', err);
  }
};

// GST Bill Sessions
export const getGstSessions = (): { sessions: GstDraftSession[]; activeId: string } => {
  try {
    const raw = localStorage.getItem(GST_SESSIONS_PREFIX);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
        const gstCleanupKey = 'thulasi_gst_cleaned_static_v1';
        const needsGstCleanup = !localStorage.getItem(gstCleanupKey);

        const enrichedGst = parsed.sessions.map((s: GstDraftSession) => {
          let rows = Array.isArray(s.productRows) ? s.productRows : [];
          if (needsGstCleanup) {
            rows = rows.filter((r) => {
              const name = (r.particular || '').trim().toLowerCase();
              const isZeroVal = (Number(r.rate) || 0) === 0 && (Number(r.amount) || 0) === 0;
              return !(name === 'assorted crackers' && isZeroVal) && name !== '';
            });
          }
          return {
            ...s,
            billDate: getTodayDateStr(),
            lrDate: getTodayDateStr(),
            productRows: rows,
          };
        });

        if (needsGstCleanup) {
          localStorage.setItem(gstCleanupKey, '1');
          localStorage.setItem(
            GST_SESSIONS_PREFIX,
            JSON.stringify({ sessions: enrichedGst, activeId: parsed.activeId || enrichedGst[0].id })
          );
        }

        return {
          sessions: enrichedGst,
          activeId: parsed.activeId || enrichedGst[0].id,
        };
      }
    }
  } catch (err) {
    console.warn('Error reading GST sessions:', err);
  }

  const defaultSession: GstDraftSession = {
    id: `gst_session_${Date.now()}_1`,
    title: 'Tax Bill 1',
    billNo: '',
    billDate: getTodayDateStr(),
    customerName: '',
    customerPhone: '',
    customerMobile: '',
    customerAddress: '',
    customerGst: '',
    customerAadhar: '',
    despatchedTo: '',
    lorryTransport: '',
    lrNo: '',
    lrDate: '',
    totalCases: '0',
    productRows: [],
    taxPercent: '18',
    taxType: 'IGST',
    billFlag: true,
    lastUpdated: Date.now(),
  };

  return { sessions: [defaultSession], activeId: defaultSession.id };
};

export const saveGstSessions = (sessions: GstDraftSession[], activeId: string) => {
  try {
    localStorage.setItem(
      GST_SESSIONS_PREFIX,
      JSON.stringify({ sessions, activeId })
    );
  } catch (err) {
    console.warn('Error saving GST sessions:', err);
  }
};
