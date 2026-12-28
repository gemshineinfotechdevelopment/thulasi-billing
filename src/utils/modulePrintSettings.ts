export type BillModuleKey = 'salesInvoice' | 'estimate' | 'wholesale';

export interface ModulePrintSettings {
  companyName: string;
  tagline: string;
  address: string;
  gstin: string;
  phone: string;
  email: string;
  despatchFrom: string;
  hsnCode: string;
  licNo: string;
}

export const MODULE_SETTINGS_KEYS: Record<
  BillModuleKey,
  { storageKey: string; legacyKey?: string; eventName: string; dbPrefix: string }
> = {
  wholesale: {
    storageKey: 'thulasi_wholesale_print_settings',
    legacyKey: 'svm_wholesale_print_settings',
    eventName: 'thulasi_wholesale_settings_updated',
    dbPrefix: 'wholesale',
  },
  estimate: {
    storageKey: 'thulasi_estimate_print_settings',
    eventName: 'thulasi_estimate_settings_updated',
    dbPrefix: 'estimate',
  },
  salesInvoice: {
    storageKey: 'thulasi_sales_invoice_print_settings',
    eventName: 'thulasi_sales_invoice_settings_updated',
    dbPrefix: 'salesInvoice',
  },
};

export const DEFAULT_MODULE_PRINT_SETTINGS: ModulePrintSettings = {
  companyName: '',
  tagline: '',
  address: '',
  gstin: '',
  phone: '',
  email: '',
  despatchFrom: '',
  hsnCode: '3604',
  licNo: '',
};

const normalizeModuleSettings = (rawObj: any): ModulePrintSettings => ({
  companyName: String(rawObj?.companyName || ''),
  tagline: String(rawObj?.tagline || ''),
  address: String(rawObj?.address || ''),
  gstin: String(rawObj?.gstin || ''),
  phone: String(rawObj?.phone || ''),
  email: String(rawObj?.email || ''),
  despatchFrom: String(rawObj?.despatchFrom || ''),
  hsnCode: rawObj?.hsnCode !== undefined ? String(rawObj.hsnCode) : '3604',
  licNo: String(rawObj?.licNo || ''),
});

export const getModulePrintSettings = (moduleKey: BillModuleKey): ModulePrintSettings => {
  const cfg = MODULE_SETTINGS_KEYS[moduleKey];
  try {
    const raw =
      localStorage.getItem(cfg.storageKey) ||
      (cfg.legacyKey ? localStorage.getItem(cfg.legacyKey) : null);
    if (raw) {
      return normalizeModuleSettings(JSON.parse(raw));
    }

    const appRaw = localStorage.getItem('thulasi_app_settings');
    if (appRaw) {
      const appParsed = JSON.parse(appRaw);
      const p = cfg.dbPrefix;
      if (
        appParsed[`${p}CompanyName`] ||
        appParsed[`${p}Address`] ||
        appParsed[`${p}Gstin`] ||
        appParsed[`${p}Phone`] ||
        appParsed[`${p}Email`] ||
        appParsed[`${p}HsnCode`]
      ) {
        return {
          companyName: String(appParsed[`${p}CompanyName`] || ''),
          tagline: String(appParsed[`${p}Tagline`] || ''),
          address: String(appParsed[`${p}Address`] || ''),
          gstin: String(appParsed[`${p}Gstin`] || ''),
          phone: String(appParsed[`${p}Phone`] || ''),
          email: String(appParsed[`${p}Email`] || ''),
          despatchFrom: String(appParsed[`${p}DespatchFrom`] || ''),
          hsnCode: appParsed[`${p}HsnCode`] !== undefined ? String(appParsed[`${p}HsnCode`]) : '3604',
          licNo: String(appParsed[`${p}LicNo`] || ''),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_MODULE_PRINT_SETTINGS };
};

export const saveModulePrintSettings = (
  moduleKey: BillModuleKey,
  settings: ModulePrintSettings
): void => {
  const cfg = MODULE_SETTINGS_KEYS[moduleKey];
  try {
    localStorage.setItem(cfg.storageKey, JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent(cfg.eventName, { detail: settings }));
  } catch (err) {
    console.warn(`Failed to save ${moduleKey} print settings:`, err);
  }
};

export const buildModuleSettingsApiPayload = (
  moduleKey: BillModuleKey,
  settings: ModulePrintSettings
): Record<string, string> => {
  const p = MODULE_SETTINGS_KEYS[moduleKey].dbPrefix;
  return {
    [`${p}CompanyName`]: settings.companyName.trim(),
    [`${p}Tagline`]: settings.tagline.trim(),
    [`${p}Address`]: settings.address.trim(),
    [`${p}Gstin`]: settings.gstin.trim(),
    [`${p}Phone`]: settings.phone.trim(),
    [`${p}Email`]: settings.email.trim(),
    [`${p}DespatchFrom`]: settings.despatchFrom.trim(),
    [`${p}HsnCode`]: settings.hsnCode.trim(),
    [`${p}LicNo`]: settings.licNo.trim(),
  };
};

export const syncModulePrintSettingsFromRemote = (data: Record<string, any>): void => {
  if (!data || typeof data !== 'object') return;
  (['wholesale', 'estimate', 'salesInvoice'] as BillModuleKey[]).forEach((moduleKey) => {
    const cfg = MODULE_SETTINGS_KEYS[moduleKey];
    const p = cfg.dbPrefix;
    if (
      data[`${p}CompanyName`] ||
      data[`${p}Address`] ||
      data[`${p}Gstin`] ||
      data[`${p}Phone`] ||
      data[`${p}Email`] ||
      data[`${p}Tagline`] ||
      data[`${p}DespatchFrom`] ||
      data[`${p}HsnCode`] ||
      data[`${p}LicNo`]
    ) {
      saveModulePrintSettings(moduleKey, {
        companyName: String(data[`${p}CompanyName`] || ''),
        tagline: String(data[`${p}Tagline`] || ''),
        address: String(data[`${p}Address`] || ''),
        gstin: String(data[`${p}Gstin`] || ''),
        phone: String(data[`${p}Phone`] || ''),
        email: String(data[`${p}Email`] || ''),
        despatchFrom: String(data[`${p}DespatchFrom`] || ''),
        hsnCode: data[`${p}HsnCode`] !== undefined ? String(data[`${p}HsnCode`]) : '3604',
        licNo: String(data[`${p}LicNo`] || ''),
      });
    }
  });
};
