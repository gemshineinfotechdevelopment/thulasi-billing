import { Router } from 'express';
import {
  getInventorySummary,
  getPurchaseEntries,
  createPurchaseEntry,
  updatePurchaseEntry,
  deletePurchaseEntry,
  updateStockItem,
  transferGodownToShop,
} from '../controllers/inventoryController';
import {
  getNextPurchasePaymentNumber,
  getPurchasePayments,
  createPurchasePayment,
  updatePurchasePayment,
  deletePurchasePayment,
} from '../controllers/purchasePaymentController';

const router = Router();

router.get('/', getInventorySummary);
router.put('/stock', updateStockItem);
router.post('/transfer', transferGodownToShop);
router.route('/purchases').get(getPurchaseEntries).post(createPurchaseEntry);
router.route('/purchases/:id').put(updatePurchaseEntry).delete(deletePurchaseEntry);
router.get('/purchase-payments/next-number', getNextPurchasePaymentNumber);
router.route('/purchase-payments').get(getPurchasePayments).post(createPurchasePayment);
router.route('/purchase-payments/:id').put(updatePurchasePayment).delete(deletePurchasePayment);

export default router;
