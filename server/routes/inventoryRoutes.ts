import { Router } from 'express';
import {
  getInventorySummary,
  getPurchaseEntries,
  createPurchaseEntry,
  updatePurchaseEntry,
  deletePurchaseEntry,
} from '../controllers/inventoryController';

const router = Router();

router.get('/', getInventorySummary);
router.route('/purchases').get(getPurchaseEntries).post(createPurchaseEntry);
router.route('/purchases/:id').put(updatePurchaseEntry).delete(deletePurchaseEntry);

export default router;
