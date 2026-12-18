import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { HttpError, asyncHandler, parsePositiveIntId } from '../orders/helpers.js';
import {
  generateReportsExcel,
  getDebtReport,
  getInventoryReport,
  getSalesReport,
} from './reports.service.js';

const router = Router();

router.use(authenticate);

// GET /api/reports/sales (UC29)
router.get(
  '/sales',
  authorize('TRUONG_PHONG_KD', 'KE_TOAN', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const from =
      typeof req.query.from === 'string' && req.query.from.trim()
        ? req.query.from.trim()
        : undefined;
    const to =
      typeof req.query.to === 'string' && req.query.to.trim()
        ? req.query.to.trim()
        : undefined;
    const kho_id = req.query.kho_id
      ? parsePositiveIntId(String(req.query.kho_id), 'kho_id')
      : undefined;

    const data = await getSalesReport({ from, to, kho_id });
    res.json({ success: true, data });
  }),
);

// GET /api/reports/inventory (UC30)
router.get(
  '/inventory',
  authorize('TRUONG_PHONG_KD', 'THU_KHO', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const kho_id = req.query.kho_id
      ? parsePositiveIntId(String(req.query.kho_id), 'kho_id')
      : undefined;

    const data = await getInventoryReport(kho_id);
    res.json({ success: true, data });
  }),
);

// GET /api/reports/debt (UC31)
router.get(
  '/debt',
  authorize('KE_TOAN', 'TRUONG_PHONG_KD', 'QUAN_TRI'),
  asyncHandler(async (_req, res) => {
    const data = await getDebtReport();
    res.json({ success: true, data });
  }),
);

// GET /api/reports/export/excel (UC29/UC30/UC31)
router.get(
  '/export/excel',
  authorize('TRUONG_PHONG_KD', 'KE_TOAN', 'THU_KHO', 'QUAN_TRI'),
  asyncHandler(async (req, res) => {
    const rawType =
      typeof req.query.type === 'string' && req.query.type.trim()
        ? req.query.type.trim()
        : 'sales';
    if (rawType !== 'sales' && rawType !== 'inventory' && rawType !== 'debt') {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        'Tham số type phải là một trong: sales, inventory, debt.',
      );
    }

    const from =
      typeof req.query.from === 'string' && req.query.from.trim()
        ? req.query.from.trim()
        : undefined;
    const to =
      typeof req.query.to === 'string' && req.query.to.trim()
        ? req.query.to.trim()
        : undefined;
    const kho_id = req.query.kho_id
      ? parsePositiveIntId(String(req.query.kho_id), 'kho_id')
      : undefined;

    const buffer = await generateReportsExcel({ from, to, kho_id });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="kinetic-erp-report-${rawType}.xlsx"`,
    );
    res.send(buffer);
  }),
);

export default router;
