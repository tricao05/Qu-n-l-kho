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

function getTodayVN(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

interface InboundSummaryRow extends RowDataPacket {
  id: number;
  ma_phieu: string;
  kho_id: number;
  ma_kho: string;
  ten_kho: string;
  nha_cung_cap_id: number;
  ten_ncc: string;
  nguoi_tao_id: number;
  nguoi_tao_ten: string;
  nguoi_duyet_id: number | null;
  nguoi_duyet_ten: string | null;
  ngay_nhap: string;
  ngay_duyet: string | null;
  tong_tien: number;
  trang_thai: 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI';
  ghi_chu: string | null;
  ly_do_tu_choi: string | null;
  so_dong: number;
}

interface InboundItemRow extends RowDataPacket {
  id: number;
  phieu_nhap_id: number;
  hang_hoa_id: number;
  ma_hang: string;
  ten_hang: string;
  don_vi_tinh: string;
  ma_lo: string;
  ngay_san_xuat: string | null;
  han_su_dung: string;
  so_luong: number;
  don_gia_nhap: number;
  thanh_tien: number;
  lo_hang_id: number | null;
}

const inboundItemSchema = z.object({
  hang_hoa_id: z.coerce.number().int().positive('Hàng hóa không hợp lệ.'),
  ma_lo: z.string().trim().min(1, 'Mã lô không được để trống.').max(60),
  ngay_san_xuat: z.string().trim().nullable().optional(),
  han_su_dung: z.string().trim().min(1, 'Hạn sử dụng không được để trống.'),
  so_luong: z.coerce.number().int().positive('Số lượng nhập phải > 0.'),
  don_gia_nhap: z.coerce.number().min(0, 'Đơn giá nhập phải >= 0.'),
});

const createInboundSchema = z.object({
  kho_id: z.coerce.number().int().positive('Kho nhập không hợp lệ.'),
  nha_cung_cap_id: z.coerce.number().int().positive('Nhà cung cấp không hợp lệ.'),
  ghi_chu: z.string().trim().max(1000).nullable().optional(),
  items: z.array(inboundItemSchema).min(1, 'Phiếu nhập phải có ít nhất 1 dòng hàng hóa.'),
});

const rejectInboundSchema = z.object({
  ly_do_tu_choi: z.string().trim().min(1, 'Vui lòng nhập lý do từ chối.').max(1000),
});

async function fetchInboundDetail(
  id: number,
  executor: Pool | PoolConnection = pool,
): Promise<(InboundSummaryRow & { items: InboundItemRow[] }) | null> {
  const [headers] = await executor.query<InboundSummaryRow[]>(
    `SELECT pn.id, pn.ma_phieu, pn.kho_id, k.ma_kho, k.ten_kho,
            pn.nha_cung_cap_id, ncc.ten_ncc,
            pn.nguoi_tao_id, ut.ho_ten AS nguoi_tao_ten,
            pn.nguoi_duyet_id, ud.ho_ten AS nguoi_duyet_ten,
            DATE_FORMAT(pn.ngay_nhap, '%Y-%m-%d %H:%i:%s') AS ngay_nhap,
            DATE_FORMAT(pn.ngay_duyet, '%Y-%m-%d %H:%i:%s') AS ngay_duyet,
            pn.tong_tien, pn.trang_thai, pn.ghi_chu, pn.ly_do_tu_choi,
            (SELECT COUNT(*) FROM ct_phieu_nhap ct WHERE ct.phieu_nhap_id = pn.id) AS so_dong
     FROM phieu_nhap pn
     INNER JOIN kho k ON k.id = pn.kho_id
     INNER JOIN nha_cung_cap ncc ON ncc.id = pn.nha_cung_cap_id
     INNER JOIN nguoi_dung ut ON ut.id = pn.nguoi_tao_id
     LEFT JOIN nguoi_dung ud ON ud.id = pn.nguoi_duyet_id
     WHERE pn.id = ?
     LIMIT 1`,
    [id],
  );

  const header = headers[0];
  if (!header) return null;

  const [items] = await executor.query<InboundItemRow[]>(
    `SELECT ct.id, ct.phieu_nhap_id, ct.hang_hoa_id,
            hh.ma_hang, hh.ten_hang, hh.don_vi_tinh,
            ct.ma_lo,
            DATE_FORMAT(ct.ngay_san_xuat, '%Y-%m-%d') AS ngay_san_xuat,
            DATE_FORMAT(ct.han_su_dung, '%Y-%m-%d') AS han_su_dung,
            ct.so_luong, ct.don_gia_nhap, ct.thanh_tien, ct.lo_hang_id
     FROM ct_phieu_nhap ct
     INNER JOIN hang_hoa hh ON hh.id = ct.hang_hoa_id
     WHERE ct.phieu_nhap_id = ?
     ORDER BY ct.id ASC`,
    [id],
  );

  return {
    ...header,
    items,
  };
}

// GET /api/inbound
router.get(
  '/',
  authorize('NHAN_VIEN_KHO', 'THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const khoId = typeof req.query.kho_id === 'string' ? req.query.kho_id.trim() : '';
      const trangThai = typeof req.query.trang_thai === 'string' ? req.query.trang_thai.trim() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

      const where: string[] = [];
      const params: unknown[] = [];

      if (khoId) {
        if (!/^\d+$/.test(khoId)) {
          return next(appError(400, 'VALIDATION_ERROR', 'kho_id không hợp lệ.'));
        }
        where.push('pn.kho_id = ?');
        params.push(Number(khoId));
      }
      if (trangThai) {
        where.push('pn.trang_thai = ?');
        params.push(trangThai);
      }
      if (search) {
        where.push('(pn.ma_phieu LIKE ? OR ncc.ten_ncc LIKE ? OR k.ten_kho LIKE ?)');
        const like = `%${search}%`;
        params.push(like, like, like);
      }

      const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const [rows] = await pool.query<InboundSummaryRow[]>(
        `SELECT pn.id, pn.ma_phieu, pn.kho_id, k.ma_kho, k.ten_kho,
                pn.nha_cung_cap_id, ncc.ten_ncc,
                pn.nguoi_tao_id, ut.ho_ten AS nguoi_tao_ten,
                pn.nguoi_duyet_id, ud.ho_ten AS nguoi_duyet_ten,
                DATE_FORMAT(pn.ngay_nhap, '%Y-%m-%d %H:%i:%s') AS ngay_nhap,
                DATE_FORMAT(pn.ngay_duyet, '%Y-%m-%d %H:%i:%s') AS ngay_duyet,
                pn.tong_tien, pn.trang_thai, pn.ghi_chu, pn.ly_do_tu_choi,
                COUNT(ct.id) AS so_dong
         FROM phieu_nhap pn
         INNER JOIN kho k ON k.id = pn.kho_id
         INNER JOIN nha_cung_cap ncc ON ncc.id = pn.nha_cung_cap_id
         INNER JOIN nguoi_dung ut ON ut.id = pn.nguoi_tao_id
         LEFT JOIN nguoi_dung ud ON ud.id = pn.nguoi_duyet_id
         LEFT JOIN ct_phieu_nhap ct ON ct.phieu_nhap_id = pn.id
         ${whereClause}
         GROUP BY pn.id
         ORDER BY pn.ngay_nhap DESC, pn.id DESC`,
        params,
      );

      res.json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/inbound (UC10 + UC11)
router.post(
  '/',
  authorize('NHAN_VIEN_KHO', 'THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createInboundSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Dữ liệu phiếu nhập không hợp lệ.', parsed.error.flatten()),
        );
      }

      const data = parsed.data;
      const today = getTodayVN();

      // UC11: validate every line has non-empty ma_lo and han_su_dung > today
      for (let i = 0; i < data.items.length; i += 1) {
        const item = data.items[i];
        if (!item.ma_lo || item.ma_lo.trim().length === 0) {
          return next(
            appError(400, 'VALIDATION_ERROR', `Dòng ${i + 1}: Mã lô (ma_lo) không được để trống.`),
          );
        }
        if (!isValidCalendarDate(item.han_su_dung)) {
          return next(
            appError(400, 'VALIDATION_ERROR', `Dòng ${i + 1}: Hạn sử dụng phải có định dạng YYYY-MM-DD hợp lệ.`),
          );
        }
        if (item.han_su_dung <= today) {
          return next(
            appError(
              400,
              'VALIDATION_ERROR',
              `Dòng ${i + 1} (${item.ma_lo}): Hạn sử dụng (${item.han_su_dung}) phải lớn hơn ngày hiện tại (${today}).`,
            ),
          );
        }
        if (item.ngay_san_xuat) {
          if (!isValidCalendarDate(item.ngay_san_xuat)) {
            return next(
              appError(400, 'VALIDATION_ERROR', `Dòng ${i + 1}: Ngày sản xuất phải có định dạng YYYY-MM-DD hợp lệ.`),
            );
          }
          if (item.ngay_san_xuat > item.han_su_dung) {
            return next(
              appError(400, 'VALIDATION_ERROR', `Dòng ${i + 1}: Ngày sản xuất không thể lớn hơn hạn sử dụng.`),
            );
          }
        }
      }

      const inboundId = await withTransaction(async (conn) => {
        const [khoRows] = await conn.query<RowDataPacket[]>(`SELECT id FROM kho WHERE id = ? LIMIT 1`, [
          data.kho_id,
        ]);
        if (!khoRows[0]) {
          throw appError(404, 'NOT_FOUND', 'Không tìm thấy kho nhập.');
        }

        const [nccRows] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM nha_cung_cap WHERE id = ? LIMIT 1`,
          [data.nha_cung_cap_id],
        );
        if (!nccRows[0]) {
          throw appError(404, 'NOT_FOUND', 'Không tìm thấy nhà cung cấp.');
        }

        const skuIds = [...new Set(data.items.map((it) => it.hang_hoa_id))];
        const [skuRows] = await conn.query<Array<RowDataPacket & { id: number }>>(
          `SELECT id FROM hang_hoa WHERE id IN (?)`,
          [skuIds],
        );
        if (skuRows.length !== skuIds.length) {
          throw appError(400, 'VALIDATION_ERROR', 'Một hoặc nhiều hàng hóa không tồn tại.');
        }

        const [seqRows] = await conn.query<Array<RowDataPacket & { next_num: number }>>(
          `SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM phieu_nhap FOR UPDATE`,
        );
        const year = today.slice(0, 4);
        const maPhieu = `PN-${year}-${String(seqRows[0].next_num).padStart(4, '0')}`;

        let tongTien = 0;
        for (const item of data.items) {
          tongTien += item.so_luong * item.don_gia_nhap;
        }

        const [pnRes] = await conn.query<ResultSetHeader>(
          `INSERT INTO phieu_nhap
             (ma_phieu, kho_id, nha_cung_cap_id, nguoi_tao_id, tong_tien, trang_thai, ghi_chu)
           VALUES (?, ?, ?, ?, ?, 'CHO_DUYET', ?)`,
          [maPhieu, data.kho_id, data.nha_cung_cap_id, req.user!.id, tongTien, data.ghi_chu ?? null],
        );

        const newId = pnRes.insertId;
        for (const item of data.items) {
          const thanhTien = item.so_luong * item.don_gia_nhap;
          await conn.query<ResultSetHeader>(
            `INSERT INTO ct_phieu_nhap
               (phieu_nhap_id, hang_hoa_id, ma_lo, ngay_san_xuat, han_su_dung, so_luong, don_gia_nhap, thanh_tien)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              newId,
              item.hang_hoa_id,
              item.ma_lo,
              item.ngay_san_xuat || null,
              item.han_su_dung,
              item.so_luong,
              item.don_gia_nhap,
              thanhTien,
            ],
          );
        }

        await logAudit(
          {
            nguoi_dung_id: req.user!.id,
            hanh_dong: 'CREATE_INBOUND',
            doi_tuong: 'PHIEU_NHAP',
            doi_tuong_id: newId,
            ma_chung_tu: maPhieu,
            chi_tiet: { kho_id: data.kho_id, so_dong: data.items.length, tong_tien: tongTien },
            ip_address: getClientIp(req),
          },
          conn,
        );

        return newId;
      });

      const created = await fetchInboundDetail(inboundId);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/inbound/:id
router.get(
  '/:id',
  authorize('NHAN_VIEN_KHO', 'THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'ID phiếu nhập không hợp lệ.'));
      }

      const detail = await fetchInboundDetail(id);
      if (!detail) {
        return next(appError(404, 'NOT_FOUND', 'Không tìm thấy phiếu nhập.'));
      }

      res.json({ success: true, data: detail });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/inbound/:id/approve (UC12)
router.post(
  '/:id/approve',
  authorize('THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'ID phiếu nhập không hợp lệ.'));
      }

      const today = getTodayVN();

      await withTransaction(async (conn) => {
        const [pnRows] = await conn.query<
          Array<
            RowDataPacket & {
              id: number;
              ma_phieu: string;
              kho_id: number;
              tong_tien: number;
              trang_thai: 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI';
            }
          >
        >(`SELECT id, ma_phieu, kho_id, tong_tien, trang_thai FROM phieu_nhap WHERE id = ? FOR UPDATE`, [
          id,
        ]);

        const phieu = pnRows[0];
        if (!phieu) {
          throw appError(404, 'NOT_FOUND', 'Không tìm thấy phiếu nhập.');
        }

        if (phieu.trang_thai !== 'CHO_DUYET') {
          throw appError(
            400,
            'INVALID_STATE_TRANSITION',
            `Phiếu nhập ${phieu.ma_phieu} đang ở trạng thái ${phieu.trang_thai}, không thể duyệt.`,
          );
        }

        const [lines] = await conn.query<
          Array<
            RowDataPacket & {
              id: number;
              hang_hoa_id: number;
              ma_lo: string;
              ngay_san_xuat: string | null;
              han_su_dung: string;
              so_luong: number;
              don_gia_nhap: number;
            }
          >
        >(
          `SELECT id, hang_hoa_id, ma_lo,
                  DATE_FORMAT(ngay_san_xuat, '%Y-%m-%d') AS ngay_san_xuat,
                  DATE_FORMAT(han_su_dung, '%Y-%m-%d') AS han_su_dung,
                  so_luong, don_gia_nhap
           FROM ct_phieu_nhap
           WHERE phieu_nhap_id = ?
           ORDER BY id ASC`,
          [id],
        );

        if (lines.length === 0) {
          throw appError(400, 'VALIDATION_ERROR', 'Phiếu nhập không có dòng hàng hóa.');
        }

        for (const line of lines) {
          if (line.han_su_dung <= today) {
            throw appError(
              400,
              'VALIDATION_ERROR',
              `Lô ${line.ma_lo} đã hết hạn hoặc đến hạn hôm nay (${line.han_su_dung}), không thể duyệt nhập kho.`,
            );
          }

          const [existingLotRows] = await conn.query<
            Array<RowDataPacket & { id: number; hang_hoa_id: number }>
          >(`SELECT id, hang_hoa_id FROM lo_hang WHERE ma_lo = ? FOR UPDATE`, [line.ma_lo]);

          let loHangId: number;
          if (existingLotRows[0]) {
            if (existingLotRows[0].hang_hoa_id !== line.hang_hoa_id) {
              throw appError(
                409,
                'DUPLICATE_ENTRY',
                `Mã lô ${line.ma_lo} đã tồn tại cho một mặt hàng khác.`,
              );
            }
            loHangId = existingLotRows[0].id;
          } else {
            const [lotRes] = await conn.query<ResultSetHeader>(
              `INSERT INTO lo_hang
                 (ma_lo, hang_hoa_id, ngay_san_xuat, ngay_nhap, han_su_dung, gia_von, so_luong_ban_dau)
               VALUES (?, ?, ?, CURDATE(), ?, ?, ?)`,
              [
                line.ma_lo,
                line.hang_hoa_id,
                line.ngay_san_xuat || null,
                line.han_su_dung,
                line.don_gia_nhap,
                line.so_luong,
              ],
            );
            loHangId = lotRes.insertId;
          }

          await conn.query<ResultSetHeader>(
            `INSERT INTO ton_kho (kho_id, lo_hang_id, so_luong_kha_dung, so_luong_loi)
             VALUES (?, ?, ?, 0)
             ON DUPLICATE KEY UPDATE so_luong_kha_dung = so_luong_kha_dung + VALUES(so_luong_kha_dung)`,
            [phieu.kho_id, loHangId, line.so_luong],
          );

          await conn.query<ResultSetHeader>(
            `UPDATE ct_phieu_nhap SET lo_hang_id = ? WHERE id = ?`,
            [loHangId, line.id],
          );
        }

        await conn.query<ResultSetHeader>(
          `UPDATE phieu_nhap
           SET trang_thai = 'DA_DUYET', nguoi_duyet_id = ?, ngay_duyet = NOW()
           WHERE id = ?`,
          [req.user!.id, id],
        );

        await logAudit(
          {
            nguoi_dung_id: req.user!.id,
            hanh_dong: 'APPROVE_INBOUND',
            doi_tuong: 'PHIEU_NHAP',
            doi_tuong_id: id,
            ma_chung_tu: phieu.ma_phieu,
            chi_tiet: { kho_id: phieu.kho_id, tong_tien: phieu.tong_tien, so_dong: lines.length },
            ip_address: getClientIp(req),
          },
          conn,
        );
      });

      const updated = await fetchInboundDetail(id);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/inbound/:id/reject (UC12)
router.post(
  '/:id/reject',
  authorize('THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'ID phiếu nhập không hợp lệ.'));
      }

      const parsed = rejectInboundSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Vui lòng cung cấp lý do từ chối.', parsed.error.flatten()),
        );
      }

      const { ly_do_tu_choi } = parsed.data;

      await withTransaction(async (conn) => {
        const [pnRows] = await conn.query<
          Array<RowDataPacket & { id: number; ma_phieu: string; trang_thai: string }>
        >(`SELECT id, ma_phieu, trang_thai FROM phieu_nhap WHERE id = ? FOR UPDATE`, [id]);

        const phieu = pnRows[0];
        if (!phieu) {
          throw appError(404, 'NOT_FOUND', 'Không tìm thấy phiếu nhập.');
        }

        if (phieu.trang_thai !== 'CHO_DUYET') {
          throw appError(
            400,
            'INVALID_STATE_TRANSITION',
            `Phiếu nhập ${phieu.ma_phieu} đang ở trạng thái ${phieu.trang_thai}, không thể từ chối.`,
          );
        }

        await conn.query<ResultSetHeader>(
          `UPDATE phieu_nhap
           SET trang_thai = 'TU_CHOI', nguoi_duyet_id = ?, ngay_duyet = NOW(), ly_do_tu_choi = ?
           WHERE id = ?`,
          [req.user!.id, ly_do_tu_choi, id],
        );

        await logAudit(
          {
            nguoi_dung_id: req.user!.id,
            hanh_dong: 'REJECT_INBOUND',
            doi_tuong: 'PHIEU_NHAP',
            doi_tuong_id: id,
            ma_chung_tu: phieu.ma_phieu,
            chi_tiet: { ly_do_tu_choi },
            ip_address: getClientIp(req),
          },
          conn,
        );
      });

      const updated = await fetchInboundDetail(id);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
