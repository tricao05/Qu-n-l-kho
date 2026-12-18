import { NextFunction, Request, Response, Router } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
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

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === 'ER_DUP_ENTRY';
}

interface WarehouseRow extends RowDataPacket {
  id: number;
  ma_kho: string;
  ten_kho: string;
  dia_chi: string;
  khu_vuc: string;
  trang_thai: 'HOAT_DONG' | 'BAO_TRI';
}

interface ProductRow extends RowDataPacket {
  id: number;
  ma_hang: string;
  ten_hang: string;
  nhom_hang: string | null;
  don_vi_tinh: string;
  gia_nhap: number;
  don_gia_ban: number;
  nha_cung_cap_id: number;
  ten_ncc: string;
  nguong_ton_toi_thieu: number;
  mo_ta: string | null;
  trang_thai: 'DANG_BAN' | 'NGUNG_BAN';
  tong_ton_kha_dung: number;
}

interface SupplierRow extends RowDataPacket {
  id: number;
  ma_ncc: string;
  ten_ncc: string;
  dia_chi: string | null;
  so_dien_thoai: string | null;
  email: string | null;
  nguoi_lien_he: string | null;
  trang_thai: 'HOAT_DONG' | 'NGUNG_HOP_TAC';
  created_at: string;
  updated_at: string;
}

interface DealerRow extends RowDataPacket {
  id: number;
  ma_dai_ly: string;
  ten_dai_ly: string;
  dia_chi: string;
  khu_vuc: string | null;
  so_dien_thoai: string | null;
  email: string | null;
  nguoi_lien_he: string | null;
  han_muc: number;
  cong_no_hien_tai: number;
  cong_no_tam_tinh: number;
  han_muc_con_lai: number;
  trang_thai: 'HOAT_DONG' | 'KHOA';
}

const createProductSchema = z.object({
  ma_hang: z.string().trim().min(1, 'Mã hàng không được để trống.').max(50),
  ten_hang: z.string().trim().min(1, 'Tên hàng không được để trống.').max(200),
  nhom_hang: z.string().trim().max(100).nullable().optional(),
  don_vi_tinh: z.string().trim().min(1, 'Đơn vị tính không được để trống.').max(50),
  gia_nhap: z.coerce.number().min(0, 'Giá nhập phải >= 0.'),
  don_gia_ban: z.coerce.number().min(0, 'Đơn giá bán phải >= 0.'),
  nha_cung_cap_id: z.coerce.number().int().positive('Nhà cung cấp không hợp lệ.'),
  nguong_ton_toi_thieu: z.coerce.number().int().min(0, 'Ngưỡng tồn tối thiểu phải >= 0.').default(50),
  mo_ta: z.string().trim().nullable().optional(),
});

const updateProductSchema = z.object({
  ten_hang: z.string().trim().min(1).max(200).optional(),
  nhom_hang: z.string().trim().max(100).nullable().optional(),
  don_vi_tinh: z.string().trim().min(1).max(50).optional(),
  gia_nhap: z.coerce.number().min(0).optional(),
  don_gia_ban: z.coerce.number().min(0).optional(),
  nha_cung_cap_id: z.coerce.number().int().positive().optional(),
  nguong_ton_toi_thieu: z.coerce.number().int().min(0).optional(),
  mo_ta: z.string().trim().nullable().optional(),
  trang_thai: z.enum(['DANG_BAN', 'NGUNG_BAN']).optional(),
});

const createSupplierSchema = z.object({
  ma_ncc: z.string().trim().min(1, 'Mã nhà cung cấp không được để trống.').max(50),
  ten_ncc: z.string().trim().min(1, 'Tên nhà cung cấp không được để trống.').max(200),
  dia_chi: z.string().trim().max(300).nullable().optional(),
  so_dien_thoai: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().email('Email không hợp lệ.').max(150).nullable().optional().or(z.literal('')),
  nguoi_lien_he: z.string().trim().max(150).nullable().optional(),
});

const updateSupplierSchema = z.object({
  ten_ncc: z.string().trim().min(1).max(200).optional(),
  dia_chi: z.string().trim().max(300).nullable().optional(),
  so_dien_thoai: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().email('Email không hợp lệ.').max(150).nullable().optional().or(z.literal('')),
  nguoi_lien_he: z.string().trim().max(150).nullable().optional(),
  trang_thai: z.enum(['HOAT_DONG', 'NGUNG_HOP_TAC']).optional(),
});

const createDealerSchema = z.object({
  ma_dai_ly: z.string().trim().min(1, 'Mã đại lý không được để trống.').max(50),
  ten_dai_ly: z.string().trim().min(1, 'Tên đại lý không được để trống.').max(200),
  dia_chi: z.string().trim().min(1, 'Địa chỉ không được để trống.').max(300),
  khu_vuc: z.string().trim().max(100).nullable().optional(),
  so_dien_thoai: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().email('Email không hợp lệ.').max(150).nullable().optional().or(z.literal('')),
  nguoi_lien_he: z.string().trim().max(150).nullable().optional(),
  han_muc: z.coerce.number().min(0, 'Hạn mức phải >= 0.').default(0),
});

const updateDealerSchema = z.object({
  ten_dai_ly: z.string().trim().min(1).max(200).optional(),
  dia_chi: z.string().trim().min(1).max(300).optional(),
  khu_vuc: z.string().trim().max(100).nullable().optional(),
  so_dien_thoai: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().email('Email không hợp lệ.').max(150).nullable().optional().or(z.literal('')),
  nguoi_lien_he: z.string().trim().max(150).nullable().optional(),
  trang_thai: z.enum(['HOAT_DONG', 'KHOA']).optional(),
});

const creditLimitSchema = z.object({
  han_muc: z.coerce.number().min(0, 'Hạn mức tín dụng phải >= 0.'),
  ghi_chu: z.string().trim().max(500).nullable().optional(),
});

async function fetchProductById(id: number): Promise<ProductRow | null> {
  const [rows] = await pool.query<ProductRow[]>(
    `SELECT hh.id, hh.ma_hang, hh.ten_hang, hh.nhom_hang, hh.don_vi_tinh,
            hh.gia_nhap, hh.don_gia_ban, hh.nha_cung_cap_id, ncc.ten_ncc,
            hh.nguong_ton_toi_thieu, hh.mo_ta, hh.trang_thai,
            COALESCE(st.tong_ton_kha_dung, 0) AS tong_ton_kha_dung
     FROM hang_hoa hh
     INNER JOIN nha_cung_cap ncc ON ncc.id = hh.nha_cung_cap_id
     LEFT JOIN (
       SELECT lh.hang_hoa_id, SUM(tk.so_luong_kha_dung) AS tong_ton_kha_dung
       FROM ton_kho tk
       INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
       GROUP BY lh.hang_hoa_id
     ) st ON st.hang_hoa_id = hh.id
     WHERE hh.id = ?
     LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

async function fetchSupplierById(id: number): Promise<SupplierRow | null> {
  const [rows] = await pool.query<SupplierRow[]>(
    `SELECT id, ma_ncc, ten_ncc, dia_chi, so_dien_thoai, email, nguoi_lien_he, trang_thai,
            DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
            DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
     FROM nha_cung_cap
     WHERE id = ?
     LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

async function fetchDealerById(id: number): Promise<DealerRow | null> {
  const [rows] = await pool.query<DealerRow[]>(
    `SELECT id, ma_dai_ly, ten_dai_ly, dia_chi, khu_vuc, so_dien_thoai, email, nguoi_lien_he,
            han_muc, cong_no_hien_tai, cong_no_tam_tinh,
            (han_muc - cong_no_hien_tai - cong_no_tam_tinh) AS han_muc_con_lai,
            trang_thai
     FROM dai_ly
     WHERE id = ?
     LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

// GET /api/catalog/warehouses
router.get('/warehouses', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [rows] = await pool.query<WarehouseRow[]>(
      `SELECT id, ma_kho, ten_kho, dia_chi, khu_vuc, trang_thai
       FROM kho
       ORDER BY id ASC`,
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/catalog/products (UC07/UC13/UC16)
router.get('/products', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const nhomHang = typeof req.query.nhom_hang === 'string' ? req.query.nhom_hang.trim() : '';
    const nhaCungCapId =
      typeof req.query.nha_cung_cap_id === 'string' ? req.query.nha_cung_cap_id.trim() : '';
    const trangThai = typeof req.query.trang_thai === 'string' ? req.query.trang_thai.trim() : '';

    const where: string[] = [];
    const params: unknown[] = [];

    if (search) {
      where.push('(hh.ma_hang LIKE ? OR hh.ten_hang LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like);
    }
    if (nhomHang) {
      where.push('hh.nhom_hang = ?');
      params.push(nhomHang);
    }
    if (nhaCungCapId) {
      if (!/^\d+$/.test(nhaCungCapId)) {
        return next(appError(400, 'VALIDATION_ERROR', 'nha_cung_cap_id không hợp lệ.'));
      }
      where.push('hh.nha_cung_cap_id = ?');
      params.push(Number(nhaCungCapId));
    }
    if (trangThai) {
      where.push('hh.trang_thai = ?');
      params.push(trangThai);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query<ProductRow[]>(
      `SELECT hh.id, hh.ma_hang, hh.ten_hang, hh.nhom_hang, hh.don_vi_tinh,
              hh.gia_nhap, hh.don_gia_ban, hh.nha_cung_cap_id, ncc.ten_ncc,
              hh.nguong_ton_toi_thieu, hh.mo_ta, hh.trang_thai,
              COALESCE(st.tong_ton_kha_dung, 0) AS tong_ton_kha_dung
       FROM hang_hoa hh
       INNER JOIN nha_cung_cap ncc ON ncc.id = hh.nha_cung_cap_id
       LEFT JOIN (
         SELECT lh.hang_hoa_id, SUM(tk.so_luong_kha_dung) AS tong_ton_kha_dung
         FROM ton_kho tk
         INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
         GROUP BY lh.hang_hoa_id
       ) st ON st.hang_hoa_id = hh.id
       ${whereClause}
       ORDER BY hh.id ASC`,
      params,
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/catalog/products (UC07)
router.post(
  '/products',
  authorize('THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createProductSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Dữ liệu hàng hóa không hợp lệ.', parsed.error.flatten()),
        );
      }

      const data = parsed.data;
      const [nccRows] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM nha_cung_cap WHERE id = ? LIMIT 1`,
        [data.nha_cung_cap_id],
      );
      if (!nccRows[0]) {
        return next(appError(400, 'VALIDATION_ERROR', 'Nhà cung cấp không tồn tại.'));
      }

      let productId: number;
      try {
        productId = await withTransaction(async (conn) => {
          const [resInsert] = await conn.query<ResultSetHeader>(
            `INSERT INTO hang_hoa
               (ma_hang, ten_hang, nhom_hang, don_vi_tinh, gia_nhap, don_gia_ban, nha_cung_cap_id, nguong_ton_toi_thieu, mo_ta)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              data.ma_hang,
              data.ten_hang,
              data.nhom_hang ?? null,
              data.don_vi_tinh,
              data.gia_nhap,
              data.don_gia_ban,
              data.nha_cung_cap_id,
              data.nguong_ton_toi_thieu,
              data.mo_ta ?? null,
            ],
          );

          await logAudit(
            {
              nguoi_dung_id: req.user!.id,
              hanh_dong: 'CREATE_PRODUCT',
              doi_tuong: 'HANG_HOA',
              doi_tuong_id: resInsert.insertId,
              ma_chung_tu: data.ma_hang,
              chi_tiet: { ten_hang: data.ten_hang, don_gia_ban: data.don_gia_ban },
              ip_address: getClientIp(req),
            },
            conn,
          );

          return resInsert.insertId;
        });
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          return next(appError(409, 'DUPLICATE_ENTRY', 'Mã hàng hóa đã tồn tại.'));
        }
        throw err;
      }

      const created = await fetchProductById(productId);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  },
);

// PUT /api/catalog/products/:id (UC07)
router.put(
  '/products/:id',
  authorize('THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'ID hàng hóa không hợp lệ.'));
      }

      const parsed = updateProductSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Dữ liệu cập nhật hàng hóa không hợp lệ.', parsed.error.flatten()),
        );
      }

      const existing = await fetchProductById(id);
      if (!existing) {
        return next(appError(404, 'NOT_FOUND', 'Không tìm thấy hàng hóa.'));
      }

      const data = parsed.data;
      if (data.nha_cung_cap_id !== undefined) {
        const [nccRows] = await pool.query<RowDataPacket[]>(
          `SELECT id FROM nha_cung_cap WHERE id = ? LIMIT 1`,
          [data.nha_cung_cap_id],
        );
        if (!nccRows[0]) {
          return next(appError(400, 'VALIDATION_ERROR', 'Nhà cung cấp không tồn tại.'));
        }
      }

      const setClauses: string[] = [];
      const params: unknown[] = [];

      const fields: Array<keyof typeof data> = [
        'ten_hang',
        'nhom_hang',
        'don_vi_tinh',
        'gia_nhap',
        'don_gia_ban',
        'nha_cung_cap_id',
        'nguong_ton_toi_thieu',
        'mo_ta',
        'trang_thai',
      ];
      for (const field of fields) {
        if (data[field] !== undefined) {
          setClauses.push(`${field} = ?`);
          params.push(data[field]);
        }
      }

      if (setClauses.length > 0) {
        await withTransaction(async (conn) => {
          await conn.query<ResultSetHeader>(
            `UPDATE hang_hoa SET ${setClauses.join(', ')} WHERE id = ?`,
            [...params, id],
          );

          await logAudit(
            {
              nguoi_dung_id: req.user!.id,
              hanh_dong: 'UPDATE_PRODUCT',
              doi_tuong: 'HANG_HOA',
              doi_tuong_id: id,
              ma_chung_tu: existing.ma_hang,
              chi_tiet: data,
              ip_address: getClientIp(req),
            },
            conn,
          );
        });
      }

      const updated = await fetchProductById(id);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/catalog/suppliers (UC08)
router.get('/suppliers', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const trangThai = typeof req.query.trang_thai === 'string' ? req.query.trang_thai.trim() : '';

    const where: string[] = [];
    const params: unknown[] = [];

    if (search) {
      where.push('(ma_ncc LIKE ? OR ten_ncc LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like);
    }
    if (trangThai) {
      where.push('trang_thai = ?');
      params.push(trangThai);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query<SupplierRow[]>(
      `SELECT id, ma_ncc, ten_ncc, dia_chi, so_dien_thoai, email, nguoi_lien_he, trang_thai,
              DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
              DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
       FROM nha_cung_cap
       ${whereClause}
       ORDER BY id ASC`,
      params,
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/catalog/suppliers (UC08)
router.post(
  '/suppliers',
  authorize('THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createSupplierSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Dữ liệu nhà cung cấp không hợp lệ.', parsed.error.flatten()),
        );
      }

      const data = parsed.data;
      let supplierId: number;
      try {
        supplierId = await withTransaction(async (conn) => {
          const [resInsert] = await conn.query<ResultSetHeader>(
            `INSERT INTO nha_cung_cap (ma_ncc, ten_ncc, dia_chi, so_dien_thoai, email, nguoi_lien_he)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              data.ma_ncc,
              data.ten_ncc,
              data.dia_chi ?? null,
              data.so_dien_thoai ?? null,
              data.email || null,
              data.nguoi_lien_he ?? null,
            ],
          );

          await logAudit(
            {
              nguoi_dung_id: req.user!.id,
              hanh_dong: 'CREATE_SUPPLIER',
              doi_tuong: 'NHA_CUNG_CAP',
              doi_tuong_id: resInsert.insertId,
              ma_chung_tu: data.ma_ncc,
              chi_tiet: { ten_ncc: data.ten_ncc },
              ip_address: getClientIp(req),
            },
            conn,
          );

          return resInsert.insertId;
        });
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          return next(appError(409, 'DUPLICATE_ENTRY', 'Mã nhà cung cấp đã tồn tại.'));
        }
        throw err;
      }

      const created = await fetchSupplierById(supplierId);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  },
);

// PUT /api/catalog/suppliers/:id (UC08)
router.put(
  '/suppliers/:id',
  authorize('THU_KHO', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'ID nhà cung cấp không hợp lệ.'));
      }

      const parsed = updateSupplierSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Dữ liệu cập nhật nhà cung cấp không hợp lệ.', parsed.error.flatten()),
        );
      }

      const existing = await fetchSupplierById(id);
      if (!existing) {
        return next(appError(404, 'NOT_FOUND', 'Không tìm thấy nhà cung cấp.'));
      }

      const data = parsed.data;
      const setClauses: string[] = [];
      const params: unknown[] = [];

      if (data.ten_ncc !== undefined) {
        setClauses.push('ten_ncc = ?');
        params.push(data.ten_ncc);
      }
      if (data.dia_chi !== undefined) {
        setClauses.push('dia_chi = ?');
        params.push(data.dia_chi);
      }
      if (data.so_dien_thoai !== undefined) {
        setClauses.push('so_dien_thoai = ?');
        params.push(data.so_dien_thoai);
      }
      if (data.email !== undefined) {
        setClauses.push('email = ?');
        params.push(data.email || null);
      }
      if (data.nguoi_lien_he !== undefined) {
        setClauses.push('nguoi_lien_he = ?');
        params.push(data.nguoi_lien_he);
      }
      if (data.trang_thai !== undefined) {
        setClauses.push('trang_thai = ?');
        params.push(data.trang_thai);
      }

      if (setClauses.length > 0) {
        await withTransaction(async (conn) => {
          await conn.query<ResultSetHeader>(
            `UPDATE nha_cung_cap SET ${setClauses.join(', ')} WHERE id = ?`,
            [...params, id],
          );

          await logAudit(
            {
              nguoi_dung_id: req.user!.id,
              hanh_dong: 'UPDATE_SUPPLIER',
              doi_tuong: 'NHA_CUNG_CAP',
              doi_tuong_id: id,
              ma_chung_tu: existing.ma_ncc,
              chi_tiet: data,
              ip_address: getClientIp(req),
            },
            conn,
          );
        });
      }

      const updated = await fetchSupplierById(id);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/catalog/dealers (UC09/UC24)
router.get(
  '/dealers',
  authorize('KE_TOAN', 'TRUONG_PHONG_KD', 'THU_KHO', 'NHAN_VIEN_KHO', 'QUAN_TRI', 'DAI_LY'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const khuVuc = typeof req.query.khu_vuc === 'string' ? req.query.khu_vuc.trim() : '';
      const trangThai = typeof req.query.trang_thai === 'string' ? req.query.trang_thai.trim() : '';

      const where: string[] = [];
      const params: unknown[] = [];

      if (req.user!.vai_tro === 'DAI_LY') {
        if (!req.user!.dai_ly_id) {
          res.json({ success: true, data: [] });
          return;
        }
        where.push('id = ?');
        params.push(req.user!.dai_ly_id);
      }

      if (search) {
        where.push('(ma_dai_ly LIKE ? OR ten_dai_ly LIKE ? OR COALESCE(nguoi_lien_he, \'\') LIKE ?)');
        const like = `%${search}%`;
        params.push(like, like, like);
      }
      if (khuVuc) {
        where.push('khu_vuc = ?');
        params.push(khuVuc);
      }
      if (trangThai) {
        where.push('trang_thai = ?');
        params.push(trangThai);
      }

      const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const [rows] = await pool.query<DealerRow[]>(
        `SELECT id, ma_dai_ly, ten_dai_ly, dia_chi, khu_vuc, so_dien_thoai, email, nguoi_lien_he,
                han_muc, cong_no_hien_tai, cong_no_tam_tinh,
                (han_muc - cong_no_hien_tai - cong_no_tam_tinh) AS han_muc_con_lai,
                trang_thai
         FROM dai_ly
         ${whereClause}
         ORDER BY id ASC`,
        params,
      );

      res.json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/catalog/dealers (UC09)
router.post(
  '/dealers',
  authorize('KE_TOAN', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createDealerSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Dữ liệu đại lý không hợp lệ.', parsed.error.flatten()),
        );
      }

      const data = parsed.data;
      let dealerId: number;
      try {
        dealerId = await withTransaction(async (conn) => {
          const [resInsert] = await conn.query<ResultSetHeader>(
            `INSERT INTO dai_ly
               (ma_dai_ly, ten_dai_ly, dia_chi, khu_vuc, so_dien_thoai, email, nguoi_lien_he, han_muc)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              data.ma_dai_ly,
              data.ten_dai_ly,
              data.dia_chi,
              data.khu_vuc ?? null,
              data.so_dien_thoai ?? null,
              data.email || null,
              data.nguoi_lien_he ?? null,
              data.han_muc,
            ],
          );

          await logAudit(
            {
              nguoi_dung_id: req.user!.id,
              hanh_dong: 'CREATE_DEALER',
              doi_tuong: 'DAI_LY',
              doi_tuong_id: resInsert.insertId,
              ma_chung_tu: data.ma_dai_ly,
              chi_tiet: { ten_dai_ly: data.ten_dai_ly, han_muc: data.han_muc },
              ip_address: getClientIp(req),
            },
            conn,
          );

          return resInsert.insertId;
        });
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          return next(appError(409, 'DUPLICATE_ENTRY', 'Mã đại lý đã tồn tại.'));
        }
        throw err;
      }

      const created = await fetchDealerById(dealerId);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  },
);

// PUT /api/catalog/dealers/:id (UC09)
router.put(
  '/dealers/:id',
  authorize('KE_TOAN', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'ID đại lý không hợp lệ.'));
      }

      const parsed = updateDealerSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Dữ liệu cập nhật đại lý không hợp lệ.', parsed.error.flatten()),
        );
      }

      const existing = await fetchDealerById(id);
      if (!existing) {
        return next(appError(404, 'NOT_FOUND', 'Không tìm thấy đại lý.'));
      }

      const data = parsed.data;
      const setClauses: string[] = [];
      const params: unknown[] = [];

      if (data.ten_dai_ly !== undefined) {
        setClauses.push('ten_dai_ly = ?');
        params.push(data.ten_dai_ly);
      }
      if (data.dia_chi !== undefined) {
        setClauses.push('dia_chi = ?');
        params.push(data.dia_chi);
      }
      if (data.khu_vuc !== undefined) {
        setClauses.push('khu_vuc = ?');
        params.push(data.khu_vuc);
      }
      if (data.so_dien_thoai !== undefined) {
        setClauses.push('so_dien_thoai = ?');
        params.push(data.so_dien_thoai);
      }
      if (data.email !== undefined) {
        setClauses.push('email = ?');
        params.push(data.email || null);
      }
      if (data.nguoi_lien_he !== undefined) {
        setClauses.push('nguoi_lien_he = ?');
        params.push(data.nguoi_lien_he);
      }
      if (data.trang_thai !== undefined) {
        setClauses.push('trang_thai = ?');
        params.push(data.trang_thai);
      }

      if (setClauses.length > 0) {
        await withTransaction(async (conn) => {
          await conn.query<ResultSetHeader>(
            `UPDATE dai_ly SET ${setClauses.join(', ')} WHERE id = ?`,
            [...params, id],
          );

          await logAudit(
            {
              nguoi_dung_id: req.user!.id,
              hanh_dong: 'UPDATE_DEALER',
              doi_tuong: 'DAI_LY',
              doi_tuong_id: id,
              ma_chung_tu: existing.ma_dai_ly,
              chi_tiet: data,
              ip_address: getClientIp(req),
            },
            conn,
          );
        });
      }

      const updated = await fetchDealerById(id);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /api/catalog/dealers/:id/credit-limit (UC24)
router.patch(
  '/dealers/:id/credit-limit',
  authorize('TRUONG_PHONG_KD', 'QUAN_TRI'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return next(appError(400, 'VALIDATION_ERROR', 'ID đại lý không hợp lệ.'));
      }

      const parsed = creditLimitSchema.safeParse(req.body);
      if (!parsed.success) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Hạn mức tín dụng không hợp lệ.', parsed.error.flatten()),
        );
      }

      const { han_muc, ghi_chu } = parsed.data;

      await withTransaction(async (conn) => {
        const [rows] = await conn.query<
          Array<RowDataPacket & { id: number; ma_dai_ly: string; han_muc: number }>
        >(`SELECT id, ma_dai_ly, han_muc FROM dai_ly WHERE id = ? FOR UPDATE`, [id]);

        const dealer = rows[0];
        if (!dealer) {
          throw appError(404, 'NOT_FOUND', 'Không tìm thấy đại lý.');
        }

        await conn.query<ResultSetHeader>(`UPDATE dai_ly SET han_muc = ? WHERE id = ?`, [han_muc, id]);

        await logAudit(
          {
            nguoi_dung_id: req.user!.id,
            hanh_dong: 'UPDATE_CREDIT_LIMIT',
            doi_tuong: 'DAI_LY',
            doi_tuong_id: id,
            ma_chung_tu: dealer.ma_dai_ly,
            chi_tiet: {
              old_han_muc: dealer.han_muc,
              new_han_muc: han_muc,
              ghi_chu: ghi_chu ?? null,
            },
            ip_address: getClientIp(req),
          },
          conn,
        );
      });

      const updated = await fetchDealerById(id);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
