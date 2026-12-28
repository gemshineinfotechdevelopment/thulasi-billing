import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Particular } from '../models/Particular';
import { AccountLedger } from '../models/AccountLedger';
import { Customer } from '../models/Customer';
import { WholesaleCustomer } from '../models/WholesaleCustomer';
import PriceList from '../models/PriceList';
import { Product } from '../models/Product';
import { Inventory } from '../models/Inventory';
import { escapeRegex, recalculateCustomerBalance } from '../utils/ledgerUtils';
import {
  removeWholesaleBillLedgerEntry,
  runWithOptionalTransaction,
  upsertWholesaleBillLedgerEntry,
} from '../utils/wholesaleLedgerUtils';
import { isCloudinaryConfigured, uploadToCloudinary, deleteFromCloudinary } from '../config/cloudinary';
import { extractYearFromDate, getFinancialYear } from '../utils/yearUtils';

// Stock lookup helper by name (case-insensitive) or slNo fallback
const findProductForStock = async (item: any) => {
  const rawName = String(item.particular || item.name || '').trim();
  if (rawName) {
    const escaped = escapeRegex(rawName);
    const byName = await Product.findOne({
      name: { $regex: new RegExp(`^${escaped}$`, 'i') },
    });
    if (byName) return byName;
  }
  const slNum = Number(item.code || item.slNo);
  if (Number.isFinite(slNum) && slNum > 0) {
    return Product.findOne({ slNo: slNum });
  }
  return null;
};

// Validate requested quantities do not exceed available product stock
const validateStockAvailability = async (
  newProducts: any[],
  existingProducts: any[] = []
): Promise<{ ok: boolean; error?: string }> => {
  if (!Array.isArray(newProducts) || newProducts.length === 0) return { ok: true };

  const prevQtyByProductId = new Map<string, number>();
  for (const prevItem of existingProducts || []) {
    const prevQty = parseFloat(String(prevItem?.quantity || 0)) || 0;
    if (prevQty <= 0) continue;
    const prod = await findProductForStock(prevItem);
    if (prod) {
      const pid = String(prod._id);
      prevQtyByProductId.set(pid, (prevQtyByProductId.get(pid) || 0) + prevQty);
    }
  }

  const reqByProductId = new Map<string, { prod: any; totalRequested: number }>();
  for (const item of newProducts) {
    const reqQty = parseFloat(String(item?.quantity || 0)) || 0;
    if (reqQty <= 0) continue;
    const prod = await findProductForStock(item);
    if (!prod) continue;
    const pid = String(prod._id);
    const entry = reqByProductId.get(pid) || { prod, totalRequested: 0 };
    entry.totalRequested += reqQty;
    reqByProductId.set(pid, entry);
  }

  for (const [pid, { prod, totalRequested }] of reqByProductId.entries()) {
    const currentDbQty = typeof prod.qty === 'number' ? prod.qty : 0;
    const restoredFromExisting = prevQtyByProductId.get(pid) || 0;
    const maxAllowed = currentDbQty + restoredFromExisting;
    if (totalRequested > maxAllowed) {
      return {
        ok: false,
        error:
          maxAllowed <= 0
            ? `"${prod.name}" is Out of Stock (0 qty available).`
            : `Only ${maxAllowed} qty available for "${prod.name}" (Requested: ${totalRequested}).`,
      };
    }
  }

  return { ok: true };
};

// Stock adjustment helper: Deduct (-1) or Restore (+1)
// User requirement: Stock should never be negative (epavume stock negative la iruka kudathu)
const adjustStock = async (products: any[], multiplier: number): Promise<void> => {
  if (!products || !Array.isArray(products) || products.length === 0) return;

  for (const item of products) {
    const rawName = String(item.particular || item.name || '').trim();
    if (!rawName) continue;
    const soldQty = parseFloat(String(item.quantity || 0)) || 0;
    const soldPcs = parseFloat(String(item.pcs || 0)) || 0;
    if (soldQty <= 0 && soldPcs <= 0) continue;

    try {
      const product = await findProductForStock(item);
      const lookupName = product?.name || rawName;
      const escaped = escapeRegex(lookupName);

      if (product) {
        if (soldQty > 0) {
          const currentQty = typeof product.qty === 'number' ? product.qty : 0;
          const newQty = multiplier < 0 ? Math.max(0, currentQty - soldQty) : currentQty + soldQty;
          product.qty = newQty;
          product.isOutOfStock = newQty <= 0;
        }

        if (soldPcs > 0) {
          const currentPcs = typeof product.pcs === 'number' ? product.pcs : 0;
          const newPcs = multiplier < 0 ? Math.max(0, currentPcs - soldPcs) : currentPcs + soldPcs;
          product.pcs = newPcs;
          if (newPcs <= 0 && (!product.qty || product.qty <= 0)) {
            product.isOutOfStock = true;
          }
        }

        await product.save();
      }

      // Also adjust Inventory collection if document exists
      const invItem = await Inventory.findOne({
        productName: { $regex: new RegExp(`^${escaped}$`, 'i') },
      });
      if (invItem) {
        const curStock = typeof invItem.totalStock === 'number' ? invItem.totalStock : (typeof invItem.stock === 'number' ? invItem.stock : 0);
        const updatedStock = multiplier < 0 ? Math.max(0, curStock - soldQty) : curStock + soldQty;
        invItem.totalStock = updatedStock;
        invItem.stock = updatedStock;
        await invItem.save();
      }
    } catch (err) {
      console.warn(`[Stock Adjustment Warning] Could not adjust stock for "${rawName}":`, err);
    }
  }
};

export const getParticulars = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { customerName, billType, year, billNo } = req.query;
    const filter: any = {};
    const andConditions: any[] = [];

    // Filter by Financial / Calendar Year if specified
    if (year && typeof year === 'string' && year.trim() !== '' && year.toUpperCase() !== 'ALL') {
      const parsedYear = parseInt(year, 10);
      if (!isNaN(parsedYear)) {
        andConditions.push({
          $or: [
            { year: parsedYear },
            { year: String(parsedYear) },
            { date: { $regex: new RegExp(String(parsedYear)) } },
          ],
        });
      }
    }

    // Filter by Bill No if specified (supports exact string, regex, or numeric format)
    if (billNo && typeof billNo === 'string' && billNo.trim() !== '') {
      const trimmedNo = billNo.trim();
      const numVal = parseInt(trimmedNo, 10);
      const billNoConditions: any[] = [
        { billNo: trimmedNo },
        { billNo: { $regex: new RegExp(`^${escapeRegex(trimmedNo)}$`, 'i') } },
      ];
      if (!isNaN(numVal)) {
        billNoConditions.push({ billNo: numVal });
      }
      andConditions.push({ $or: billNoConditions });
    }

    // 2. Customer Name Filter
    if (customerName && typeof customerName === 'string' && customerName.trim() !== '' && customerName.toLowerCase() !== 'all') {
      andConditions.push({
        customerName: { $regex: new RegExp(`^${escapeRegex(customerName.trim())}$`, 'i') },
      });
    }

    // 3. Bill Type Filter (GST / REGULAR / QUOTATION)
    if (billType && typeof billType === 'string' && billType.trim() !== '' && billType.toLowerCase() !== 'all') {
      const bType = billType.trim().toUpperCase();
      if (bType === 'GST') {
        andConditions.push({
          $or: [{ billType: 'GST' }, { billNo: { $regex: /^GST/i } }],
        });
      } else if (bType === 'QUOTATION') {
        andConditions.push({
          billType: 'QUOTATION',
        });
      } else if (bType === 'REGULAR' || bType === 'ESTIMATE') {
        andConditions.push({
          billType: { $nin: ['GST', 'QUOTATION'] },
          billNo: { $not: { $regex: /^GST/i } },
        });
      } else {
        andConditions.push({ billType: bType });
      }
    }

    if (andConditions.length > 0) {
      filter.$and = andConditions;
    }

    const particulars = await Particular.find(filter).sort({ createdAt: -1, _id: -1 });
    res.status(200).json({ success: true, count: particulars.length, data: particulars });
  } catch (error) {
    next(error);
  }
};

export const getCustomerBillingHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const customerName = String(req.query.customerName || req.params.customerName || '').trim();
    const currentYear = Number(req.query.currentYear || req.query.year) || new Date().getFullYear();

    if (!customerName) {
      res.status(200).json({ success: true, data: { hasPreviousBills: false, currentYear, previousYears: [] } });
      return;
    }

    const bills = await Particular.find({
      customerName: { $regex: new RegExp(`^${escapeRegex(customerName)}$`, 'i') },
    }).lean();

    const yearCounts = new Map<number, number>();
    for (const b of bills) {
      const bYear = Number(b.year) || getFinancialYear(b.date || b.createdAt, currentYear);
      if (bYear < currentYear) {
        yearCounts.set(bYear, (yearCounts.get(bYear) || 0) + 1);
      }
    }

    const previousYears = Array.from(yearCounts.entries())
      .map(([yr, billCount]) => ({ year: yr, billCount }))
      .sort((a, b) => b.year - a.year);

    res.status(200).json({
      success: true,
      data: {
        hasPreviousBills: previousYears.length > 0,
        currentYear,
        previousYears,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getParticularById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const particular = await Particular.findById(req.params.id);
    if (!particular) {
      res.status(404).json({ success: false, error: 'Particular bill not found' });
      return;
    }
    res.status(200).json({ success: true, data: particular });
  } catch (error) {
    next(error);
  }
};

export const getNextBillNo = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const type = (req.query.type as string || '').toUpperCase();
    const rawDate = req.query.date as string | undefined;
    const inputYear = req.query.year ? parseInt(String(req.query.year), 10) : undefined;

    // Determine target financial year (April 1 to March 31)
    const currentCalendarYear = new Date().getFullYear();
    const financialYear = rawDate
      ? getFinancialYear(rawDate)
      : inputYear && !isNaN(inputYear) && !(type === 'GST' && inputYear === currentCalendarYear)
      ? inputYear
      : getFinancialYear(new Date());

    if (type === 'GST') {
      const allGstBills = await Particular.find({
        $or: [{ billType: 'GST' }, { billNo: { $regex: /^GST/i } }]
      }, 'billNo date year createdAt');

      let maxNum = 0;
      for (const p of allGstBills) {
        const billFY = p.date
          ? getFinancialYear(p.date)
          : (p.year ? Number(p.year) : getFinancialYear(p.createdAt));
        if (billFY === financialYear && p.billNo) {
          const match = p.billNo.match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxNum) maxNum = num;
          }
        }
      }
      // Starts from 1 ('001') when April 01 arrives or for any fresh financial year
      const nextBillNo = (maxNum + 1).toString().padStart(3, '0');
      res.status(200).json({ success: true, data: { nextBillNo, financialYear } });
      return;
    }

    if (type === 'QUOTATION') {
      const allQuotationBills = await Particular.find({
        billType: 'QUOTATION',
      }, 'billNo date year createdAt');
      let maxNum = 0;
      for (const p of allQuotationBills) {
        const billFY = p.year ? Number(p.year) : getFinancialYear(p.date || p.createdAt);
        if (billFY === financialYear && p.billNo) {
          const match = p.billNo.match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxNum) maxNum = num;
          }
        }
      }
      const nextBillNo = (maxNum > 0 ? maxNum + 1 : 1001).toString();
      res.status(200).json({ success: true, data: { nextBillNo, financialYear } });
      return;
    }

    if (type === 'WHOLESALE') {
      const allWholesaleBills = await Particular.find(
        { billType: 'WHOLESALE', billNo: { $regex: /^WH-/i } },
        'billNo date year createdAt'
      );
      let maxNum = 0;
      for (const p of allWholesaleBills) {
        const billFY = p.year ? Number(p.year) : getFinancialYear(p.date || p.createdAt);
        if (billFY === financialYear && p.billNo) {
          const match = p.billNo.match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxNum) maxNum = num;
          }
        }
      }
      const nextBillNo = `WH-${(maxNum + 1).toString().padStart(3, '0')}`;
      res.status(200).json({ success: true, data: { nextBillNo, financialYear } });
      return;
    }

    const allRegularBills = await Particular.find({
      $and: [
        { billType: { $nin: ['GST', 'QUOTATION', 'WHOLESALE'] } },
        { billNo: { $not: { $regex: /^GST/i } } }
      ]
    }, 'billNo date year createdAt');

    let maxNum = 0;
    for (const p of allRegularBills) {
      const billFY = p.year ? Number(p.year) : getFinancialYear(p.date || p.createdAt);
      if (billFY === financialYear && p.billNo) {
        const match = p.billNo.match(/\d+/);
        if (match) {
          const num = parseInt(match[0], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    }
    const nextBillNo = (maxNum > 0 ? maxNum + 1 : 1001).toString();
    res.status(200).json({ success: true, data: { nextBillNo, financialYear } });
  } catch (error) {
    next(error);
  }
};

export const createParticular = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const currentSystemYear = new Date().getFullYear();
    const {
      customerName,
      agent,
      customerPhone,
      customerAddress,
      customerGst,
      customerAadhar,
      caseCount,
      companyName,
      discount,
      transport,
      packing,
      billNo,
      tax,
      amount,
      total,
      paymentStatus,
      paymentMode,
      paidAmount,
      notes,
      date,
      products,
      billType,
      placeOfSupply,
      reverseCharge,
      vehicleNo,
      ewayBillNo,
      gstRate,
      cgstTotal,
      sgstTotal,
      igstTotal,
      roundOff,
    } = req.body;

    const rawDate = date || new Date().toISOString().split('T')[0];
    const dateCalendarYear = extractYearFromDate(rawDate, currentSystemYear);
    const dateFY = getFinancialYear(rawDate);
    const targetYear = billType === 'GST'
      ? dateFY
      : (req.body.year ? Number(req.body.year) : dateCalendarYear);

    let finalBillNo = billNo ? String(billNo).trim() : '';
    if (!finalBillNo) {
      if (billType === 'GST') {
        const gstParticulars = await Particular.find({
          $or: [{ billType: 'GST' }, { billNo: { $regex: /^GST/i } }]
        }, 'billNo date year createdAt');
        let maxNum = 0;
        for (const p of gstParticulars) {
          const bFY = p.date
            ? getFinancialYear(p.date)
            : (p.year ? Number(p.year) : getFinancialYear(p.createdAt));
          if (bFY === targetYear && p.billNo) {
            const match = p.billNo.match(/\d+/);
            if (match) {
              const num = parseInt(match[0], 10);
              if (num > maxNum) maxNum = num;
            }
          }
        }
        finalBillNo = (maxNum + 1).toString().padStart(3, '0');
      } else if (billType === 'QUOTATION') {
        const quotationParticulars = await Particular.find({
          billType: 'QUOTATION'
        }, 'billNo');
        let maxNum = 0;
        for (const p of quotationParticulars) {
          if (p.billNo) {
            const match = p.billNo.match(/\d+/);
            if (match) {
              const num = parseInt(match[0], 10);
              if (num > maxNum) maxNum = num;
            }
          }
        }
        finalBillNo = (maxNum > 0 ? maxNum + 1 : 1001).toString();
      } else if (billType === 'WHOLESALE') {
        const wholesaleParticulars = await Particular.find(
          { billType: 'WHOLESALE', billNo: { $regex: /^WH-/i } },
          'billNo date year createdAt'
        );
        let maxNum = 0;
        for (const p of wholesaleParticulars) {
          const bFY = p.year ? Number(p.year) : getFinancialYear(p.date || p.createdAt);
          if (bFY === targetYear && p.billNo) {
            const match = p.billNo.match(/\d+/);
            if (match) {
              const num = parseInt(match[0], 10);
              if (num > maxNum) maxNum = num;
            }
          }
        }
        finalBillNo = `WH-${(maxNum + 1).toString().padStart(3, '0')}`;
      } else {
        const regularParticulars = await Particular.find({
          $and: [
            { billType: { $nin: ['GST', 'QUOTATION', 'WHOLESALE'] } },
            { billNo: { $not: { $regex: /^GST/i } } }
          ]
        }, 'billNo date year createdAt');
        let maxNum = 0;
        for (const p of regularParticulars) {
          const bFY = p.year ? Number(p.year) : getFinancialYear(p.date || p.createdAt);
          if (bFY === targetYear && p.billNo) {
            const match = p.billNo.match(/\d+/);
            if (match) {
              const num = parseInt(match[0], 10);
              if (num > maxNum) maxNum = num;
            }
          }
        }
        finalBillNo = (maxNum > 0 ? maxNum + 1 : 1001).toString();
      }
    }

    const isWholesaleBill = billType === 'WHOLESALE';
    let resolvedWholesaleCustomer: any = null;
    if (isWholesaleBill && req.body.wholesaleCustomerId) {
      const wcId = String(req.body.wholesaleCustomerId).trim();
      if (!mongoose.Types.ObjectId.isValid(wcId)) {
        res.status(400).json({ success: false, error: 'Invalid Wholesale Customer ID' });
        return;
      }
      resolvedWholesaleCustomer = await WholesaleCustomer.findById(wcId);
      if (!resolvedWholesaleCustomer) {
        res.status(404).json({ success: false, error: 'Selected Wholesale Customer not found' });
        return;
      }
    }

    const trimmedCustName = (
      resolvedWholesaleCustomer?.customerName ||
      resolvedWholesaleCustomer?.companyName ||
      resolvedWholesaleCustomer?.mobileNumber ||
      resolvedWholesaleCustomer?.idCode ||
      customerName ||
      'General'
    ).trim();

    const rawBillPhone = String(resolvedWholesaleCustomer?.mobileNumber || customerPhone || '').trim();
    if (rawBillPhone && rawBillPhone !== 'N/A' && rawBillPhone !== '-' && !/^\d{10}$/.test(rawBillPhone)) {
      res.status(400).json({
        success: false,
        message: 'Mobile Number must be exactly 10 digits (numbers only).',
        error: 'Mobile Number must be exactly 10 digits (numbers only).',
      });
      return;
    }
    const rawBillAadhar = String(customerAadhar || '').trim();
    if (rawBillAadhar && rawBillAadhar !== 'N/A' && rawBillAadhar !== '-' && !/^\d{12}$/.test(rawBillAadhar)) {
      res.status(400).json({
        success: false,
        message: 'Aadhar Number must be exactly 12 digits (numbers only).',
        error: 'Aadhar Number must be exactly 12 digits (numbers only).',
      });
      return;
    }

    // Auto-create / update Retail Customer ONLY for non-wholesale bills
    if (!isWholesaleBill && trimmedCustName) {
      try {
        const existingCustomer = await Customer.findOne({
          name: { $regex: new RegExp(`^${escapeRegex(trimmedCustName)}$`, 'i') },
        });

        if (!existingCustomer) {
          const allCusts = await Customer.find().sort({ createdAt: 1 });
          let maxId = 0;
          allCusts.forEach((c) => {
            if (c.idCode) {
              const m = c.idCode.match(/\d+/);
              if (m) {
                const n = parseInt(m[0], 10);
                if (n > maxId) maxId = n;
              }
            }
          });

          const letter = trimmedCustName.charAt(0).toUpperCase() || 'C';
          const avatarColors = [
            { bg: '#EFF6FF', color: '#1D4ED8' },
            { bg: '#ECFDF5', color: '#047857' },
            { bg: '#FEF3C7', color: '#B45309' },
            { bg: '#FDF2F8', color: '#BE185D' },
            { bg: '#F5F3FF', color: '#6D28D9' },
            { bg: '#FFF1F2', color: '#BE123C' },
          ];
          const colorPair = avatarColors[trimmedCustName.length % avatarColors.length];

          await Customer.create({
            name: trimmedCustName,
            mobile: customerPhone || '-',
            address: customerAddress || '-',
            gst: customerGst || 'N/A',
            aadhar: customerAadhar || '',
            avatarLetter: trimmedCustName.charAt(0).toUpperCase(),
            avatarBg: colorPair.bg,
            avatarColor: colorPair.color,
            idCode: `#${(maxId + 1).toString().padStart(4, '0')}`,
            year: currentSystemYear,
          });
          console.log(`[Auto Customer Created]: ${trimmedCustName}`);
        } else if (customerPhone || customerAddress || customerGst || customerAadhar) {
          if ((!existingCustomer.mobile || existingCustomer.mobile === '-') && customerPhone) {
            existingCustomer.mobile = customerPhone;
          }
          if ((!existingCustomer.address || existingCustomer.address === '-') && customerAddress) {
            existingCustomer.address = customerAddress;
          }
          if ((!existingCustomer.gst || existingCustomer.gst === 'N/A') && customerGst) {
            existingCustomer.gst = customerGst;
          }
          if ((!existingCustomer.aadhar || existingCustomer.aadhar === '') && customerAadhar) {
            existingCustomer.aadhar = customerAadhar;
          }
          await existingCustomer.save();
        }
      } catch (custSyncErr) {
        console.warn('[Customer Sync Error]:', custSyncErr);
      }
    }

    const billTotalNum = parseFloat(String(total || amount || '0').replace(/,/g, '')) || 0;
    const paidNum =
      paidAmount !== undefined && paidAmount !== null && String(paidAmount).trim() !== ''
        ? Math.max(0, parseFloat(String(paidAmount).replace(/,/g, '')) || 0)
        : !isWholesaleBill && paymentStatus === 'PAID'
        ? billTotalNum
        : 0;

    let computedStatus: 'PAID' | 'UNPAID' | 'PARTIAL' = 'UNPAID';
    if (paymentStatus === 'PAID' || (paidNum >= billTotalNum && billTotalNum > 0)) {
      computedStatus = 'PAID';
    } else if (paidNum > 0 && paidNum < billTotalNum) {
      computedStatus = 'PARTIAL';
    }

    if (req.body.year) {
      const reqYr = Number(req.body.year);
      const matches = billType === 'GST'
        ? (dateFY === reqYr || dateCalendarYear === reqYr)
        : (dateCalendarYear === reqYr);
      if (!matches) {
        res.status(400).json({
          success: false,
          error: `Bill date does not belong to the selected financial year (${req.body.year}). Please select a date from financial year ${req.body.year}.`,
        });
        return;
      }
    }

    const normalizeMode = (m?: any) => {
      if (!m) return computedStatus === 'PAID' ? 'CASH' : 'CREDIT';
      const s = String(m).trim().toUpperCase();
      if (s.includes('UPI') || s.includes('GPAY')) return 'UPI';
      if (s.includes('BANK') || s.includes('TRANSFER')) return 'BANK';
      if (s.includes('CREDIT') || s.includes('DUE') || s.includes('UNPAID')) return 'CREDIT';
      return 'CASH';
    };

    const finalPaymentMode = isWholesaleBill ? 'CREDIT' : normalizeMode(paymentMode);
    const isCreatingQuotation =
      billType === 'QUOTATION' || String(finalBillNo || '').toUpperCase().startsWith('QUO');

    if (!isCreatingQuotation && Array.isArray(products) && products.length > 0) {
      const stockCheck = await validateStockAvailability(products);
      if (!stockCheck.ok) {
        res.status(400).json({
          success: false,
          message: stockCheck.error,
          error: stockCheck.error,
        });
        return;
      }
    }

    const particular = await runWithOptionalTransaction(async (session) => {
      const [created] = await Particular.create(
        [
          {
            customerName: trimmedCustName,
            wholesaleCustomerId: resolvedWholesaleCustomer ? resolvedWholesaleCustomer._id : null,
            customerCompanyName:
              resolvedWholesaleCustomer?.companyName || req.body.customerCompanyName || '',
            customerState: resolvedWholesaleCustomer?.state || req.body.customerState || '',
            customerCity: resolvedWholesaleCustomer?.city || req.body.customerCity || '',
            agent: agent ? String(agent).trim() : (req.body.agent ? String(req.body.agent).trim() : ''),
            customerPhone: resolvedWholesaleCustomer?.mobileNumber || customerPhone || '',
            customerAddress: resolvedWholesaleCustomer?.billingAddress || customerAddress || '',
            customerGst: resolvedWholesaleCustomer?.gstNumber || customerGst || '',
            customerAadhar: customerAadhar || '',
            caseCount: caseCount || '0',
            companyName: companyName || 'General',
            discount: discount || '0',
            transport: transport || '-',
            packing: packing || '0',
            billNo: finalBillNo,
            tax: tax || '0',
            amount: amount || total || '0.00',
            total: total || amount || '0.00',
            paymentStatus: computedStatus,
            paymentMode: finalPaymentMode,
            paidAmount: paidNum > 0 ? paidNum.toFixed(2) : '0.00',
            notes: notes || '',
            date: rawDate,
            year: targetYear,
            products: products || [],
            billType:
              billType === 'GST'
                ? 'GST'
                : billType === 'QUOTATION'
                ? 'QUOTATION'
                : billType === 'WHOLESALE'
                ? 'WHOLESALE'
                : 'REGULAR',
            placeOfSupply: placeOfSupply || '',
            reverseCharge: reverseCharge || 'No',
            vehicleNo: vehicleNo || '',
            ewayBillNo: ewayBillNo || '',
            gstRate: gstRate || '18',
            cgstTotal: cgstTotal || '0.00',
            sgstTotal: sgstTotal || '0.00',
            igstTotal: igstTotal || '0.00',
            roundOff: roundOff || '0.00',
            despatchTo: req.body.despatchTo || req.body.dispatchTo || '',
            lorryTransport: req.body.lorryTransport || transport || '',
            lrNo: req.body.lrNo || '',
            lrDate: req.body.lrDate || '',
            taxType: req.body.taxType || 'IGST',
            taxPercent: req.body.taxPercent || gstRate || '18',
            cgstPercent: req.body.cgstPercent || '0',
            sgstPercent: req.body.sgstPercent || '0',
            igstPercent: req.body.igstPercent || '18',
            subTotal: req.body.subTotal || '0.00',
            netAmount: req.body.netAmount || total || '0.00',
            inWords: req.body.inWords || '',
            billFlag: req.body.billFlag || '',
            ...(req.body.applyGst !== undefined && { applyGst: Boolean(req.body.applyGst) }),
            ...(req.body.priceMap !== undefined && { priceMap: String(req.body.priceMap) }),
          },
        ],
        session ? { session } : undefined
      );

      // Wholesale Customer Ledger DEBIT Entry (exclusively for Wholesale Bills)
      if (created.billType === 'WHOLESALE' && created.wholesaleCustomerId) {
        await upsertWholesaleBillLedgerEntry(created, null, session);
      }

      return created;
    });

    // 1. Automatically log Bill DEBIT to Retail Account Ledger (Regular / Estimate Bills ONLY, never for WHOLESALE, GST, or QUOTATION)
    if (particular.billType !== 'GST' && particular.billType !== 'QUOTATION' && particular.billType !== 'WHOLESALE') {
      if (billTotalNum > 0) {
        await AccountLedger.create({
          particularId: String(particular._id),
          billNo: particular.billNo,
          customerName: particular.customerName,
          date: particular.date,
          companyName: particular.companyName,
          debit: billTotalNum.toFixed(2),
          credit: '0.00',
          balance: '0.00',
          type: 'BILL',
        });
      }

      // 2. If bill is Paid or Partial Paid, log Payment CREDIT to Account Ledger
      if (paidNum > 0) {
        await AccountLedger.create({
          particularId: String(particular._id),
          billNo: particular.billNo,
          customerName: particular.customerName,
          date: particular.date,
          companyName: particular.companyName,
          debit: '0.00',
          credit: paidNum.toFixed(2),
          balance: '0.00',
          type: 'PAYMENT',
        });
      }

      if (billTotalNum > 0 || paidNum > 0) {
        await recalculateCustomerBalance(particular.customerName);
      }
    }

    // 3. Automatically Deduct Sold Quantities from Stock (ONLY FOR ESTIMATE / REGULAR BILLS, NEVER FOR QUOTATION)
    // User requirement: Quotation should NEVER affect stock! Only Estimate / Regular bills reduce stock.
    const isQuotation = particular.billType === 'QUOTATION' || String(particular.billNo || '').toUpperCase().startsWith('QUO');
    if (!isQuotation && products && Array.isArray(products) && products.length > 0) {
      await adjustStock(products, -1);
    }

    res.status(201).json({ success: true, data: particular });
  } catch (error) {
    next(error);
  }
};

export const updateParticular = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const existing = await Particular.findById(id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Particular bill not found' });
      return;
    }

    const currentSystemYear = new Date().getFullYear();
    const billYear = Number(existing.year) || extractYearFromDate(existing.date, currentSystemYear);
    if (billYear < currentSystemYear) {
      res.status(400).json({
        success: false,
        message: `Previous Year Bill Locked: Bill #${existing.billNo} belongs to past year ${billYear}. Editing bills from previous years is not permitted.`,
        error: 'Editing previous year bills is restricted.',
      });
      return;
    }

    const oldCustomerName = existing.customerName;
    const oldWholesaleCustomerId = existing.wholesaleCustomerId ? String(existing.wholesaleCustomerId) : null;
    const wasWholesale = existing.billType === 'WHOLESALE';

    const {
      customerName,
      agent,
      customerPhone,
      customerAddress,
      customerGst,
      caseCount,
      companyName,
      discount,
      transport,
      packing,
      billNo,
      tax,
      amount,
      total,
      paymentStatus,
      paymentMode,
      paidAmount,
      notes,
      date,
      products,
    } = req.body;

    const isNowWholesaleTarget =
      (req.body.billType !== undefined ? req.body.billType : existing.billType) === 'WHOLESALE';

    let nextWholesaleCustomerId: any = existing.wholesaleCustomerId || null;
    if (isNowWholesaleTarget && req.body.wholesaleCustomerId !== undefined) {
      if (req.body.wholesaleCustomerId && mongoose.Types.ObjectId.isValid(String(req.body.wholesaleCustomerId))) {
        nextWholesaleCustomerId = new mongoose.Types.ObjectId(String(req.body.wholesaleCustomerId));
      } else if (!req.body.wholesaleCustomerId) {
        nextWholesaleCustomerId = null;
      }
    }

    const wasQuotationCheck =
      existing.billType === 'QUOTATION' || String(existing.billNo || '').toUpperCase().startsWith('QUO');
    const nextBillTypeCheck = req.body.billType !== undefined ? req.body.billType : existing.billType;
    const nextBillNoCheck = billNo !== undefined ? String(billNo).trim() : existing.billNo;
    const isNowQuotationCheck =
      nextBillTypeCheck === 'QUOTATION' || String(nextBillNoCheck || '').toUpperCase().startsWith('QUO');

    if (!isNowQuotationCheck && Array.isArray(products)) {
      const stockCheck = await validateStockAvailability(
        products,
        wasQuotationCheck ? [] : (existing.products || [])
      );
      if (!stockCheck.ok) {
        res.status(400).json({
          success: false,
          message: stockCheck.error,
          error: stockCheck.error,
        });
        return;
      }
    }

    if (customerPhone !== undefined) {
      const rawUpdPhone = String(customerPhone || '').trim();
      if (rawUpdPhone && rawUpdPhone !== 'N/A' && rawUpdPhone !== '-' && !/^\d{10}$/.test(rawUpdPhone)) {
        res.status(400).json({
          success: false,
          message: 'Mobile Number must be exactly 10 digits (numbers only).',
          error: 'Mobile Number must be exactly 10 digits (numbers only).',
        });
        return;
      }
    }
    if (req.body.customerAadhar !== undefined) {
      const rawUpdAadhar = String(req.body.customerAadhar || '').trim();
      if (rawUpdAadhar && rawUpdAadhar !== 'N/A' && rawUpdAadhar !== '-' && !/^\d{12}$/.test(rawUpdAadhar)) {
        res.status(400).json({
          success: false,
          message: 'Aadhar Number must be exactly 12 digits (numbers only).',
          error: 'Aadhar Number must be exactly 12 digits (numbers only).',
        });
        return;
      }
    }

    const updatedParticular = await runWithOptionalTransaction(async (session) => {
      const updated = await Particular.findByIdAndUpdate(
        id,
        {
          ...(customerName !== undefined && { customerName: String(customerName).trim() }),
          ...(req.body.wholesaleCustomerId !== undefined && { wholesaleCustomerId: nextWholesaleCustomerId }),
          ...(req.body.customerCompanyName !== undefined && { customerCompanyName: req.body.customerCompanyName }),
          ...(req.body.customerState !== undefined && { customerState: req.body.customerState }),
          ...(req.body.customerCity !== undefined && { customerCity: req.body.customerCity }),
          ...(req.body.agent !== undefined && { agent: String(req.body.agent).trim() }),
          ...(customerPhone !== undefined && { customerPhone }),
          ...(customerAddress !== undefined && { customerAddress }),
          ...(customerGst !== undefined && { customerGst }),
          ...(req.body.customerAadhar !== undefined && { customerAadhar: req.body.customerAadhar }),
          ...(caseCount !== undefined && { caseCount }),
          ...(companyName !== undefined && { companyName }),
          ...(discount !== undefined && { discount }),
          ...(transport !== undefined && { transport }),
          ...(packing !== undefined && { packing }),
          ...(billNo !== undefined && { billNo: String(billNo).trim() }),
          ...(tax !== undefined && { tax }),
          ...(amount !== undefined && { amount }),
          ...(total !== undefined && { total }),
          ...(paymentStatus !== undefined && { paymentStatus: String(paymentStatus).toUpperCase() }),
          ...(paymentMode !== undefined && {
            paymentMode: (() => {
              const s = String(paymentMode).trim().toUpperCase();
              if (s.includes('UPI') || s.includes('GPAY')) return 'UPI';
              if (s.includes('BANK') || s.includes('TRANSFER')) return 'BANK';
              if (s.includes('CREDIT') || s.includes('DUE') || s.includes('UNPAID')) return 'CREDIT';
              return 'CASH';
            })(),
          }),
          ...(paidAmount !== undefined && { paidAmount }),
          ...(notes !== undefined && { notes }),
          ...(date !== undefined && { date }),
          ...(date !== undefined
            ? { year: req.body.year ? Number(req.body.year) : extractYearFromDate(date) }
            : (req.body.year !== undefined ? { year: Number(req.body.year) } : {})),
          ...(products !== undefined && { products }),
          ...(req.body.billType !== undefined && { billType: req.body.billType }),
          ...(req.body.placeOfSupply !== undefined && { placeOfSupply: req.body.placeOfSupply }),
          ...(req.body.reverseCharge !== undefined && { reverseCharge: req.body.reverseCharge }),
          ...(req.body.vehicleNo !== undefined && { vehicleNo: req.body.vehicleNo }),
          ...(req.body.ewayBillNo !== undefined && { ewayBillNo: req.body.ewayBillNo }),
          ...(req.body.gstRate !== undefined && { gstRate: req.body.gstRate }),
          ...(req.body.cgstTotal !== undefined && { cgstTotal: req.body.cgstTotal }),
          ...(req.body.sgstTotal !== undefined && { sgstTotal: req.body.sgstTotal }),
          ...(req.body.igstTotal !== undefined && { igstTotal: req.body.igstTotal }),
          ...(req.body.roundOff !== undefined && { roundOff: req.body.roundOff }),
          ...(req.body.despatchTo !== undefined && { despatchTo: req.body.despatchTo }),
          ...(req.body.lorryTransport !== undefined && { lorryTransport: req.body.lorryTransport }),
          ...(req.body.lrNo !== undefined && { lrNo: req.body.lrNo }),
          ...(req.body.lrDate !== undefined && { lrDate: req.body.lrDate }),
          ...(req.body.taxType !== undefined && { taxType: req.body.taxType }),
          ...(req.body.taxPercent !== undefined && { taxPercent: req.body.taxPercent }),
          ...(req.body.cgstPercent !== undefined && { cgstPercent: req.body.cgstPercent }),
          ...(req.body.sgstPercent !== undefined && { sgstPercent: req.body.sgstPercent }),
          ...(req.body.igstPercent !== undefined && { igstPercent: req.body.igstPercent }),
          ...(req.body.subTotal !== undefined && { subTotal: req.body.subTotal }),
          ...(req.body.netAmount !== undefined && { netAmount: req.body.netAmount }),
          ...(req.body.inWords !== undefined && { inWords: req.body.inWords }),
          ...(req.body.billFlag !== undefined && { billFlag: req.body.billFlag }),
          ...(req.body.applyGst !== undefined && { applyGst: Boolean(req.body.applyGst) }),
          ...(req.body.priceMap !== undefined && { priceMap: String(req.body.priceMap) }),
        },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      );

      if (updated) {
        if (updated.billType === 'WHOLESALE') {
          await upsertWholesaleBillLedgerEntry(updated, oldWholesaleCustomerId, session);
        } else if (wasWholesale) {
          await removeWholesaleBillLedgerEntry(String(updated._id), oldWholesaleCustomerId, session);
        }
      }
      return updated;
    });

    if (!updatedParticular) {
      res.status(404).json({ success: false, error: 'Failed to update particular bill' });
      return;
    }

    // Auto-create / update Retail Customer record ONLY for non-wholesale bills
    const updatedCustName = (updatedParticular.customerName || '').trim();
    if (updatedParticular.billType !== 'WHOLESALE' && updatedCustName) {
      try {
        const existingCustomer = await Customer.findOne({
          name: { $regex: new RegExp(`^${escapeRegex(updatedCustName)}$`, 'i') },
        });
        if (!existingCustomer) {
          const allCusts = await Customer.find().sort({ createdAt: 1 });
          let maxId = 0;
          allCusts.forEach((c) => {
            if (c.idCode) {
              const m = c.idCode.match(/\d+/);
              if (m) {
                const n = parseInt(m[0], 10);
                if (n > maxId) maxId = n;
              }
            }
          });

          const letter = updatedCustName.charAt(0).toUpperCase() || 'C';
          const avatarColors = [
            { bg: '#EFF6FF', color: '#1D4ED8' },
            { bg: '#ECFDF5', color: '#047857' },
            { bg: '#FEF3C7', color: '#B45309' },
            { bg: '#FDF2F8', color: '#BE185D' },
            { bg: '#F5F3FF', color: '#6D28D9' },
            { bg: '#FFF1F2', color: '#BE123C' },
          ];
          const colorPair = avatarColors[updatedCustName.length % avatarColors.length];

          await Customer.create({
            name: updatedCustName,
            mobile: updatedParticular.customerPhone || '-',
            address: updatedParticular.customerAddress || '-',
            gst: updatedParticular.customerGst || 'N/A',
            avatarLetter: letter,
            avatarBg: colorPair.bg,
            avatarColor: colorPair.color,
            idCode: `#${(maxId + 1).toString().padStart(4, '0')}`,
          });
        }
      } catch (custSyncErr) {
        console.warn('[Customer Update Sync Error]:', custSyncErr);
      }
    }

    // Update or re-sync Retail AccountLedger entries - ONLY FOR REGULAR / ESTIMATE BILLS (NEVER WHOLESALE, GST, or QUOTATION)
    if (
      updatedParticular.billType === 'GST' ||
      updatedParticular.billType === 'QUOTATION' ||
      updatedParticular.billType === 'WHOLESALE'
    ) {
      await AccountLedger.deleteMany({ particularId: String(id) });
      if (!wasWholesale && oldCustomerName && oldCustomerName !== updatedParticular.customerName) {
        await recalculateCustomerBalance(oldCustomerName);
      }
      if (updatedParticular.billType !== 'WHOLESALE') {
        await recalculateCustomerBalance(updatedParticular.customerName);
      }
    } else {
      const billTotalNum = parseFloat(String(updatedParticular.total || updatedParticular.amount || '0').replace(/,/g, '')) || 0;
      const paidNum = parseFloat(String(updatedParticular.paidAmount || (updatedParticular.paymentStatus === 'PAID' ? billTotalNum : '0')).replace(/,/g, '')) || 0;

      // 1. BILL Ledger entry
      const billLedgerEntry = await AccountLedger.findOne({
        particularId: String(id),
        type: 'BILL',
      });

      if (billLedgerEntry) {
        billLedgerEntry.customerName = updatedParticular.customerName;
        billLedgerEntry.companyName = updatedParticular.companyName;
        billLedgerEntry.date = updatedParticular.date;
        billLedgerEntry.billNo = updatedParticular.billNo;
        billLedgerEntry.debit = billTotalNum.toFixed(2);
        await billLedgerEntry.save();
      } else if (billTotalNum > 0) {
        await AccountLedger.create({
          particularId: String(updatedParticular._id),
          billNo: updatedParticular.billNo,
          customerName: updatedParticular.customerName,
          date: updatedParticular.date,
          companyName: updatedParticular.companyName,
          debit: billTotalNum.toFixed(2),
          credit: '0.00',
          balance: '0.00',
          type: 'BILL',
        });
      }

      // 2. PAYMENT Ledger entry
      const paymentLedgerEntry = await AccountLedger.findOne({
        particularId: String(id),
        type: 'PAYMENT',
      });

      if (paymentLedgerEntry) {
        if (paidNum > 0) {
          paymentLedgerEntry.customerName = updatedParticular.customerName;
          paymentLedgerEntry.companyName = updatedParticular.companyName;
          paymentLedgerEntry.date = updatedParticular.date;
          paymentLedgerEntry.billNo = updatedParticular.billNo;
          paymentLedgerEntry.credit = paidNum.toFixed(2);
          await paymentLedgerEntry.save();
        } else {
          await AccountLedger.findByIdAndDelete(paymentLedgerEntry._id);
        }
      } else if (paidNum > 0) {
        await AccountLedger.create({
          particularId: String(updatedParticular._id),
          billNo: updatedParticular.billNo,
          customerName: updatedParticular.customerName,
          date: updatedParticular.date,
          companyName: updatedParticular.companyName,
          debit: '0.00',
          credit: paidNum.toFixed(2),
          balance: '0.00',
          type: 'PAYMENT',
        });
      }

      // Recalculate balances
      if (oldCustomerName && oldCustomerName !== updatedParticular.customerName) {
        await recalculateCustomerBalance(oldCustomerName);
      }
      await recalculateCustomerBalance(updatedParticular.customerName);
    }

    // Stock adjustment on update: Quotations never affect stock, only Estimate/Regular bills
    const wasQuotation = existing.billType === 'QUOTATION' || String(existing.billNo || '').toUpperCase().startsWith('QUO');
    const isNowQuotation = updatedParticular.billType === 'QUOTATION' || String(updatedParticular.billNo || '').toUpperCase().startsWith('QUO');

    if (!wasQuotation && !isNowQuotation) {
      if (existing.products && Array.isArray(existing.products)) {
        await adjustStock(existing.products, 1);
      }
      if (updatedParticular.products && Array.isArray(updatedParticular.products)) {
        await adjustStock(updatedParticular.products, -1);
      }
    } else if (wasQuotation && !isNowQuotation) {
      if (updatedParticular.products && Array.isArray(updatedParticular.products)) {
        await adjustStock(updatedParticular.products, -1);
      }
    } else if (!wasQuotation && isNowQuotation) {
      if (existing.products && Array.isArray(existing.products)) {
        await adjustStock(existing.products, 1);
      }
    }

    res.status(200).json({ success: true, data: updatedParticular });
  } catch (error) {
    next(error);
  }
};

export const deleteParticular = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const particular = await Particular.findById(req.params.id);
    if (!particular) {
      res.status(404).json({ success: false, error: 'Particular bill not found' });
      return;
    }

    const customerName = particular.customerName;

    // 1. Delete associated Cloudinary asset if present
    if (particular.pdfPublicId && isCloudinaryConfigured()) {
      await deleteFromCloudinary(particular.pdfPublicId);
    }

    // 2. Restore Stock for items in the deleted bill (ONLY IF NOT QUOTATION)
    const isQuotation = particular.billType === 'QUOTATION' || String(particular.billNo || '').toUpperCase().startsWith('QUO');
    if (!isQuotation && particular.products && Array.isArray(particular.products) && particular.products.length > 0) {
      await adjustStock(particular.products, 1);
    }

    // 3. Delete Particular Document & Cascade Delete Ledger Entries
    await runWithOptionalTransaction(async (session) => {
      await Particular.findByIdAndDelete(req.params.id, session ? { session } : undefined);

      if (particular.billType === 'WHOLESALE' || particular.wholesaleCustomerId) {
        await removeWholesaleBillLedgerEntry(
          String(particular._id),
          particular.wholesaleCustomerId,
          session
        );
      }

      await AccountLedger.deleteMany(
        {
          $or: [
            { particularId: String(req.params.id) },
            { particularId: String(particular._id) },
          ],
        },
        session ? { session } : undefined
      );
    });

    // 5. Recalculate Retail balance only for non-wholesale bills
    if (particular.billType !== 'WHOLESALE') {
      await recalculateCustomerBalance(customerName);
    }

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    next(error);
  }
};

export const uploadParticularPdf = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const { pdfData, pdfName } = req.body;

    if (!pdfData) {
      res.status(400).json({ success: false, error: 'Document data is required' });
      return;
    }

    const existingParticular = await Particular.findById(id);
    if (!existingParticular) {
      res.status(404).json({ success: false, error: 'Particular bill not found' });
      return;
    }

    let savedUrl = pdfData;
    let publicId = '';

    if (isCloudinaryConfigured()) {
      try {
        if (existingParticular.pdfPublicId) {
          await deleteFromCloudinary(existingParticular.pdfPublicId);
        }

        const cloudRes = await uploadToCloudinary(
          pdfData,
          'thulasi_crackers/bills',
          pdfName || `Bill-${existingParticular.billNo || 'receipt'}`
        );

        savedUrl = cloudRes.secure_url;
        publicId = cloudRes.public_id;
        console.log(`[Cloudinary Success] Uploaded: ${savedUrl}`);
      } catch (cloudErr) {
        console.warn('[Cloudinary Warning] Falling back to direct database storage:', cloudErr);
        savedUrl = pdfData;
      }
    } else {
      console.log('[Storage] Storing document directly in database (Cloudinary not configured)');
    }

    existingParticular.pdfData = savedUrl;
    existingParticular.pdfName = pdfName || 'transport-receipt';
    existingParticular.pdfPublicId = publicId;
    await existingParticular.save();

    res.status(200).json({
      success: true,
      message: 'Transport receipt uploaded successfully',
      data: existingParticular,
    });
  } catch (error: any) {
    console.error('[Upload Error]:', error);
    res.status(500).json({
      success: false,
      error: error?.message || 'Failed to upload document',
    });
  }
};

export const deleteParticularPdf = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const particular = await Particular.findById(id);

    if (!particular) {
      res.status(404).json({ success: false, error: 'Particular bill not found' });
      return;
    }

    // Delete from Cloudinary if public_id exists
    if (particular.pdfPublicId && isCloudinaryConfigured()) {
      await deleteFromCloudinary(particular.pdfPublicId);
      console.log(`[Cloudinary Delete] Removed asset: ${particular.pdfPublicId}`);
    }

    particular.pdfData = '';
    particular.pdfName = '';
    particular.pdfPublicId = '';
    await particular.save();

    res.status(200).json({ success: true, message: 'PDF deleted successfully', data: particular });
  } catch (error) {
    next(error);
  }
};

export const convertQuotationToBill = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    const quotation = await Particular.findById(id);
    if (!quotation) {
      res.status(404).json({ success: false, error: 'Quotation not found' });
      return;
    }

    const currentYear = quotation.year || new Date().getFullYear();
    const regularParticulars = await Particular.find({
      year: currentYear,
      billType: { $nin: ['GST', 'QUOTATION'] },
      billNo: { $not: { $regex: /^GST/i } },
    }, 'billNo');

    let maxNum = 0;
    for (const p of regularParticulars) {
      if (p.billNo) {
        const match = p.billNo.match(/\d+/);
        if (match) {
          const num = parseInt(match[0], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    }
    const newBillNo = (maxNum > 0 ? maxNum + 1 : 1001).toString();

    quotation.billType = 'REGULAR';
    quotation.billNo = newBillNo;
    quotation.isConverted = true;
    quotation.convertedBillNo = newBillNo;
    quotation.convertedAt = new Date();
    await quotation.save();

    const billTotalNum = parseFloat(String(quotation.total || quotation.amount || '0').replace(/,/g, '')) || 0;
    const paidNum = parseFloat(String(quotation.paidAmount || (quotation.paymentStatus === 'PAID' ? billTotalNum : '0')).replace(/,/g, '')) || 0;

    // 1. Automatically log Bill DEBIT to Account Ledger
    if (billTotalNum > 0) {
      await AccountLedger.create({
        particularId: String(quotation._id),
        billNo: quotation.billNo,
        customerName: quotation.customerName,
        date: quotation.date,
        companyName: quotation.companyName,
        debit: billTotalNum.toFixed(2),
        credit: '0.00',
        balance: '0.00',
        type: 'BILL',
      });
    }

    // 2. If paid, log Payment CREDIT to Account Ledger
    if (paidNum > 0) {
      await AccountLedger.create({
        particularId: String(quotation._id),
        billNo: quotation.billNo,
        customerName: quotation.customerName,
        date: quotation.date,
        companyName: quotation.companyName,
        debit: '0.00',
        credit: paidNum.toFixed(2),
        balance: '0.00',
        type: 'PAYMENT',
      });
    }

    if (billTotalNum > 0 || paidNum > 0) {
      await recalculateCustomerBalance(quotation.customerName);
    }

    // When quotation is converted to real bill, deduct stock now!
    if (quotation.products && Array.isArray(quotation.products) && quotation.products.length > 0) {
      await adjustStock(quotation.products, -1);
    }

    res.status(200).json({
      success: true,
      message: `Quotation converted to Estimate Bill #${newBillNo} successfully!`,
      data: quotation,
    });
  } catch (error) {
    next(error);
  }
};

export const bulkDuplicateParticulars = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const currentSystemYear = new Date().getFullYear();
    const { templateBill, customers, year } = req.body;

    if (!templateBill || !Array.isArray(customers) || customers.length === 0) {
      res.status(400).json({ success: false, error: 'templateBill and customers list are required' });
      return;
    }

    const bType = templateBill.billType === 'GST' ? 'GST' : (templateBill.billType === 'QUOTATION' ? 'QUOTATION' : 'REGULAR');
    const targetYear = year ? Number(year) : (templateBill.year ? Number(templateBill.year) : currentSystemYear);
    const yearQuery = targetYear && !isNaN(targetYear) ? { year: targetYear } : {};

    // Find current max bill number for this billType and year
    let maxNum = 0;
    if (bType === 'GST') {
      const gstParticulars = await Particular.find({
        ...yearQuery,
        $or: [{ billType: 'GST' }, { billNo: { $regex: /^GST/i } }],
      }, 'billNo');
      for (const p of gstParticulars) {
        if (p.billNo) {
          const match = p.billNo.match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxNum) maxNum = num;
          }
        }
      }
    } else if (bType === 'QUOTATION') {
      const quotationParticulars = await Particular.find({
        ...yearQuery,
        billType: 'QUOTATION',
      }, 'billNo');
      for (const p of quotationParticulars) {
        if (p.billNo) {
          const match = p.billNo.match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxNum) maxNum = num;
          }
        }
      }
      if (maxNum === 0) maxNum = 1000;
    } else {
      const regularParticulars = await Particular.find({
        ...yearQuery,
        $and: [
          { billType: { $nin: ['GST', 'QUOTATION'] } },
          { billNo: { $not: { $regex: /^GST/i } } },
        ],
      }, 'billNo');
      for (const p of regularParticulars) {
        if (p.billNo) {
          const match = p.billNo.match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxNum) maxNum = num;
          }
        }
      }
      if (maxNum === 0) maxNum = 1000;
    }

    const createdBills = [];
    const billTotalNum = parseFloat(String(templateBill.total || templateBill.amount || '0').replace(/,/g, '')) || 0;
    const paidNum = parseFloat(String(templateBill.paidAmount || (templateBill.paymentStatus === 'PAID' ? billTotalNum : '0')).replace(/,/g, '')) || 0;

    let computedStatus: 'PAID' | 'UNPAID' | 'PARTIAL' = 'UNPAID';
    if (templateBill.paymentStatus === 'PAID' || (paidNum >= billTotalNum && billTotalNum > 0)) {
      computedStatus = 'PAID';
    } else if (paidNum > 0 && paidNum < billTotalNum) {
      computedStatus = 'PARTIAL';
    }

    const rawDate = templateBill.date || new Date().toISOString().split('T')[0];

    for (const cust of customers) {
      const trimmedCustName = (cust.name || 'General').trim();
      if (!trimmedCustName) continue;

      // Increment bill number
      maxNum++;
      let finalBillNo = '';
      if (bType === 'GST') {
        finalBillNo = maxNum.toString().padStart(4, '0');
      } else {
        finalBillNo = maxNum.toString();
      }

      // Auto-create / update Customer in database if needed
      try {
        const existingCustomer = await Customer.findOne({
          name: { $regex: new RegExp(`^${escapeRegex(trimmedCustName)}$`, 'i') },
        });

        const custMobile = (cust.mobile || cust.phone || '').trim();
        const custAddress = (cust.address || '').trim();
        const custGst = (cust.gst || '').trim();
        const custAadhar = (cust.aadhar || '').trim();

        if (!existingCustomer) {
          const allCusts = await Customer.find().sort({ createdAt: 1 });
          let maxId = 0;
          allCusts.forEach((c) => {
            if (c.idCode) {
              const m = c.idCode.match(/\d+/);
              if (m) {
                const n = parseInt(m[0], 10);
                if (n > maxId) maxId = n;
              }
            }
          });

          const avatarColors = [
            { bg: '#EFF6FF', color: '#1D4ED8' },
            { bg: '#ECFDF5', color: '#047857' },
            { bg: '#FEF3C7', color: '#B45309' },
            { bg: '#FDF2F8', color: '#BE185D' },
            { bg: '#F5F3FF', color: '#6D28D9' },
            { bg: '#FFF1F2', color: '#BE123C' },
          ];
          const colorPair = avatarColors[trimmedCustName.length % avatarColors.length];

          await Customer.create({
            name: trimmedCustName,
            mobile: custMobile || '-',
            address: custAddress || '-',
            gst: custGst || 'N/A',
            aadhar: custAadhar || '',
            avatarLetter: trimmedCustName.charAt(0).toUpperCase() || 'C',
            avatarBg: colorPair.bg,
            avatarColor: colorPair.color,
            idCode: `#${(maxId + 1).toString().padStart(4, '0')}`,
            year: targetYear || currentSystemYear,
          });
        } else {
          // If customer already exists, enrich missing phone/address/gst
          let updated = false;
          if (custMobile && (!existingCustomer.mobile || existingCustomer.mobile === '-')) {
            existingCustomer.mobile = custMobile;
            updated = true;
          }
          if (custAddress && (!existingCustomer.address || existingCustomer.address === '-')) {
            existingCustomer.address = custAddress;
            updated = true;
          }
          if (custGst && (!existingCustomer.gst || existingCustomer.gst === 'N/A' || existingCustomer.gst === '-')) {
            existingCustomer.gst = custGst;
            updated = true;
          }
          if (updated) {
            await existingCustomer.save();
          }
        }
      } catch (custSyncErr) {
        console.warn('[Bulk Customer Sync Error]:', custSyncErr);
      }

      const bill = await Particular.create({
        customerName: trimmedCustName,
        customerPhone: cust.phone || cust.mobile || templateBill.customerPhone || '',
        customerAddress: cust.address || templateBill.customerAddress || '',
        customerGst: cust.gst || templateBill.customerGst || '',
        customerAadhar: cust.aadhar || templateBill.customerAadhar || '',
        caseCount: templateBill.caseCount || '0',
        companyName: templateBill.companyName || 'General',
        discount: templateBill.discount || '0',
        transport: templateBill.transport || '-',
        packing: templateBill.packing || '0',
        billNo: finalBillNo,
        tax: templateBill.tax || '0',
        amount: templateBill.amount || templateBill.total || '0.00',
        total: templateBill.total || templateBill.amount || '0.00',
        paymentStatus: computedStatus,
        paymentMode: templateBill.paymentMode || (computedStatus === 'PAID' ? 'CASH' : 'CREDIT'),
        paidAmount: paidNum > 0 ? paidNum.toFixed(2) : '0.00',
        notes: templateBill.notes || '',
        date: rawDate,
        year: targetYear,
        products: templateBill.products || [],
        billType: bType,
        placeOfSupply: templateBill.placeOfSupply || '',
        reverseCharge: templateBill.reverseCharge || 'No',
        vehicleNo: templateBill.vehicleNo || '',
        ewayBillNo: templateBill.ewayBillNo || '',
        gstRate: templateBill.gstRate || '18',
        cgstTotal: templateBill.cgstTotal || '0.00',
        sgstTotal: templateBill.sgstTotal || '0.00',
        igstTotal: templateBill.igstTotal || '0.00',
        roundOff: templateBill.roundOff || '0.00',
        despatchTo: cust.address || templateBill.despatchTo || '',
        lorryTransport: templateBill.lorryTransport || templateBill.transport || '',
        lrNo: templateBill.lrNo || '',
        lrDate: templateBill.lrDate || '',
        taxType: templateBill.taxType || 'IGST',
        taxPercent: templateBill.taxPercent || templateBill.gstRate || '18',
        cgstPercent: templateBill.cgstPercent || '0',
        sgstPercent: templateBill.sgstPercent || '0',
        igstPercent: templateBill.igstPercent || '18',
        subTotal: templateBill.subTotal || '0.00',
        netAmount: templateBill.netAmount || templateBill.total || '0.00',
        inWords: templateBill.inWords || '',
        billFlag: templateBill.billFlag || '',
      });

      if (bType !== 'GST' && bType !== 'QUOTATION') {
        if (billTotalNum > 0) {
          await AccountLedger.create({
            particularId: String(bill._id),
            billNo: bill.billNo,
            customerName: bill.customerName,
            date: bill.date,
            companyName: bill.companyName,
            debit: billTotalNum.toFixed(2),
            credit: '0.00',
            balance: '0.00',
            type: 'BILL',
          });
        }
        if (paidNum > 0) {
          await AccountLedger.create({
            particularId: String(bill._id),
            billNo: bill.billNo,
            customerName: bill.customerName,
            date: bill.date,
            companyName: bill.companyName,
            debit: '0.00',
            credit: paidNum.toFixed(2),
            balance: '0.00',
            type: 'PAYMENT',
          });
        }
        if (billTotalNum > 0 || paidNum > 0) {
          await recalculateCustomerBalance(bill.customerName);
        }
      }

      createdBills.push(bill);
    }

    res.status(201).json({
      success: true,
      message: `Successfully created ${createdBills.length} bills`,
      count: createdBills.length,
      data: createdBills,
      billNos: createdBills.map((b) => b.billNo),
    });
  } catch (error) {
    next(error);
  }
};
