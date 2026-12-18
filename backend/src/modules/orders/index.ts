import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../../middleware/auth.js';
import {
  asyncHandler,
  getClientIp,
  parseBody,
  parsePositiveIntId,
} from './helpers.js';
import {
  approveOrder,
  cancelOrder,
  checkCreditPreview,
  createOrder,
  deliverShipment,
  fefoPreview,
  getOrderById,
  listOrders,
  listShipments,
  rejectOrder,
  shipOrderFefo,
} from './orders.service.js';

const router = Router();

router.use(authenticate);

const orderItemSchema = z.object({
  hang_hoa_id: z.coerce.number().int().positive(),
  so_luong: z.coerce.number().int().positive(),
});

const checkCreditSchema = z.object({
  dai_ly_id: z.coerce.number().int().positive().optional(),
  items: z.array(orderItemSchema).min(1, 'Đơn hàng phải có ít nhất 1 mặt hàng.'),
});

const createOrderSchema = z.object({
  dai_ly_id: z.coerce.number().int().positive().optional(),
  kho_id: z.coerce.number().int().positive().nullable().optional(),
  ghi_chu: z.string().max(1000).nullable().optional(),
  items: z.array(orderItemSchema).min(1, 'Đơn hàng phải có ít nhất 1 mặt hàng.'),
});

const approveOrderSchema = z.object({
  kho_id: z.coerce.number().int().positive().nullable().optional(),
});

const rejectOrderSchema = z.object({
  ly_do_tu_choi: z.string().trim().min(1, 'Vui lòng nhập lý do từ chối đơn hàng.').max(1000),
});

const cancelOrderSchema = z.object({
  ly_do: z.string().trim().max(1000).optional(),
});

const shipOrderSchema = z.object({
  kho_id: z.coerce.number().int().positive().optional(),
  ghi_chu: z.string().max(1000).nullable().optional(),
});

// POST /api/orders/check-credit (UC17)
router.post(
  '/check-credit',
  authorize('DAI_LY', 'TRUONG_PHONG_KD', 'KE_TOAN', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const body = parseBody(checkCreditSchema, req.body);
    const data = await checkCreditPreview(req.user!, body);
    res.json({ success: true, data });
  }),
);

// GET /api/orders/shipments (UC22/UC25)
router.get(
  '/shipments',
  authorize('THU_KHO', 'NHAN_VIEN_KHO', 'TRUONG_PHONG_KD', 'KE_TOAN', 'QUAN_TRI', 'DAI_LY'),
  asyncHandler(async (req, res) => {
    const trang_thai =
      typeof req.query.trang_thai === 'string' && req.query.trang_thai.trim()
        ? req.query.trang_thai.trim()
        : undefined;
    const kho_id = req.query.kho_id ? parsePositiveIntId(String(req.query.kho_id), 'kho_id') : undefined;
    const dai_ly_id = req.query.dai_ly_id
      ? parsePositiveIntId(String(req.query.dai_ly_id), 'dai_ly_id')
      : undefined;

    const data = await listShipments(req.user!, { trang_thai, kho_id, dai_ly_id });
    res.json({ success: true, data });
  }),
);

// POST /api/orders/shipments/:id/deliver (UC22 + UC23)
router.post(
  '/shipments/:id/deliver',
  authorize('NHAN_VIEN_KHO', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const shipmentId = parsePositiveIntId(req.params.id, 'ID phiếu xuất');
    const data = await deliverShipment(req.user!, shipmentId, getClientIp(req));
    res.json({ success: true, data });
  }),
);

// GET /api/orders (UC20)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const trang_thai =
      typeof req.query.trang_thai === 'string' && req.query.trang_thai.trim()
        ? req.query.trang_thai.trim()
        : undefined;
    const dai_ly_id = req.query.dai_ly_id
      ? parsePositiveIntId(String(req.query.dai_ly_id), 'dai_ly_id')
      : undefined;
    const kho_id = req.query.kho_id ? parsePositiveIntId(String(req.query.kho_id), 'kho_id') : undefined;
    const search =
      typeof req.query.search === 'string' && req.query.search.trim()
        ? req.query.search.trim()
        : undefined;

    const data = await listOrders(req.user!, { trang_thai, dai_ly_id, kho_id, search });
    res.json({ success: true, data });
  }),
);

// POST /api/orders (UC16 + UC17)
router.post(
  '/',
  authorize('DAI_LY', 'TRUONG_PHONG_KD', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const body = parseBody(createOrderSchema, req.body);
    const data = await createOrder(req.user!, body, getClientIp(req));
    res.status(201).json({ success: true, data });
  }),
);

// GET /api/orders/:id (UC20)
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const orderId = parsePositiveIntId(req.params.id, 'ID đơn hàng');
    const data = await getOrderById(req.user!, orderId);
    res.json({ success: true, data });
  }),
);

// POST /api/orders/:id/approve (UC18)
router.post(
  '/:id/approve',
  authorize('TRUONG_PHONG_KD', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const orderId = parsePositiveIntId(req.params.id, 'ID đơn hàng');
    const body = parseBody(approveOrderSchema, req.body ?? {});
    const data = await approveOrder(req.user!, orderId, body, getClientIp(req));
    res.json({ success: true, data });
  }),
);

// POST /api/orders/:id/reject (UC18)
router.post(
  '/:id/reject',
  authorize('TRUONG_PHONG_KD', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const orderId = parsePositiveIntId(req.params.id, 'ID đơn hàng');
    const body = parseBody(rejectOrderSchema, req.body);
    const data = await rejectOrder(req.user!, orderId, body, getClientIp(req));
    res.json({ success: true, data });
  }),
);

// POST /api/orders/:id/cancel (UC19)
router.post(
  '/:id/cancel',
  authorize('DAI_LY', 'TRUONG_PHONG_KD', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const orderId = parsePositiveIntId(req.params.id, 'ID đơn hàng');
    const body = parseBody(cancelOrderSchema, req.body ?? {});
    const data = await cancelOrder(req.user!, orderId, body, getClientIp(req));
    res.json({ success: true, data });
  }),
);

// GET /api/orders/:id/fefo-preview (UC21 Step 1)
router.get(
  '/:id/fefo-preview',
  authorize('THU_KHO', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const orderId = parsePositiveIntId(req.params.id, 'ID đơn hàng');
    const khoId = req.query.kho_id
      ? parsePositiveIntId(String(req.query.kho_id), 'kho_id')
      : undefined;
    const data = await fefoPreview(orderId, khoId);
    res.json({ success: true, data });
  }),
);

// POST /api/orders/:id/ship (UC21 Step 2)
router.post(
  '/:id/ship',
  authorize('THU_KHO', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const orderId = parsePositiveIntId(req.params.id, 'ID đơn hàng');
    const body = parseBody(shipOrderSchema, req.body ?? {});
    const data = await shipOrderFefo(req.user!, orderId, body, getClientIp(req));
    res.status(201).json({ success: true, data });
  }),
);

export default router;
