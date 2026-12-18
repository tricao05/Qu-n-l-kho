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
  confirmReturnDebt,
  createReturn,
  listReturns,
  rejectReturnDebt,
} from './returns.service.js';

const router = Router();

router.use(authenticate);

const createReturnSchema = z.object({
  phieu_xuat_id: z.coerce.number().int().positive(),
  ly_do: z.string().trim().min(1, 'Vui lòng nhập lý do trả hàng.').max(1000),
  items: z
    .array(
      z.object({
        hang_hoa_id: z.coerce.number().int().positive(),
        lo_hang_id: z.coerce.number().int().positive(),
        so_luong: z.coerce.number().int().positive(),
        tinh_trang: z.enum(['HANG_LOI', 'BAN_DUOC']).default('HANG_LOI'),
      }),
    )
    .min(1, 'Phiếu trả hàng phải có ít nhất 1 dòng hàng.'),
});

const rejectDebtSchema = z.object({
  ly_do_tu_choi: z.string().trim().min(1, 'Vui lòng nhập lý do từ chối điều chỉnh công nợ.').max(1000),
});

// GET /api/returns
router.get(
  '/',
  authorize('NHAN_VIEN_KHO', 'KE_TOAN', 'THU_KHO', 'QUAN_TRI', 'DAI_LY'),
  asyncHandler(async (req, res) => {
    const trang_thai =
      typeof req.query.trang_thai === 'string' && req.query.trang_thai.trim()
        ? req.query.trang_thai.trim()
        : undefined;
    const dai_ly_id = req.query.dai_ly_id
      ? parsePositiveIntId(String(req.query.dai_ly_id), 'dai_ly_id')
      : undefined;

    const data = await listReturns(req.user!, { trang_thai, dai_ly_id });
    res.json({ success: true, data });
  }),
);

// POST /api/returns (UC25)
router.post(
  '/',
  authorize('NHAN_VIEN_KHO', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const body = parseBody(createReturnSchema, req.body);
    const data = await createReturn(
      req.user!,
      {
        phieu_xuat_id: body.phieu_xuat_id,
        ly_do: body.ly_do,
        items: body.items.map((it) => ({
          ...it,
          tinh_trang: it.tinh_trang ?? 'HANG_LOI',
        })),
      },
      getClientIp(req),
    );
    res.status(201).json({ success: true, data });
  }),
);

// POST /api/returns/:id/confirm-debt (UC26)
router.post(
  '/:id/confirm-debt',
  authorize('KE_TOAN', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const returnId = parsePositiveIntId(req.params.id, 'ID phiếu trả hàng');
    const data = await confirmReturnDebt(req.user!, returnId, getClientIp(req));
    res.json({ success: true, data });
  }),
);

// POST /api/returns/:id/reject-debt (UC26)
router.post(
  '/:id/reject-debt',
  authorize('KE_TOAN', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const returnId = parsePositiveIntId(req.params.id, 'ID phiếu trả hàng');
    const body = parseBody(rejectDebtSchema, req.body);
    const data = await rejectReturnDebt(req.user!, returnId, body, getClientIp(req));
    res.json({ success: true, data });
  }),
);

export default router;
