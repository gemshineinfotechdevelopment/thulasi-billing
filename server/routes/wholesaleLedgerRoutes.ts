import { Router } from 'express';
import {
  createCustomerPayment,
  deleteCustomerPayment,
  getCustomerLedger,
  getCustomerPayments,
  getNextPaymentNumber,
  updateCustomerPayment,
} from '../controllers/wholesaleLedgerController';

const router = Router();

router.get('/transactions', getCustomerLedger);
router.get('/payments/next-no', getNextPaymentNumber);
router.route('/payments').get(getCustomerPayments).post(createCustomerPayment);
router.route('/payments/:id').put(updateCustomerPayment).delete(deleteCustomerPayment);

export default router;
