import mongoose, { type ClientSession } from 'mongoose';
import { CustomerTransaction, type ICustomerTransaction } from '../models/CustomerTransaction';
import type { IWholesaleCustomer } from '../models/WholesaleCustomer';
import type { ICustomerPayment } from '../models/CustomerPayment';
import { extractYearFromDate } from './yearUtils';

/**
 * Normalizes DD-MM-YYYY, DD/MM/YYYY, or YYYY-MM-DD into YYYY-MM-DD.
 */
export const normalizeToIsoDate = (dateInput?: string | Date | null): string => {
  if (!dateInput) return new Date().toISOString().split('T')[0];
  if (dateInput instanceof Date) {
    return isNaN(dateInput.getTime())
      ? new Date().toISOString().split('T')[0]
      : dateInput.toISOString().split('T')[0];
  }

  const raw = String(dateInput).trim();
  if (!raw) return new Date().toISOString().split('T')[0];

  // YYYY-MM-DD
  const ymd = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return new Date().toISOString().split('T')[0];
};

/**
 * Runs an operation inside a MongoDB transaction if supported by the deployment
 * (replica set / mongos), gracefully falling back on standalone instances.
 */
export const runWithOptionalTransaction = async <T>(
  work: (session: ClientSession | null) => Promise<T>
): Promise<T> => {
  // Standalone MongoDB deployments (non-replica-set) do not support transactions or retryable writes.
  const topoType = (mongoose.connection as any)?.client?.topology?.description?.type;
  if (topoType === 'Single') {
    return work(null);
  }

  let session: ClientSession | null = null;
  try {
    session = await mongoose.startSession();
  } catch {
    return work(null);
  }

  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    const isTxnUnsupported =
      err?.code === 20 ||
      err?.codeName === 'IllegalOperation' ||
      msg.includes('transaction numbers are only allowed') ||
      msg.includes('replica set') ||
      msg.includes('retryable writes') ||
      msg.includes('sessions are not supported');

    if (isTxnUnsupported) {
      await session.endSession().catch(() => {});
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession().catch(() => {});
  }
};

const toObjectId = (id: string | mongoose.Types.ObjectId): mongoose.Types.ObjectId => {
  return typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
};

export interface LedgerBalanceSummary {
  openingBalance: number;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  signedOpening: number;
  totalDebitBills: number;
  totalCreditPayments: number;
  totalDebit: number;
  totalCredit: number;
  outstandingBalance: number;
}

/**
 * Chronologically sorts and recalculates `balanceAfterTransaction` for a single wholesale customer.
 * Formula: Balance = Previous + Debit - Credit (positive = customer owes us, negative = we owe customer).
 */
export const recalculateWholesaleCustomerLedger = async (
  customerId: string | mongoose.Types.ObjectId,
  session: ClientSession | null = null
): Promise<LedgerBalanceSummary> => {
  const custObjId = toObjectId(customerId);
  const query = CustomerTransaction.find({ customerId: custObjId });
  if (session) query.session(session);
  const entries = await query.exec();

  // Sort chronologically: OPENING always first, then transactionDate asc, then createdAt asc, then _id asc
  entries.sort((a: ICustomerTransaction, b: ICustomerTransaction) => {
    const prioA = a.transactionType === 'OPENING' ? 0 : 1;
    const prioB = b.transactionType === 'OPENING' ? 0 : 1;
    if (prioA !== prioB) return prioA - prioB;

    const dateA = normalizeToIsoDate(a.transactionDate);
    const dateB = normalizeToIsoDate(b.transactionDate);
    if (dateA !== dateB) return dateA.localeCompare(dateB);

    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (timeA !== timeB) return timeA - timeB;

    return String(a._id).localeCompare(String(b._id));
  });

  let runningBalance = 0;
  let openingDebit = 0;
  let openingCredit = 0;
  let totalDebitBills = 0;
  let totalCreditPayments = 0;
  let totalDebit = 0;
  let totalCredit = 0;

  const bulkOps: any[] = [];

  for (const entry of entries) {
    const deb = Number(entry.debitAmount) || 0;
    const cred = Number(entry.creditAmount) || 0;
    runningBalance = Number((runningBalance + deb - cred).toFixed(2));

    totalDebit = Number((totalDebit + deb).toFixed(2));
    totalCredit = Number((totalCredit + cred).toFixed(2));

    if (entry.transactionType === 'OPENING') {
      openingDebit += deb;
      openingCredit += cred;
    } else if (entry.transactionType === 'DEBIT') {
      totalDebitBills = Number((totalDebitBills + deb).toFixed(2));
    } else if (entry.transactionType === 'CREDIT') {
      totalCreditPayments = Number((totalCreditPayments + cred).toFixed(2));
    }

    if (entry.balanceAfterTransaction !== runningBalance) {
      bulkOps.push({
        updateOne: {
          filter: { _id: entry._id },
          update: { $set: { balanceAfterTransaction: runningBalance } },
        },
      });
    }
  }

  if (bulkOps.length > 0) {
    await CustomerTransaction.bulkWrite(bulkOps, session ? { session } : undefined);
  }

  const signedOpening = Number((openingDebit - openingCredit).toFixed(2));
  return {
    openingBalance: Math.abs(signedOpening),
    openingBalanceType: signedOpening < 0 ? 'CREDIT' : 'DEBIT',
    signedOpening,
    totalDebitBills,
    totalCreditPayments,
    totalDebit,
    totalCredit,
    outstandingBalance: runningBalance,
  };
};

/**
 * Ensures exactly ONE OPENING ledger entry exists per wholesale customer (no duplicates on edit).
 */
export const syncOpeningTransactionForCustomer = async (
  customer: IWholesaleCustomer,
  session: ClientSession | null = null
): Promise<LedgerBalanceSummary> => {
  const custObjId = toObjectId(String(customer._id));
  const openingAmt = Math.max(0, Number(customer.openingBalance) || 0);
  const isCredit = customer.openingBalanceType === 'CREDIT';
  const isoDate = normalizeToIsoDate(customer.openingBalanceDate);
  const year = extractYearFromDate(isoDate, customer.year || new Date().getFullYear());

  const existingQuery = CustomerTransaction.find({
    customerId: custObjId,
    transactionType: 'OPENING',
  }).sort({ createdAt: 1 });
  if (session) existingQuery.session(session);
  const existingEntries = await existingQuery.exec();

  const debitAmount = isCredit ? 0 : Number(openingAmt.toFixed(2));
  const creditAmount = isCredit ? Number(openingAmt.toFixed(2)) : 0;

  if (existingEntries.length > 0) {
    const primary = existingEntries[0];
    primary.transactionDate = isoDate;
    primary.referenceId = String(customer._id);
    primary.referenceNumber = 'OPENING';
    primary.description = 'Opening Balance';
    primary.debitAmount = debitAmount;
    primary.creditAmount = creditAmount;
    primary.year = year;
    await primary.save(session ? { session } : undefined);

    // Clean up any accidental duplicate opening rows if present
    if (existingEntries.length > 1) {
      const duplicateIds = existingEntries.slice(1).map((e) => e._id);
      await CustomerTransaction.deleteMany(
        { _id: { $in: duplicateIds } },
        session ? { session } : undefined
      );
    }
  } else {
    await CustomerTransaction.create(
      [
        {
          customerId: custObjId,
          transactionDate: isoDate,
          transactionType: 'OPENING',
          referenceId: String(customer._id),
          referenceNumber: 'OPENING',
          description: 'Opening Balance',
          debitAmount,
          creditAmount,
          balanceAfterTransaction: Number((debitAmount - creditAmount).toFixed(2)),
          year,
        },
      ],
      session ? { session } : undefined
    );
  }

  return recalculateWholesaleCustomerLedger(custObjId, session);
};

/**
 * Upserts a DEBIT transaction for a Wholesale Bill (Particular with billType === 'WHOLESALE').
 * Handles bill editing and customer reassignment cleanly without duplicating entries.
 */
export const upsertWholesaleBillLedgerEntry = async (
  bill: {
    _id: any;
    wholesaleCustomerId?: any;
    billNo: string;
    date: string;
    total?: string | number;
    amount?: string | number;
    year?: number | string;
  },
  oldWholesaleCustomerId?: string | null,
  session: ClientSession | null = null
): Promise<void> => {
  const billIdStr = String(bill._id);
  const newCustIdStr = bill.wholesaleCustomerId ? String(bill.wholesaleCustomerId) : null;

  // If customer changed (or wholesaleCustomerId was removed), clean old DEBIT entry
  if (oldWholesaleCustomerId && oldWholesaleCustomerId !== newCustIdStr) {
    await CustomerTransaction.deleteMany(
      {
        customerId: toObjectId(oldWholesaleCustomerId),
        transactionType: 'DEBIT',
        referenceId: billIdStr,
      },
      session ? { session } : undefined
    );
    await recalculateWholesaleCustomerLedger(oldWholesaleCustomerId, session);
  }

  if (!newCustIdStr) return;

  const newCustObjId = toObjectId(newCustIdStr);
  const billAmount = Math.max(
    0,
    parseFloat(String(bill.total || bill.amount || '0').replace(/,/g, '')) || 0
  );
  const isoDate = normalizeToIsoDate(bill.date);
  const year = Number(bill.year) || extractYearFromDate(isoDate);

  const existingQuery = CustomerTransaction.findOne({
    customerId: newCustObjId,
    transactionType: 'DEBIT',
    referenceId: billIdStr,
  });
  if (session) existingQuery.session(session);
  const existing = await existingQuery.exec();

  if (existing) {
    existing.transactionDate = isoDate;
    existing.referenceNumber = String(bill.billNo || '').trim() || 'WH-BILL';
    existing.description = 'Wholesale Bill';
    existing.debitAmount = Number(billAmount.toFixed(2));
    existing.creditAmount = 0;
    existing.year = year;
    await existing.save(session ? { session } : undefined);
  } else {
    await CustomerTransaction.create(
      [
        {
          customerId: newCustObjId,
          transactionDate: isoDate,
          transactionType: 'DEBIT',
          referenceId: billIdStr,
          referenceNumber: String(bill.billNo || '').trim() || 'WH-BILL',
          description: 'Wholesale Bill',
          debitAmount: Number(billAmount.toFixed(2)),
          creditAmount: 0,
          balanceAfterTransaction: 0,
          year,
        },
      ],
      session ? { session } : undefined
    );
  }

  await recalculateWholesaleCustomerLedger(newCustObjId, session);
};

/**
 * Removes a Wholesale Bill DEBIT entry and recalculates the customer's ledger.
 */
export const removeWholesaleBillLedgerEntry = async (
  billId: string,
  wholesaleCustomerId?: any,
  session: ClientSession | null = null
): Promise<void> => {
  const billIdStr = String(billId);
  const findQuery = CustomerTransaction.find({
    referenceId: billIdStr,
    transactionType: 'DEBIT',
  });
  if (session) findQuery.session(session);
  const matchingEntries = await findQuery.exec();

  const affectedCustomerIds = new Set<string>();
  if (wholesaleCustomerId) affectedCustomerIds.add(String(wholesaleCustomerId));
  matchingEntries.forEach((e) => affectedCustomerIds.add(String(e.customerId)));

  if (matchingEntries.length > 0) {
    await CustomerTransaction.deleteMany(
      { referenceId: billIdStr, transactionType: 'DEBIT' },
      session ? { session } : undefined
    );
  }

  for (const cid of affectedCustomerIds) {
    await recalculateWholesaleCustomerLedger(cid, session);
  }
};

/**
 * Upserts a CREDIT transaction for a CustomerPayment and recalculates the customer's ledger.
 */
export const upsertWholesalePaymentLedgerEntry = async (
  payment: ICustomerPayment,
  oldCustomerId?: string | null,
  session: ClientSession | null = null
): Promise<void> => {
  const payIdStr = String(payment._id);
  const newCustIdStr = String(payment.customerId);

  if (oldCustomerId && oldCustomerId !== newCustIdStr) {
    await CustomerTransaction.deleteMany(
      {
        customerId: toObjectId(oldCustomerId),
        transactionType: 'CREDIT',
        referenceId: payIdStr,
      },
      session ? { session } : undefined
    );
    await recalculateWholesaleCustomerLedger(oldCustomerId, session);
  }

  const custObjId = toObjectId(newCustIdStr);
  const isoDate = normalizeToIsoDate(payment.paymentDate);
  const year = Number(payment.year) || extractYearFromDate(isoDate);
  const payAmt = Math.max(0, Number(payment.paymentAmount) || 0);
  const desc = payment.paymentMode
    ? `Payment Received (${payment.paymentMode})`
    : 'Payment Received';

  const existingQuery = CustomerTransaction.findOne({
    customerId: custObjId,
    transactionType: 'CREDIT',
    referenceId: payIdStr,
  });
  if (session) existingQuery.session(session);
  const existing = await existingQuery.exec();

  if (existing) {
    existing.transactionDate = isoDate;
    existing.referenceNumber = payment.paymentNumber;
    existing.description = desc;
    existing.debitAmount = 0;
    existing.creditAmount = Number(payAmt.toFixed(2));
    existing.year = year;
    await existing.save(session ? { session } : undefined);
  } else {
    await CustomerTransaction.create(
      [
        {
          customerId: custObjId,
          transactionDate: isoDate,
          transactionType: 'CREDIT',
          referenceId: payIdStr,
          referenceNumber: payment.paymentNumber,
          description: desc,
          debitAmount: 0,
          creditAmount: Number(payAmt.toFixed(2)),
          balanceAfterTransaction: 0,
          year,
        },
      ],
      session ? { session } : undefined
    );
  }

  await recalculateWholesaleCustomerLedger(custObjId, session);
};

/**
 * Removes a Payment CREDIT entry and recalculates the customer's ledger.
 */
export const removeWholesalePaymentLedgerEntry = async (
  paymentId: string,
  customerId?: string | mongoose.Types.ObjectId | null,
  session: ClientSession | null = null
): Promise<void> => {
  const payIdStr = String(paymentId);
  const findQuery = CustomerTransaction.find({
    referenceId: payIdStr,
    transactionType: 'CREDIT',
  });
  if (session) findQuery.session(session);
  const matching = await findQuery.exec();

  const affected = new Set<string>();
  if (customerId) affected.add(String(customerId));
  matching.forEach((e) => affected.add(String(e.customerId)));

  if (matching.length > 0) {
    await CustomerTransaction.deleteMany(
      { referenceId: payIdStr, transactionType: 'CREDIT' },
      session ? { session } : undefined
    );
  }

  for (const cid of affected) {
    await recalculateWholesaleCustomerLedger(cid, session);
  }
};

export interface AggregatedCustomerLedgerStats {
  customerId: string;
  openingDebit: number;
  openingCredit: number;
  totalBills: number;
  totalPayments: number;
  totalDebit: number;
  totalCredit: number;
  outstandingBalance: number;
  billCount: number;
  paymentCount: number;
  lastTransactionDate: string | null;
}

/**
 * Aggregates ledger summaries directly in MongoDB (never trusting frontend balance values).
 */
export const aggregateCustomerLedgerSummaries = async (
  customerIds?: mongoose.Types.ObjectId[]
): Promise<Map<string, AggregatedCustomerLedgerStats>> => {
  const pipeline: any[] = [];
  if (customerIds && customerIds.length > 0) {
    pipeline.push({ $match: { customerId: { $in: customerIds } } });
  }

  pipeline.push({
    $group: {
      _id: '$customerId',
      openingDebit: {
        $sum: { $cond: [{ $eq: ['$transactionType', 'OPENING'] }, '$debitAmount', 0] },
      },
      openingCredit: {
        $sum: { $cond: [{ $eq: ['$transactionType', 'OPENING'] }, '$creditAmount', 0] },
      },
      totalBills: {
        $sum: { $cond: [{ $eq: ['$transactionType', 'DEBIT'] }, '$debitAmount', 0] },
      },
      totalPayments: {
        $sum: { $cond: [{ $eq: ['$transactionType', 'CREDIT'] }, '$creditAmount', 0] },
      },
      totalDebit: { $sum: '$debitAmount' },
      totalCredit: { $sum: '$creditAmount' },
      billCount: {
        $sum: { $cond: [{ $eq: ['$transactionType', 'DEBIT'] }, 1, 0] },
      },
      paymentCount: {
        $sum: { $cond: [{ $eq: ['$transactionType', 'CREDIT'] }, 1, 0] },
      },
      lastTransactionDate: { $max: '$transactionDate' },
    },
  });

  const rows = await CustomerTransaction.aggregate(pipeline);
  const map = new Map<string, AggregatedCustomerLedgerStats>();

  for (const r of rows) {
    const cid = String(r._id);
    const totalDebit = Number((r.totalDebit || 0).toFixed(2));
    const totalCredit = Number((r.totalCredit || 0).toFixed(2));
    const outstandingBalance = Number((totalDebit - totalCredit).toFixed(2));

    map.set(cid, {
      customerId: cid,
      openingDebit: Number((r.openingDebit || 0).toFixed(2)),
      openingCredit: Number((r.openingCredit || 0).toFixed(2)),
      totalBills: Number((r.totalBills || 0).toFixed(2)),
      totalPayments: Number((r.totalPayments || 0).toFixed(2)),
      totalDebit,
      totalCredit,
      outstandingBalance,
      billCount: Number(r.billCount || 0),
      paymentCount: Number(r.paymentCount || 0),
      lastTransactionDate: r.lastTransactionDate || null,
    });
  }

  return map;
};
