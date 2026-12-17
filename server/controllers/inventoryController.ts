import type { Request, Response, NextFunction } from 'express';
import { Inventory } from '../models/Inventory';
import { Product } from '../models/Product';
import { PurchaseEntry } from '../models/PurchaseEntry';
import { StockTransfer } from '../models/StockTransfer';
import { escapeRegex } from '../utils/ledgerUtils';

/**
 * Ensures an Inventory record exists for the given product and returns both documents.
 */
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

/**
 * Applies godown/shop deltas to Inventory and syncs Product.qty.
 */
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

    const rows = products.map((p: any) => {
      const key = String(p.name || '').trim().toLowerCase();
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
        productType: p.productType || 'Retail',
        rate: Number(p.rate) || 0,
        godownStock,
        shopStock,
        totalStock,
      };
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
          unit: String(it.unit || 'Box'),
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

    await PurchaseEntry.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};

export const getStockTransfers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { year, direction } = req.query;
    const filter: any = {};
    if (year && typeof year === 'string' && year !== 'ALL') {
      const yNum = Number(year);
      if (!isNaN(yNum)) filter.year = yNum;
    }
    if (direction === 'GODOWN_TO_SHOP' || direction === 'SHOP_TO_GODOWN') {
      filter.direction = direction;
    }

    const transfers = await StockTransfer.find(filter).sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: transfers.length, data: transfers });
  } catch (error) {
    next(error);
  }
};

export const createStockTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { transferNo, date, direction, productId, productName, sku, unit, quantity, remarks, year } = req.body;
    const qty = Number(quantity) || 0;

    if (direction !== 'GODOWN_TO_SHOP' && direction !== 'SHOP_TO_GODOWN') {
      res.status(400).json({ success: false, error: 'Direction must be GODOWN_TO_SHOP or SHOP_TO_GODOWN.' });
      return;
    }
    if (!productName || !String(productName).trim()) {
      res.status(400).json({ success: false, error: 'Product Name is required.' });
      return;
    }
    if (qty <= 0) {
      res.status(400).json({ success: false, error: 'Transfer quantity must be greater than 0.' });
      return;
    }

    const { inv } = await ensureInventoryForProduct(productId, productName);
    if (!inv) {
      res.status(404).json({ success: false, error: 'Product inventory record could not be resolved.' });
      return;
    }

    const godownBefore = Number(inv.godownStock) || 0;
    const shopBefore = Number(inv.shopStock) || 0;

    if (direction === 'GODOWN_TO_SHOP' && godownBefore < qty) {
      res.status(400).json({
        success: false,
        error: `Insufficient Godown stock for "${inv.productName}". Available: ${godownBefore}, Requested: ${qty}.`,
      });
      return;
    }
    if (direction === 'SHOP_TO_GODOWN' && shopBefore < qty) {
      res.status(400).json({
        success: false,
        error: `Insufficient Shop stock for "${inv.productName}". Available: ${shopBefore}, Requested: ${qty}.`,
      });
      return;
    }

    let finalTransferNo = String(transferNo || '').trim();
    if (!finalTransferNo) {
      const latest = await StockTransfer.find({}, 'transferNo').lean();
      let maxNum = 1000;
      for (const t of latest) {
        const m = String(t.transferNo || '').match(/\d+/);
        if (m) {
          const n = parseInt(m[0], 10);
          if (n > maxNum) maxNum = n;
        }
      }
      finalTransferNo = `TRF-${maxNum + 1}`;
    }

    const deltaGodown = direction === 'GODOWN_TO_SHOP' ? -qty : qty;
    const deltaShop = direction === 'GODOWN_TO_SHOP' ? qty : -qty;
    const updated = await applyStockDelta(productId, inv.productName, deltaGodown, deltaShop);

    const transfer = await StockTransfer.create({
      transferNo: finalTransferNo,
      date: date || new Date().toISOString().split('T')[0],
      direction,
      productId: productId ? String(productId) : '',
      productName: inv.productName,
      sku: String(sku || inv.sku || ''),
      unit: String(unit || inv.unit || 'Box'),
      quantity: qty,
      godownBefore,
      godownAfter: updated?.godownAfter ?? godownBefore + deltaGodown,
      shopBefore,
      shopAfter: updated?.shopAfter ?? shopBefore + deltaShop,
      remarks: String(remarks || '').trim(),
      year: Number(year) || new Date().getFullYear(),
    });

    res.status(201).json({ success: true, data: transfer });
  } catch (error) {
    next(error);
  }
};

export const deleteStockTransfer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const trf = await StockTransfer.findById(req.params.id);
    if (!trf) {
      res.status(404).json({ success: false, error: 'Stock transfer record not found.' });
      return;
    }

    const reverseGodown = trf.direction === 'GODOWN_TO_SHOP' ? trf.quantity : -trf.quantity;
    const reverseShop = trf.direction === 'GODOWN_TO_SHOP' ? -trf.quantity : trf.quantity;
    await applyStockDelta(trf.productId || undefined, trf.productName, reverseGodown, reverseShop);

    await StockTransfer.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};
