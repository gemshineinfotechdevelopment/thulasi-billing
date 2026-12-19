import { Router } from 'express';
import {
  createWholesaleCustomer,
  deleteWholesaleCustomer,
  getWholesaleCustomerById,
  getWholesaleCustomers,
  getWholesaleOutstandingSummary,
  updateWholesaleCustomer,
} from '../controllers/wholesaleCustomerController';

const router = Router();

router.get('/outstanding-summary', getWholesaleOutstandingSummary);
router.route('/').get(getWholesaleCustomers).post(createWholesaleCustomer);
router
  .route('/:id')
  .get(getWholesaleCustomerById)
  .put(updateWholesaleCustomer)
  .delete(deleteWholesaleCustomer);

export default router;
