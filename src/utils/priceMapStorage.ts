import { InventoryApi, PriceMapsApi, ProductsApi, type PriceMapRecord, type PriceMapRateItem } from '../services/api';

export const DEFAULT_PRICE_MAP_NAMES: string[] = [];

export const REFERENCE_RETAIL_PRODUCTS: PriceMapRateItem[] = [];

export const PRICEMAP_CHANGE_EVENT = 'thulasi_pricemaps_updated';

const getStorageKey = (year?: number | string) => `thulasi_pricemaps_${year || 'all'}`;

const normalizeLegacyMapNames = (maps: PriceMapRecord[]): PriceMapRecord[] => {
  const hasThulasi = maps.some((m) => (m.name || '').trim().toLowerCase() === 'thulasi');
  if (hasThulasi) return maps;
  return maps.map((m) =>
    (m.name || '').trim().toLowerCase() === 'svm' ? { ...m, name: 'Thulasi' } : m
  );
};

export const getLocalPriceMaps = (year?: number | string): PriceMapRecord[] => {
  try {
    const primaryRaw = localStorage.getItem(getStorageKey(year));
    if (primaryRaw !== null) {
      const parsed = JSON.parse(primaryRaw);
      return Array.isArray(parsed) && parsed.length > 0 ? normalizeLegacyMapNames(parsed) : [];
    }
    const legacyRaw = localStorage.getItem(`svm_pricemaps_${year || 'all'}`);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed) && parsed.length > 0) return normalizeLegacyMapNames(parsed);
    }
  } catch (e) {
    console.warn('Failed to parse price maps from localStorage', e);
  }

  return [];
};

export const saveLocalPriceMaps = (maps: PriceMapRecord[], year?: number | string, silent: boolean = false) => {
  try {
    localStorage.setItem(getStorageKey(year), JSON.stringify(maps));
    if (!silent) {
      window.dispatchEvent(new CustomEvent(PRICEMAP_CHANGE_EVENT, { detail: { maps, year } }));
    }
  } catch (e) {
    console.warn('Failed to save price maps to localStorage', e);
  }
};

export const fetchPriceMaps = async (year?: number | string): Promise<PriceMapRecord[]> => {
  try {
    const res = await PriceMapsApi.getAll(year);
    const data = Array.isArray(res) ? res : (res as any)?.data || [];
    const normalized = data.length > 0 ? normalizeLegacyMapNames(data) : [];
    saveLocalPriceMaps(normalized, year, true);
    return normalized;
  } catch (err) {
    console.warn('API call failed for PriceMaps, falling back to local storage:', err);
  }
  return getLocalPriceMaps(year);
};

export const syncPriceMaps = async (
  maps: PriceMapRecord[],
  year?: number | string,
  activeMapName?: string
): Promise<boolean> => {
  saveLocalPriceMaps(maps, year);
  try {
    const saved = await PriceMapsApi.saveAll(maps, year, activeMapName);
    const savedList = Array.isArray(saved) ? saved : (saved as any)?.data;
    if (Array.isArray(savedList)) {
      saveLocalPriceMaps(savedList, year, true);
    }
    return true;
  } catch (err) {
    console.warn('Could not sync PriceMaps to remote API:', err);
    return false;
  }
};

/**
 * Completely removes a product from ALL price maps in local storage & triggers updates
 */
export const removeProductFromAllPriceMaps = (
  productId?: string,
  productName?: string,
  year?: number | string
): PriceMapRecord[] => {
  const cleanName = (productName || '').trim().toLowerCase();
  const idStr = productId ? String(productId) : '';
  const maps = getLocalPriceMaps(year);

  const updated = maps.map((pm) => ({
    ...pm,
    rates: (pm.rates || []).filter((r) => {
      const idMatches = Boolean(idStr && r.productId && String(r.productId) === idStr);
      const nameMatches = Boolean(cleanName && r.productName && r.productName.trim().toLowerCase() === cleanName);
      return !idMatches && !nameMatches;
    }),
  }));

  saveLocalPriceMaps(updated, year);
  return updated;
};

/**
 * Updates a product in ALL price maps while strictly preserving each price map's individual custom rate
 */
export const updateProductInAllPriceMaps = (
  product: {
    id?: string;
    _id?: string;
    name: string;
    slNo: number;
    qty?: number;
    rate?: number;
    estimateRate?: number;
    wholesaleRate?: number;
  },
  oldName?: string,
  year?: number | string,
  overwriteRate: boolean = false,
  overwriteQty: boolean = false
): PriceMapRecord[] => {
  const idStr = String(product._id || product.id || '');
  const cleanName = product.name.trim();
  const oldClean = (oldName || cleanName).trim().toLowerCase();
  const maps = getLocalPriceMaps(year);

  const updated = maps.map((pm) => {
    const rates = pm.rates || [];
    let found = false;
    const updatedRates = rates.map((r) => {
      const isMatch =
        (idStr && r.productId && String(r.productId) === idStr) ||
        (r.productName && r.productName.trim().toLowerCase() === oldClean) ||
        (Number(r.code) === Number(product.slNo));

      if (isMatch) {
        found = true;
        const estRate = overwriteRate
          ? (product.estimateRate ?? product.rate ?? 0)
          : r.estimateRate !== undefined && r.estimateRate !== null && r.estimateRate > 0
          ? r.estimateRate
          : r.rate !== undefined && r.rate !== null && r.rate > 0
          ? r.rate
          : product.estimateRate || product.rate || 0;
        const whRate =
          r.wholesaleRate !== undefined && r.wholesaleRate !== null && r.wholesaleRate > 0
            ? r.wholesaleRate
            : r.rate !== undefined && r.rate !== null && r.rate > 0
            ? r.rate
            : product.wholesaleRate || product.rate || 0;
        return {
          ...r,
          productId: idStr || r.productId,
          productName: cleanName,
          code: product.slNo,
          quantity: overwriteQty
            ? (typeof product.qty === 'number' ? Math.max(0, product.qty) : 0)
            : (typeof r.quantity === 'number' ? Math.max(0, r.quantity) : 0),
          rate: estRate,
          estimateRate: estRate,
          wholesaleRate: whRate,
        };
      }
      return r;
    });

    if (!found) {
      const est = product.estimateRate ?? product.rate ?? 0;
      const wh = product.wholesaleRate ?? product.rate ?? 0;
      updatedRates.push({
        productId: idStr,
        code: product.slNo,
        productName: cleanName,
        quantity: overwriteQty && typeof product.qty === 'number' ? Math.max(0, product.qty) : 0,
        rate: est,
        estimateRate: est,
        wholesaleRate: wh,
      });
    }

    updatedRates.sort((a, b) => Number(a.code) - Number(b.code));
    return { ...pm, rates: updatedRates };
  });

  saveLocalPriceMaps(updated, year);
  return updated;
};

/**
 * Adds stock quantity directly from billing screens (Wholesale / Estimate / Sales Invoice)
 * Wholesale updates Godown Stock (Case) + Price Maps; Retail/Estimate updates Shop Stock (Pcs) + Product Master.
 */
export const quickAddProductStock = async (params: {
  productId?: string;
  name: string;
  slNo?: number | string;
  rate?: number;
  currentDbQty: number;
  addQty: number;
  year?: number | string;
  target?: 'RETAIL' | 'WHOLESALE';
}): Promise<number> => {
  const newDbQty = Math.max(0, Math.round((Number(params.currentDbQty) || 0) + params.addQty));
  let resolvedId = params.productId ? String(params.productId) : '';

  if (params.target === 'WHOLESALE') {
    await InventoryApi.updateStock({
      productId: resolvedId && !resolvedId.startsWith('prod-') ? resolvedId : undefined,
      productName: params.name,
      location: 'Godown',
      stockValue: newDbQty,
    });
    updateProductInAllPriceMaps(
      {
        id: resolvedId,
        _id: resolvedId,
        name: params.name,
        slNo: Number(params.slNo) || 0,
        qty: newDbQty,
        rate: params.rate,
      },
      params.name,
      params.year,
      false,
      true
    );
    window.dispatchEvent(new Event('thulasi_products_updated'));
    return newDbQty;
  }

  if (!resolvedId || resolvedId.startsWith('prod-')) {
    const allProds = await ProductsApi.getAll(undefined, params.year).catch(() => []);
    const cleanName = params.name.trim().toLowerCase();
    const match = (Array.isArray(allProds) ? allProds : []).find(
      (p: any) =>
        (p.name && String(p.name).trim().toLowerCase() === cleanName) ||
        (params.slNo !== undefined && Number(p.slNo) === Number(params.slNo))
    );
    if (match) {
      resolvedId = String(match._id || match.id || '');
    }
  }

  if (resolvedId && !resolvedId.startsWith('prod-')) {
    await ProductsApi.update(resolvedId, {
      qty: newDbQty,
      isOutOfStock: newDbQty <= 0,
    });
  } else {
    throw new Error(`Could not locate "${params.name}" in Product Master.`);
  }

  window.dispatchEvent(new Event('thulasi_products_updated'));
  return newDbQty;
};

/**
 * Adds a new product to ALL price maps with initial Estimate & Wholesale rates
 */
export const addProductToAllPriceMaps = (
  product: {
    id?: string;
    _id?: string;
    name: string;
    slNo: number;
    qty?: number;
    rate?: number;
    estimateRate?: number;
    wholesaleRate?: number;
  },
  year?: number | string
): PriceMapRecord[] => {
  const idStr = String(product._id || product.id || '');
  const cleanName = product.name.trim();
  const maps = getLocalPriceMaps(year);
  const est = product.estimateRate ?? product.rate ?? 0;
  const wh = product.wholesaleRate ?? product.rate ?? 0;

  const updated = maps.map((pm) => {
    const rates = pm.rates || [];
    const exists = rates.some(
      (r) =>
        (idStr && r.productId && String(r.productId) === idStr) ||
        (r.productName && r.productName.trim().toLowerCase() === cleanName.toLowerCase())
    );

    if (exists) {
      return pm;
    }

    const newRates = [
      ...rates,
      {
        productId: idStr,
        code: product.slNo,
        productName: cleanName,
        quantity: typeof product.qty === 'number' ? Math.max(0, product.qty) : 0,
        rate: est,
        estimateRate: est,
        wholesaleRate: wh,
      },
    ].sort((a, b) => Number(a.code) - Number(b.code));

    return { ...pm, rates: newRates };
  });

  saveLocalPriceMaps(updated, year);
  return updated;
};

