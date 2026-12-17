import { Router } from 'express';
import {
  getInventorySummary,
  getPurchaseEntries,
  createPurchaseEntry,
  deletePurchaseEntry,
} from '../controllers/inventoryController';

const router = Router();

router.get('/', getInventorySummary);
router.route('/purchases').get(getPurchaseEntries).post(createPurchaseEntry);
router.delete('/purchases/:id', deletePurchaseEntry);

export default router;
