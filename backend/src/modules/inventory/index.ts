import { NextFunction, Request, Response, Router } from 'express';
import { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { AppError } from '../../app.js';
import { pool, withTransaction } from '../../config/db.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();
router.use(authenticate);

function appError(
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
): AppError {
  const err = new Error(message) as AppError;
  err.statusCode = statusCode;
  err.code = code;
  if (details !== undefined) {
    err.details = details;
  }
  return err;
}

function getClientIp(req: Request): string | null {
  return req.ip || req.socket.remoteAddress || null;
}

interface StockRow extends RowDataPacket {
  ton_kho_id: number;
  kho_id: number;
  ma_kho: string;
  ten_kho: string;
  hang_hoa_id: number;
  ma_hang: string;
  ten_hang: string;
  don_vi_tinh: string;
  don_gia_ban: number;
  lo_hang_id: number;
  ma_lo: string;
  ngay_nhap: string;
  han_su_dung: string;
  days_to_expiry: number;
  so_luong_kha_dung: number;
  so_luong_loi: number;
}

interface StocktakeRow extends RowDataPacket {
  id: number;
  ma_phieu: string;
  kho_id: number;
  ma_kho: string;
  ten_kho: string;
  nguoi_tao_id: number;
  nguoi_tao_ten: string;
  nguoi_duyet_id: number | null;
  nguoi_duyet_ten: string | null;
  ngay_kiem_ke: string;
  ngay_duyet: string | null;
  trang_thai: 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI';
  ghi_chu: string | null;
}

interface StocktakeItemRow extends RowDataPacket {
  id: number;
  phieu_kiem_ke_id: number;
  lo_hang_id: number;
  ma_lo: string;
  han_su_dung: string;
  hang_hoa_id: number;
  ma_hang: string;
  ten_hang: string;
  don_vi_tinh: string;
  so_luong_he_thong: number;
  so_luong_thuc_te: number;
  chenh_lech: number;
  ghi_chu: string | null;
}

const createStocktakeSchema = z.object({
  kho_id: z.coerce.number().int().positive('Kho kiểm kê không hợp lệ.'),
  ghi_chu: z.string().trim().max(1000).nullable().optional(),
  items: z
    .array(
      z.object({
        lo_hang_id: z.coerce.number().int().positive('Lô hàng không hợp lệ.'),
        so_luong_thuc_te: z.coerce.number().int().min(0, 'Số lượng thực tế phải >= 0.'),
        ghi_chu: z.string().trim().max(255).nullable().optional(),
      }),
    )
    .min(1, 'Phiếu kiểm kê phải có ít nhất 1 lô hàng.'),
});

async function attachStocktakeItems(
  headers: StocktakeRow[],
  executor: Pool | PoolConnection = pool,
) {
  if (headers.length === 0) return [];
  const ids = headers.map((h) => h.id);
  const [items] = await executor.query<StocktakeItemRow[]>(
    `SELECT ct.id, ct.phieu_kiem_ke_id, ct.lo_hang_id, lh.ma_lo,
            DATE_FORMAT(lh.han_su_dung, '%Y-%m-%d') AS han_su_dung,
            hh.id AS hang_hoa_id, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh,
            ct.so_luong_he_thong, ct.so_luong_thuc_te, ct.chenh_lech, ct.ghi_chu
     FROM ct_kiem_ke ct
     INNER JOIN lo_hang lh ON lh.id = ct.lo_hang_id
     INNER JOIN hang_hoa hh ON hh.id = lh.hang_hoa_id
     WHERE ct.phieu_kiem_ke_id IN (?)
     ORDER BY ct.id ASC`,
    [ids],
  );

  const byParent = new Map<number, StocktakeItemRow[]>();
  for (const item of items) {
    const list = byParent.get(item.phieu_kiem_ke_id) ?? [];
    list.push(item);
    byParent.set(item.phieu_kiem_ke_id, list);
  }

  return headers.map((h) => ({
    ...h,
    items: byParent.get(h.id) ?? [],
  }));
}

async function fetchStocktakeById(id: number, executor: Pool | PoolConnection = pool) {
  const [headers] = await executor.query<StocktakeRow[]>(
    `SELECT pk.id, pk.ma_phieu, pk.kho_id, k.ma_kho, k.ten_kho,
            pk.nguoi_tao_id, ut.ho_ten AS nguoi_tao_ten,
            pk.nguoi_duyet_id, ud.ho_ten AS nguoi_duyet_ten,
            DATE_FORMAT(pk.ngay_kiem_ke, '%Y-%m-%d %H:%i:%s') AS ngay_kiem_ke,
            DATE_FORMAT(pk.ngay_duyet, '%Y-%m-%d %H:%i:%s') AS ngay_duyet,
            pk.trang_thai, pk.ghi_chu
     FROM phieu_kiem_ke pk
     INNER JOIN kho k ON k.id = pk.kho_id
     INNER JOIN nguoi_dung ut ON ut.id = pk.nguoi_tao_id
     LEFT JOIN nguoi_dung ud ON ud.id = pk.nguoi_duyet_id
     WHERE pk.id = ?
     LIMIT 1`,
    [id],
  );

  if (!headers[0]) return null;
  const [full] = await attachStocktakeItems(headers, executor);
  return full;
}

// GET /api/inventory/stock (UC13 — all authenticated roles including DAI_LY)
router.get('/stock', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const khoId = typeof req.query.kho_id === 'string' ? req.query.kho_id.trim() : '';
    const hangHoaId = typeof req.query.hang_hoa_id === 'string' ? req.query.hang_hoa_id.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const onlyAvailable =
      typeof req.query.only_available === 'string' ? req.query.only_available.trim() : '';
    const nearExpiryDays =
      typeof req.query.near_expiry_days === 'string' ? req.query.near_expiry_days.trim() : '';

    const where: string[] = [];
    const params: unknown[] = [];

    if (khoId) {
      if (!/^\d+$/.test(khoId)) {
        return next(appError(400, 'VALIDATION_ERROR', 'kho_id không hợp lệ.'));
      }
      where.push('tk.kho_id = ?');
      params.push(Number(khoId));
    }
    if (hangHoaId) {
      if (!/^\d+$/.test(hangHoaId)) {
        return next(appError(400, 'VALIDATION_ERROR', 'hang_hoa_id không hợp lệ.'));
      }
      where.push('hh.id = ?');
      params.push(Number(hangHoaId));
    }
    if (search) {
      where.push('(hh.ma_hang LIKE ? OR hh.ten_hang LIKE ? OR lh.ma_lo LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    if (onlyAvailable === 'true') {
      where.push('tk.so_luong_kha_dung > 0');
    }
    if (nearExpiryDays) {
      if (!/^\d+$/.test(nearExpiryDays) || Number(nearExpiryDays) <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'near_expiry_days không hợp lệ.'));
      }
      where.push('lh.han_su_dung <= DATE_ADD(CURDATE(), INTERVAL ? DAY)');
      params.push(Number(nearExpiryDays));
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query<StockRow[]>(
      `SELECT tk.id AS ton_kho_id,
              tk.kho_id, k.ma_kho, k.ten_kho,
              hh.id AS hang_hoa_id, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh, hh.don_gia_ban,
              lh.id AS lo_hang_id, lh.ma_lo,
              DATE_FORMAT(lh.ngay_nhap, '%Y-%m-%d') AS ngay_nhap,
              DATE_FORMAT(lh.han_su_dung, '%Y-%m-%d') AS han_su_dung,
              DATEDIFF(lh.han_su_dung, CURDATE()) AS days_to_expiry,
              tk.so_luong_kha_dung, tk.so_luong_loi
       FROM ton_kho tk
       INNER JOIN kho k ON k.id = tk.kho_id
       INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
       INNER JOIN hang_hoa hh ON hh.id = lh.hang_hoa_id
       ${whereClause}
       ORDER BY lh.han_su_dung ASC, k.id ASC, hh.ma_hang ASC`,
      params,
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/inventory/near-expiry (UC15)
router.get(
  '/near-expiry',
  authorize('THU_KHO', 'NHAN_VIEN_KHO', 'TRUONG_PHONG_KD', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawDays = req.query.days !== undefined ? String(req.query.days).trim() : '30';
      if (!/^\d+$/.test(rawDays) || Number(rawDays) <= 0 || Number(rawDays) > 3650) {
        return next(appError(400, 'VALIDATION_ERROR', 'Tham số days phải là số nguyên dương (1..3650).'));
      }
      const days = Number(rawDays);

      const khoId = typeof req.query.kho_id === 'string' ? req.query.kho_id.trim() : '';
      const where: string[] = [
        'tk.so_luong_kha_dung > 0',
        'lh.han_su_dung <= DATE_ADD(CURDATE(), INTERVAL ? DAY)',
      ];
      const params: unknown[] = [days];

      if (khoId) {
        if (!/^\d+$/.test(khoId)) {
          return next(appError(400, 'VALIDATION_ERROR', 'kho_id không hợp lệ.'));
        }
        where.push('tk.kho_id = ?');
        params.push(Number(khoId));
      }

      const [rows] = await pool.query<StockRow[]>(
        `SELECT tk.id AS ton_kho_id,
                tk.kho_id, k.ma_kho, k.ten_kho,
                hh.id AS hang_hoa_id, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh, hh.don_gia_ban,
                lh.id AS lo_hang_id, lh.ma_lo,
                DATE_FORMAT(lh.ngay_nhap, '%Y-%m-%d') AS ngay_nhap,
                DATE_FORMAT(lh.han_su_dung, '%Y-%m-%d') AS han_su_dung,
                DATEDIFF(lh.han_su_dung, CURDATE()) AS days_to_expiry,
                tk.so_luong_kha_dung, tk.so_luong_loi
         FROM ton_kho tk
         INNER JOIN kho k ON k.id = tk.kho_id
         INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
         INNER JOIN hang_hoa hh ON hh.id = lh.hang_hoa_id
         WHERE ${where.join(' AND ')}
         ORDER BY lh.han_su_dung ASC, k.id ASC`,
        params,
      );

      res.json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/inventory/stocktakes (UC14)
router.get(
  '/stocktakes',
  authorize('THU_KHO', 'NHAN_VIEN_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const khoId = typeof req.query.kho_id === 'string' ? req.query.kho_id.trim() : '';
      const trangThai = typeof req.query.trang_thai === 'string' ? req.query.trang_thai.trim() : '';

      const where: string[] = [];
      const params: unknown[] = [];

      if (khoId) {
        if (!/^\d+$/.test(khoId)) {
          return next(appError(400, 'VALIDATION_ERROR', 'kho_id không hợp lệ.'));
        }
        where.push('pk.kho_id = ?');
        params.push(Number(khoId));
      }
      if (trangThai) {
        where.push('pk.trang_thai = ?');
        params.push(trangThai);
      }

      const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const [headers] = await pool.query<StocktakeRow[]>(
        `SELECT pk.id, pk.ma_phieu, pk.kho_id, k.ma_kho, k.ten_kho,
                pk.nguoi_tao_id, ut.ho_ten AS nguoi_tao_ten,
                pk.nguoi_duyet_id, ud.ho_ten AS nguoi_duyet_ten,
                DATE_FORMAT(pk.ngay_kiem_ke, '%Y-%m-%d %H:%i:%s') AS ngay_kiem_ke,
                DATE_FORMAT(pk.ngay_duyet, '%Y-%m-%d %H:%i:%s') AS ngay_duyet,
                pk.trang_thai, pk.ghi_chu
         FROM phieu_kiem_ke pk
         INNER JOIN kho k ON k.id = pk.kho_id
         INNER JOIN nguoi_dung ut ON ut.id = pk.nguoi_tao_id
         LEFT JOIN nguoi_dung ud ON ud.id = pk.nguoi_duyet_id
         ${whereClause}
         ORDER BY pk.ngay_kiem_ke DESC, pk.id DESC`,
        params,
      );

      const data = await attachStocktakeItems(headers);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/inventory/stocktakes (UC14)
router.post(
  '/stocktakes',
  authorize('THU_KHO', 'NHAN_VIEN_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createStocktakeSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Dữ liệu phiếu kiểm kê không hợp lệ.', parsed.error.flatten()),
        );
      }

      const data = parsed.data;
      const lotIds = data.items.map((it) => it.lo_hang_id);
      if (new Set(lotIds).size !== lotIds.length) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Danh sách kiểm kê không được chứa trùng lặp lô hàng.'),
        );
      }

      const stocktakeId = await withTransaction(async (conn) => {
        const [khoRows] = await conn.query<RowDataPacket[]>(`SELECT id FROM kho WHERE id = ? LIMIT 1`, [
          data.kho_id,
        ]);
        if (!khoRows[0]) {
          throw appError(404, 'NOT_FOUND', 'Không tìm thấy kho kiểm kê.');
        }

        const [lotRows] = await conn.query<Array<RowDataPacket & { id: number }>>(
          `SELECT id FROM lo_hang WHERE id IN (?)`,
          [lotIds],
        );
        if (lotRows.length !== lotIds.length) {
          throw appError(400, 'VALIDATION_ERROR', 'Một hoặc nhiều lô hàng không tồn tại.');
        }

        const [seqRows] = await conn.query<Array<RowDataPacket & { next_num: number }>>(
          `SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM phieu_kiem_ke FOR UPDATE`,
        );
        const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
          .format(new Date())
          .slice(0, 4);
        const maPhieu = `KK-${year}-${String(seqRows[0].next_num).padStart(4, '0')}`;

        const [pkRes] = await conn.query<ResultSetHeader>(
          `INSERT INTO phieu_kiem_ke (ma_phieu, kho_id, nguoi_tao_id, trang_thai, ghi_chu)
           VALUES (?, ?, ?, 'CHO_DUYET', ?)`,
          [maPhieu, data.kho_id, req.user!.id, data.ghi_chu ?? null],
        );
        const newId = pkRes.insertId;

        for (const item of data.items) {
          const [tkRows] = await conn.query<Array<RowDataPacket & { so_luong_kha_dung: number }>>(
            `SELECT so_luong_kha_dung FROM ton_kho WHERE kho_id = ? AND lo_hang_id = ? LIMIT 1`,
            [data.kho_id, item.lo_hang_id],
          );
          const soLuongHeThong = tkRows[0]?.so_luong_kha_dung ?? 0;
          const chenhLech = item.so_luong_thuc_te - soLuongHeThong;

          await conn.query<ResultSetHeader>(
            `INSERT INTO ct_kiem_ke
               (phieu_kiem_ke_id, lo_hang_id, so_luong_he_thong, so_luong_thuc_te, chenh_lech, ghi_chu)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              newId,
              item.lo_hang_id,
              soLuongHeThong,
              item.so_luong_thuc_te,
              chenhLech,
              item.ghi_chu ?? null,
            ],
          );
        }

        await logAudit(
          {
            nguoi_dung_id: req.user!.id,
            hanh_dong: 'CREATE_STOCKTAKE',
            doi_tuong: 'PHIEU_KIEM_KE',
            doi_tuong_id: newId,
            ma_chung_tu: maPhieu,
            chi_tiet: { kho_id: data.kho_id, so_dong: data.items.length },
            ip_address: getClientIp(req),
          },
          conn,
        );

        return newId;
      });

      const created = await fetchStocktakeById(stocktakeId);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/inventory/stocktakes/:id/approve (UC14)
router.post(
  '/stocktakes/:id/approve',
  authorize('THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'ID phiếu kiểm kê không hợp lệ.'));
      }

      await withTransaction(async (conn) => {
        const [pkRows] = await conn.query<
          Array<
            RowDataPacket & {
              id: number;
              ma_phieu: string;
              kho_id: number;
              trang_thai: 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI';
            }
          >
        >(`SELECT id, ma_phieu, kho_id, trang_thai FROM phieu_kiem_ke WHERE id = ? FOR UPDATE`, [id]);

        const phieu = pkRows[0];
        if (!phieu) {
          throw appError(404, 'NOT_FOUND', 'Không tìm thấy phiếu kiểm kê.');
        }

        if (phieu.trang_thai !== 'CHO_DUYET') {
          throw appError(
            400,
            'INVALID_STATE_TRANSITION',
            `Phiếu kiểm kê ${phieu.ma_phieu} đang ở trạng thái ${phieu.trang_thai}, không thể duyệt.`,
          );
        }

        const [lines] = await conn.query<
          Array<
            RowDataPacket & {
              id: number;
              lo_hang_id: number;
              so_luong_thuc_te: number;
            }
          >
        >(
          `SELECT id, lo_hang_id, so_luong_thuc_te
           FROM ct_kiem_ke
           WHERE phieu_kiem_ke_id = ?
           ORDER BY id ASC`,
          [id],
        );

        const adjustments: Array<{ lo_hang_id: number; old_qty: number; new_qty: number; chenh_lech: number }> = [];

        for (const line of lines) {
          if (line.so_luong_thuc_te < 0) {
            throw appError(400, 'VALIDATION_ERROR', 'Số lượng thực tế không thể nhỏ hơn 0.');
          }

          const [tkRows] = await conn.query<
            Array<RowDataPacket & { id: number; so_luong_kha_dung: number }>
          >(
            `SELECT id, so_luong_kha_dung
             FROM ton_kho
             WHERE kho_id = ? AND lo_hang_id = ?
             FOR UPDATE`,
            [phieu.kho_id, line.lo_hang_id],
          );

          const currentQty = tkRows[0]?.so_luong_kha_dung ?? 0;
          const chenhLech = line.so_luong_thuc_te - currentQty;

          if (tkRows[0]) {
            await conn.query<ResultSetHeader>(
              `UPDATE ton_kho SET so_luong_kha_dung = ? WHERE id = ?`,
              [line.so_luong_thuc_te, tkRows[0].id],
            );
          } else {
            await conn.query<ResultSetHeader>(
              `INSERT INTO ton_kho (kho_id, lo_hang_id, so_luong_kha_dung, so_luong_loi)
               VALUES (?, ?, ?, 0)`,
              [phieu.kho_id, line.lo_hang_id, line.so_luong_thuc_te],
            );
          }

          await conn.query<ResultSetHeader>(
            `UPDATE ct_kiem_ke
             SET so_luong_he_thong = ?, chenh_lech = ?
             WHERE id = ?`,
            [currentQty, chenhLech, line.id],
          );

          adjustments.push({
            lo_hang_id: line.lo_hang_id,
            old_qty: currentQty,
            new_qty: line.so_luong_thuc_te,
            chenh_lech: chenhLech,
          });
        }

        await conn.query<ResultSetHeader>(
          `UPDATE phieu_kiem_ke
           SET trang_thai = 'DA_DUYET', nguoi_duyet_id = ?, ngay_duyet = NOW()
           WHERE id = ?`,
          [req.user!.id, id],
        );

        await logAudit(
          {
            nguoi_dung_id: req.user!.id,
            hanh_dong: 'APPROVE_STOCKTAKE',
            doi_tuong: 'PHIEU_KIEM_KE',
            doi_tuong_id: id,
            ma_chung_tu: phieu.ma_phieu,
            chi_tiet: { kho_id: phieu.kho_id, adjustments },
            ip_address: getClientIp(req),
          },
          conn,
        );
      });

      const updated = await fetchStocktakeById(id);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
