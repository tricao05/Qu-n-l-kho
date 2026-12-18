import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth.js';
import {
  asyncHandler,
  getClientIp,
  parseBody,
  parsePositiveIntId,
} from '../orders/helpers.js';
import {
  getDealerLedger,
  getDebtSummary,
  recordPayment,
} from './debt.service.js';

const router = Router();

router.use(authenticate);

const recordPaymentSchema = z.object({
  dai_ly_id: z.coerce.number().int().positive(),
  so_tien: z.coerce.number().positive('Số tiền thanh toán phải lớn hơn 0.'),
  hinh_thuc: z.enum(['CHUYEN_KHOAN', 'TIEN_MAT', 'BU_TRU']).default('CHUYEN_KHOAN'),
  so_tham_chieu: z.string().trim().max(100).nullable().optional(),
  ghi_chu: z.string().trim().max(1000).nullable().optional(),
});

// GET /api/debt/summary (UC28)
router.get(
  '/summary',
  authorize('KE_TOAN', 'TRUONG_PHONG_KD', 'QUAN_TRI', 'DAI_LY'),
  asyncHandler(async (req, res) => {
    const data = await getDebtSummary(req.user!);
    res.json({ success: true, data });
  }),
);

// GET /api/debt/ledger/:dealerId (UC28)
router.get(
  '/ledger/:dealerId',
  authorize('KE_TOAN', 'TRUONG_PHONG_KD', 'QUAN_TRI', 'DAI_LY'),
  asyncHandler(async (req, res) => {
    const dealerId = parsePositiveIntId(req.params.dealerId, 'dealerId');
    const data = await getDealerLedger(req.user!, dealerId);
    res.json({ success: true, data });
  }),
);

// POST /api/debt/payments (UC27)
router.post(
  '/payments',
  authorize('KE_TOAN', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const body = parseBody(recordPaymentSchema, req.body);
    const data = await recordPayment(
      req.user!,
      {
        ...body,
        hinh_thuc: body.hinh_thuc ?? 'CHUYEN_KHOAN',
      },
      getClientIp(req),
    );
    res.status(201).json({ success: true, data });
  }),
);

export default router;
