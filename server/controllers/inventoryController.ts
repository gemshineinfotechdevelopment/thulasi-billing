import type { Request, Response, NextFunction } from 'express';
import { Inventory } from '../models/Inventory';
import { Product } from '../models/Product';
import { PurchaseEntry } from '../models/PurchaseEntry';
import { PurchasePayment } from '../models/PurchasePayment';
import { escapeRegex } from '../utils/ledgerUtils';

async function ensureInventoryForProduct(productId?: string, productName?: string) {
  const cleanName = String(productName || '').trim();
  const product = productId
    ? await Product.findById(productId)
    : cleanName
      ? await Product.findOne({ name: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') } })
      : null;

  const lookupName = (product?.name || cleanName).trim();
  if (!lookupName) return { product: null, inv: null };

  let inv = await Inventory.findOne({
    productName: { $regex: new RegExp(`^${escapeRegex(lookupName)}$`, 'i') },
  });

  if (!inv) {
    const initialQty = typeof product?.qty === 'number' ? Math.max(0, product.qty) : 0;
    inv = await Inventory.create({
      sku: product?.sku || '',
      productName: lookupName,
      shopStock: initialQty,
      godownStock: 0,
      totalStock: initialQty,
      stock: initialQty,
      unit: product?.unit || 'Box',
      category: product?.category || 'General',
      rate: product?.rate || 0,
      mrp: product?.mrp || 0,
      year: Number(product?.year) || new Date().getFullYear(),
    });
  }

  return { product, inv };
}

async function applyStockDelta(
  productId: string | undefined,
  productName: string,
  deltaGodown: number,
  deltaShop: number
) {
  const { product, inv } = await ensureInventoryForProduct(productId, productName);
  if (!inv) return null;

  const godownBefore = Number(inv.godownStock) || 0;
  const shopBefore = Number(inv.shopStock) || 0;

  const godownAfter = Math.max(0, godownBefore + deltaGodown);
  const shopAfter = Math.max(0, shopBefore + deltaShop);
  const totalAfter = godownAfter + shopAfter;

  inv.godownStock = godownAfter;
  inv.shopStock = shopAfter;
  inv.totalStock = totalAfter;
  inv.stock = totalAfter;
  await inv.save();

  if (product) {
    product.qty = totalAfter;
    product.isOutOfStock = totalAfter <= 0;
    await product.save();
  }

  return { godownBefore, godownAfter, shopBefore, shopAfter, totalAfter, inv };
}

export const getInventorySummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { year } = req.query;
    const prodFilter: any = {};
    if (year && typeof year === 'string' && year !== 'ALL') {
      const yNum = Number(year);
      if (!isNaN(yNum)) {
        prodFilter.$or = [{ year: yNum }, { year: String(yNum) }];
      }
    }

    const [products, inventories] = await Promise.all([
      Product.find(prodFilter).lean().sort({ slNo: 1, name: 1 }),
      Inventory.find({}).lean(),
    ]);

    const invMap = new Map<string, any>();
    for (const inv of inventories) {
      const key = String(inv.productName || '').trim().toLowerCase();
      if (key && !invMap.has(key)) invMap.set(key, inv);
    }

    const seenKeys = new Set<string>();
    const rows = products.map((p: any) => {
      const key = String(p.name || '').trim().toLowerCase();
      seenKeys.add(key);
      const inv = invMap.get(key);
      const godownStock = inv ? Number(inv.godownStock) || 0 : 0;
      const shopStock = inv ? Number(inv.shopStock) || 0 : Number(p.qty) || 0;
      const totalStock = godownStock + shopStock;
      return {
        productId: String(p._id),
        slNo: p.slNo,
        sku: p.sku || '',
        productName: p.name,
        category: p.category || 'General',
        unit: p.unit || 'Box',
        pcs: Number(p.pcs) || Number(inv?.pcsPerCase) || 0,
        productType: p.productType || 'Retail',
        rate: Number(p.rate) || 0,
        godownStock,
        shopStock,
        totalStock,
        minStockAlert: inv ? Number(inv.minStockAlert) || 0 : 0,
      };
    });

    inventories.forEach((inv: any, idx: number) => {
      const key = String(inv.productName || '').trim().toLowerCase();
      if (!key || seenKeys.has(key)) return;
      seenKeys.add(key);
      const godownStock = Number(inv.godownStock) || 0;
      const shopStock = Number(inv.shopStock) || 0;
      rows.push({
        productId: `inv-${String(inv._id || idx)}`,
        slNo: rows.length + 1,
        sku: inv.sku || '',
        productName: inv.productName,
        category: inv.category || 'General',
        unit: inv.unit || 'Box',
        pcs: Number(inv.pcsPerCase) || 0,
        productType: 'Retail',
        rate: Number(inv.rate) || 0,
        godownStock,
        shopStock,
        totalStock: godownStock + shopStock,
        minStockAlert: Number(inv.minStockAlert) || 0,
      });
    });

    res.status(200).json({ success: true, count: rows.length, data: rows });
  } catch (error) {
    next(error);
  }
};

export const getPurchaseEntries = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { year } = req.query;
    const filter: any = {};
    if (year && typeof year === 'string' && year !== 'ALL') {
      const yNum = Number(year);
      if (!isNaN(yNum)) filter.year = yNum;
    }

    const entries = await PurchaseEntry.find(filter).sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: entries.length, data: entries });
  } catch (error) {
    next(error);
  }
};

export const createPurchaseEntry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { purchaseNo, date, supplierName, invoiceNo, destination, items, notes, year } = req.body;
    const dest: 'Godown' | 'Shop' = destination === 'Shop' ? 'Shop' : 'Godown';

    if (!supplierName || !String(supplierName).trim()) {
      res.status(400).json({ success: false, error: 'Supplier Name is required.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ success: false, error: 'At least one purchase item is required.' });
      return;
    }

    let finalPurchaseNo = String(purchaseNo || '').trim();
    if (!finalPurchaseNo) {
      const latest = await PurchaseEntry.find({}, 'purchaseNo').lean();
      let maxNum = 1000;
      for (const p of latest) {
        const m = String(p.purchaseNo || '').match(/\d+/);
        if (m) {
          const n = parseInt(m[0], 10);
          if (n > maxNum) maxNum = n;
        }
      }
      finalPurchaseNo = `PUR-${maxNum + 1}`;
    }

    const sanitizedItems = items
      .filter((it: any) => it && String(it.productName || '').trim() && Number(it.quantity) > 0)
      .map((it: any) => {
        const qty = Number(it.quantity) || 0;
        const rate = Number(it.rate) || 0;
        const amount = Number(it.amount) || qty * rate;
        return {
          productId: it.productId ? String(it.productId) : '',
          productName: String(it.productName).trim(),
          sku: String(it.sku || ''),
          category: String(it.category || 'General'),
          unit: String(it.unit || (dest === 'Shop' ? 'Pcs' : 'Case')),
          quantity: qty,
          pcs: Number(it.pcs) || 0,
          rate,
          amount,
        };
      });

    if (sanitizedItems.length === 0) {
      res.status(400).json({ success: false, error: 'Valid product items with quantity > 0 are required.' });
      return;
    }

    const totalAmount = sanitizedItems.reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0);
    const entry = await PurchaseEntry.create({
      purchaseNo: finalPurchaseNo,
      date: date || new Date().toISOString().split('T')[0],
      supplierName: String(supplierName).trim(),
      invoiceNo: String(invoiceNo || '').trim(),
      destination: dest,
      items: sanitizedItems,
      totalAmount,
      notes: String(notes || '').trim(),
      year: Number(year) || new Date().getFullYear(),
    });

    for (const item of sanitizedItems) {
      await applyStockDelta(
        item.productId || undefined,
        item.productName,
        dest === 'Godown' ? item.quantity : 0,
        dest === 'Shop' ? item.quantity : 0
      );
    }

    res.status(201).json({ success: true, data: entry });
  } catch (error) {
    next(error);
  }
};

export const updatePurchaseEntry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const existing = await PurchaseEntry.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Purchase entry not found.' });
      return;
    }

    const { purchaseNo, date, supplierName, invoiceNo, destination, items, notes, year } = req.body;
    const dest: 'Godown' | 'Shop' = destination === 'Shop' ? 'Shop' : 'Godown';

    if (!supplierName || !String(supplierName).trim()) {
      res.status(400).json({ success: false, error: 'Supplier Name is required.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ success: false, error: 'At least one purchase item is required.' });
      return;
    }

    const sanitizedItems = items
      .filter((it: any) => it && String(it.productName || '').trim() && Number(it.quantity) > 0)
      .map((it: any) => {
        const qty = Number(it.quantity) || 0;
        const rate = Number(it.rate) || 0;
        const amount = Math.round(qty * rate * 100) / 100;
        return {
          productId: it.productId ? String(it.productId) : '',
          productName: String(it.productName).trim(),
          sku: String(it.sku || ''),
          category: String(it.category || 'General'),
          unit: String(it.unit || (dest === 'Shop' ? 'Pcs' : 'Case')),
          quantity: qty,
          pcs: Number(it.pcs) || 0,
          rate,
          amount,
        };
      });

    if (sanitizedItems.length === 0) {
      res.status(400).json({ success: false, error: 'Valid product items with quantity > 0 are required.' });
      return;
    }

    // Reverse old stock impact first
    for (const oldItem of existing.items || []) {
      await applyStockDelta(
        oldItem.productId || undefined,
        oldItem.productName,
        existing.destination === 'Godown' ? -oldItem.quantity : 0,
        existing.destination === 'Shop' ? -oldItem.quantity : 0
      );
    }

    const totalAmount = sanitizedItems.reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0);
    existing.purchaseNo = String(purchaseNo || existing.purchaseNo || '').trim() || existing.purchaseNo;
    existing.date = date || existing.date;
    existing.supplierName = String(supplierName).trim();
    existing.invoiceNo = String(invoiceNo || '').trim();
    existing.destination = dest;
    existing.items = sanitizedItems;
    existing.totalAmount = totalAmount;
    existing.notes = String(notes || '').trim();
    if (year !== undefined) existing.year = Number(year) || existing.year;

    await existing.save();

    // Apply new stock impact
    for (const newItem of sanitizedItems) {
      await applyStockDelta(
        newItem.productId || undefined,
        newItem.productName,
        dest === 'Godown' ? newItem.quantity : 0,
        dest === 'Shop' ? newItem.quantity : 0
      );
    }

    res.status(200).json({ success: true, data: existing });
  } catch (error) {
    next(error);
  }
};

export const deletePurchaseEntry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const entry = await PurchaseEntry.findById(req.params.id);
    if (!entry) {
      res.status(404).json({ success: false, error: 'Purchase entry not found.' });
      return;
    }

    for (const item of entry.items || []) {
      await applyStockDelta(
        item.productId || undefined,
        item.productName,
        entry.destination === 'Godown' ? -item.quantity : 0,
        entry.destination === 'Shop' ? -item.quantity : 0
      );
    }

    await PurchasePayment.deleteMany({ purchaseId: entry._id });
    await PurchaseEntry.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};

export const updateStockItem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { productId, productName, location, stockValue, minStockAlert, pcsPerCase } = req.body;
    const loc: 'Godown' | 'Shop' = location === 'Godown' ? 'Godown' : 'Shop';
    const nextVal = Math.max(0, Number(stockValue) || 0);

    const validProdId = productId && !String(productId).startsWith('inv-') ? String(productId) : undefined;
    const { product, inv } = await ensureInventoryForProduct(validProdId, productName);
    if (!inv) {
      res.status(404).json({ success: false, error: 'Product inventory record not found.' });
      return;
    }

    if (loc === 'Godown') {
      inv.godownStock = nextVal;
    } else {
      inv.shopStock = nextVal;
    }

    if (minStockAlert !== undefined && !isNaN(Number(minStockAlert))) {
      inv.minStockAlert = Math.max(0, Number(minStockAlert));
    }
    if (pcsPerCase !== undefined && !isNaN(Number(pcsPerCase))) {
      (inv as any).pcsPerCase = Math.max(0, Number(pcsPerCase));
      if (product) {
        product.pcs = Math.max(0, Number(pcsPerCase));
      }
    }

    const totalAfter = (Number(inv.godownStock) || 0) + (Number(inv.shopStock) || 0);
    inv.totalStock = totalAfter;
    inv.stock = totalAfter;
    await inv.save();

    if (product) {
      product.qty = totalAfter;
      product.isOutOfStock = totalAfter <= 0;
      await product.save();
    }

    res.status(200).json({
      success: true,
      data: {
        productName: inv.productName,
        godownStock: Number(inv.godownStock) || 0,
        shopStock: Number(inv.shopStock) || 0,
        totalStock: totalAfter,
        minStockAlert: Number(inv.minStockAlert) || 0,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const transferGodownToShop = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { productId, productName, casesToTransfer, pcsPerCase } = req.body;
    const casesNum = Math.max(0, Number(casesToTransfer) || 0);
    const pcsMultiplier = Math.max(1, Number(pcsPerCase) || 1);

    if (casesNum <= 0) {
      res.status(400).json({ success: false, error: 'Cases to transfer must be greater than 0.' });
      return;
    }

    const validProdId = productId && !String(productId).startsWith('inv-') ? String(productId) : undefined;
    const { product, inv } = await ensureInventoryForProduct(validProdId, productName);
    if (!inv) {
      res.status(404).json({ success: false, error: 'Product inventory record not found.' });
      return;
    }

    const currentGodown = Number(inv.godownStock) || 0;
    if (casesNum > currentGodown) {
      res.status(400).json({
        success: false,
        error: `Only ${currentGodown} Case(s) available in Godown for "${inv.productName}".`,
      });
      return;
    }

    const pcsToAdd = Math.round(casesNum * pcsMultiplier * 100) / 100;
    inv.godownStock = Math.max(0, currentGodown - casesNum);
    inv.shopStock = (Number(inv.shopStock) || 0) + pcsToAdd;
    (inv as any).pcsPerCase = pcsMultiplier;
    const totalAfter = (Number(inv.godownStock) || 0) + (Number(inv.shopStock) || 0);
    inv.totalStock = totalAfter;
    inv.stock = totalAfter;
    await inv.save();

    if (product) {
      product.pcs = pcsMultiplier;
      product.qty = totalAfter;
      product.isOutOfStock = totalAfter <= 0;
      await product.save();
    }

    res.status(200).json({
      success: true,
      message: `Moved ${casesNum} Case(s) (${pcsToAdd} Pcs) from Godown to Shop.`,
      data: {
        productName: inv.productName,
        godownStock: Number(inv.godownStock) || 0,
        shopStock: Number(inv.shopStock) || 0,
        totalStock: totalAfter,
      },
    });
  } catch (error) {
    next(error);
  }
};
