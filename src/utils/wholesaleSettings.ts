export interface WholesalePrintSettings {
  companyName: string;
  tagline: string;
  address: string;
  gstin: string;
  phone: string;
  despatchFrom: string;
  hsnCode: string;
}

export const WHOLESALE_SETTINGS_STORAGE_KEY = 'thulasi_wholesale_print_settings';
export const WHOLESALE_SETTINGS_UPDATED_EVENT = 'thulasi_wholesale_settings_updated';

export const DEFAULT_WHOLESALE_PRINT_SETTINGS: WholesalePrintSettings = {
  companyName: '',
  tagline: '',
  address: '',
  gstin: '',
  phone: '',
  despatchFrom: '',
  hsnCode: '3604',
};

export const getWholesalePrintSettings = (): WholesalePrintSettings => {
  try {
    const raw =
      localStorage.getItem(WHOLESALE_SETTINGS_STORAGE_KEY) ||
      localStorage.getItem('svm_wholesale_print_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        companyName: String(parsed.companyName || ''),
        tagline: String(parsed.tagline || ''),
        address: String(parsed.address || ''),
        gstin: String(parsed.gstin || ''),
        phone: String(parsed.phone || ''),
        despatchFrom: String(parsed.despatchFrom || ''),
        hsnCode: parsed.hsnCode !== undefined ? String(parsed.hsnCode) : '3604',
      };
    }

    // Also inspect synced app settings if wholesale fields exist on backend Settings
    const appRaw = localStorage.getItem('thulasi_app_settings');
    if (appRaw) {
      const appParsed = JSON.parse(appRaw);
      if (
        appParsed.wholesaleCompanyName ||
        appParsed.wholesaleAddress ||
        appParsed.wholesaleGstin ||
        appParsed.wholesalePhone ||
        appParsed.wholesaleHsnCode
      ) {
        return {
          companyName: String(appParsed.wholesaleCompanyName || ''),
          tagline: String(appParsed.wholesaleTagline || ''),
          address: String(appParsed.wholesaleAddress || ''),
          gstin: String(appParsed.wholesaleGstin || ''),
          phone: String(appParsed.wholesalePhone || ''),
          despatchFrom: String(appParsed.wholesaleDespatchFrom || ''),
          hsnCode: appParsed.wholesaleHsnCode !== undefined ? String(appParsed.wholesaleHsnCode) : '3604',
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_WHOLESALE_PRINT_SETTINGS };
};

export const saveWholesalePrintSettings = (settings: WholesalePrintSettings): void => {
  try {
    localStorage.setItem(WHOLESALE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent(WHOLESALE_SETTINGS_UPDATED_EVENT, { detail: settings }));
  } catch (err) {
    console.warn('Failed to save wholesale print settings:', err);
  }
};
