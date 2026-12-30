import { Inventory } from '../models/Inventory';
import { Product } from '../models/Product';
import PriceMap from '../models/PriceMap';
import { escapeRegex } from './ledgerUtils';

export interface GodownSyncItem {
  productId?: string;
  productName: string;
  slNo?: number;
  rate?: number;
  godownStock: number;
}

/**
 * Updates `quantity` in all PriceMap documents for multiple products in one pass
 * so Product - Price Map always matches Godown Stock (Cases).
 */
export async function syncGodownBulkToPriceMaps(items: GodownSyncItem[]): Promise<void> {
  if (!Array.isArray(items) || items.length === 0) return;

  const normalized = items
    .filter((it) => it && String(it.productName || '').trim() !== '')
    .map((it) => ({
      productId: it.productId ? String(it.productId) : '',
      productName: String(it.productName).trim(),
      cleanName: String(it.productName).trim().toLowerCase(),
      slNo: Number(it.slNo) || 0,
      rate: Number(it.rate) || 0,
      godownStock: Math.max(0, Number(it.godownStock) || 0),
    }));

  if (normalized.length === 0) return;

  const allMaps = await PriceMap.find({});
  if (!allMaps || allMaps.length === 0) return;

  for (const pm of allMaps) {
    const rates = Array.isArray(pm.rates) ? [...pm.rates] : [];
    let changed = false;

    for (const item of normalized) {
      const idx = rates.findIndex(
        (r: any) =>
          (item.productId && r.productId && String(r.productId) === item.productId) ||
          (r.productName && String(r.productName).trim().toLowerCase() === item.cleanName) ||
          (item.slNo > 0 && Number(r.code) === item.slNo)
      );

      if (idx !== -1) {
        if (Number(rates[idx].quantity) !== item.godownStock) {
          rates[idx].quantity = item.godownStock;
          changed = true;
        }
        if (item.productId && !rates[idx].productId) {
          rates[idx].productId = item.productId;
          changed = true;
        }
      } else if (item.slNo > 0 || item.productId) {
        rates.push({
          productId: item.productId,
          code: item.slNo || rates.length + 1,
          productName: item.productName,
          quantity: item.godownStock,
          rate: item.rate,
          estimateRate: item.rate,
          wholesaleRate: item.rate,
        });
        changed = true;
      }
    }

    if (changed) {
      rates.sort((a: any, b: any) => Number(a.code) - Number(b.code));
      pm.rates = rates;
      await pm.save();
    }
  }
}

export async function syncGodownToPriceMaps(item: GodownSyncItem): Promise<void> {
  return syncGodownBulkToPriceMaps([item]);
}

/**
 * Ensures an Inventory record exists and optionally sets godownStock and/or shopStock
 * without overwriting the other location.
 */
export async function upsertInventoryStock(params: {
  productName: string;
  sku?: string;
  category?: string;
  unit?: string;
  pcsPerCase?: number;
  rate?: number;
  mrp?: number;
  year?: number;
  godownStock?: number;
  shopStock?: number;
  defaultShopStock?: number;
}): Promise<any> {
  const cleanName = String(params.productName || '').trim();
  if (!cleanName) return null;

  let inv = await Inventory.findOne({
    productName: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') },
  });

  if (!inv) {
    const initialGodown =
      params.godownStock !== undefined ? Math.max(0, Number(params.godownStock) || 0) : 0;
    const initialShop =
      params.shopStock !== undefined
        ? Math.max(0, Number(params.shopStock) || 0)
        : Math.max(0, Number(params.defaultShopStock) || 0);
    const total = initialGodown + initialShop;

    inv = await Inventory.create({
      sku: params.sku || '',
      productName: cleanName,
      godownStock: initialGodown,
      shopStock: initialShop,
      totalStock: total,
      stock: total,
      unit: params.unit || 'Box',
      category: params.category || 'General',
      pcsPerCase: Math.max(0, Number(params.pcsPerCase) || 0),
      rate: Number(params.rate) || 0,
      mrp: Number(params.mrp) || 0,
      year: Number(params.year) || new Date().getFullYear(),
    } as any);
    return inv;
  }

  inv.productName = cleanName;
  if (params.sku !== undefined) inv.sku = params.sku;
  if (params.category !== undefined) inv.category = params.category;
  if (params.unit !== undefined) inv.unit = params.unit;
  if (params.pcsPerCase !== undefined) (inv as any).pcsPerCase = Math.max(0, Number(params.pcsPerCase) || 0);
  if (params.rate !== undefined) inv.rate = Number(params.rate) || 0;
  if (params.mrp !== undefined) inv.mrp = Number(params.mrp) || 0;
  if (params.godownStock !== undefined) inv.godownStock = Math.max(0, Number(params.godownStock) || 0);
  if (params.shopStock !== undefined) inv.shopStock = Math.max(0, Number(params.shopStock) || 0);

  const total = (Number(inv.godownStock) || 0) + (Number(inv.shopStock) || 0);
  inv.totalStock = total;
  inv.stock = total;
  await inv.save();
  return inv;
}

/**
 * Ensures a Product document exists and sets its `qty` strictly equal to `shopStock`
 * (Retail Sales stock).
 */
export async function syncShopStockWithProduct(params: {
  productId?: string;
  productName: string;
  sku?: string;
  category?: string;
  unit?: string;
  pcs?: number;
  rate?: number;
  mrp?: number;
  year?: number;
  shopStock: number;
}): Promise<any> {
  const cleanName = String(params.productName || '').trim();
  if (!cleanName) return null;

  let product =
    params.productId && !String(params.productId).startsWith('inv-')
      ? await Product.findById(params.productId)
      : null;

  if (!product) {
    product = await Product.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') },
    });
  }

  const nextQty = Math.max(0, Number(params.shopStock) || 0);

  if (!product) {
    const latestProd = await Product.findOne({}).sort({ slNo: -1 }).select('slNo').lean();
    const nextSlNo = (Number(latestProd?.slNo) || 0) + 1;
    product = await Product.create({
      slNo: nextSlNo,
      sku: params.sku || String(nextSlNo),
      name: cleanName,
      category: params.category || 'General',
      rate: Number(params.rate) || 0,
      mrp: Number(params.mrp) || 0,
      unit: params.unit || 'Box',
      qty: nextQty,
      pcs: Math.max(0, Number(params.pcs) || 0),
      isOutOfStock: nextQty <= 0,
      productType: 'Both',
      year: Number(params.year) || new Date().getFullYear(),
    });
    return product;
  }

  product.qty = nextQty;
  product.isOutOfStock = nextQty <= 0;
  if (params.pcs !== undefined && Number(params.pcs) > 0) {
    product.pcs = Number(params.pcs);
  }
  await product.save();
  return product;
}
