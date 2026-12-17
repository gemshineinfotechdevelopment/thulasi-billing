import { Router } from 'express';
import {
  getInventorySummary,
  getPurchaseEntries,
  createPurchaseEntry,
  deletePurchaseEntry,
  getStockTransfers,
  createStockTransfer,
  deleteStockTransfer,
} from '../controllers/inventoryController';

const router = Router();

router.get('/', getInventorySummary);
router.route('/purchases').get(getPurchaseEntries).post(createPurchaseEntry);
router.delete('/purchases/:id', deletePurchaseEntry);
router.route('/transfers').get(getStockTransfers).post(createStockTransfer);
router.delete('/transfers/:id', deleteStockTransfer);

export default router;
