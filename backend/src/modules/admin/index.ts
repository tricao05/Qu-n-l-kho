import bcrypt from 'bcryptjs';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { NextFunction, Request, Response, Router } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { AppError } from '../../app.js';
import { dbConfig, pool, withTransaction } from '../../config/db.js';
import { authenticate, authorize, RoleCode } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '../../..');
const BACKUP_DIR = path.resolve(BACKEND_ROOT, process.env.BACKUP_DIR || 'backups');
const MYSQL_BIN = process.env.MYSQL_BIN || '/usr/local/mysql/bin/mysql';
const MYSQLDUMP_BIN = process.env.MYSQLDUMP_BIN || '/usr/local/mysql/bin/mysqldump';
const BACKUP_FILENAME_RE = /^[a-zA-Z0-9_.-]+\.sql$/;

const router = Router();
router.use(authenticate, authorize('QUAN_TRI'));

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

function buildMysqlEnv(): NodeJS.ProcessEnv {
  const rawPassword = process.env.DB_PASSWORD ?? dbConfig.password ?? '';
  return {
    ...process.env,
    MYSQL_PWD: rawPassword,
  };
}

interface RoleRow extends RowDataPacket {
  id: number;
  ma_vai_tro: RoleCode;
  ten_vai_tro: string;
  mo_ta: string | null;
  created_at: string;
}

interface AdminUserRow extends RowDataPacket {
  id: number;
  ho_ten: string;
  email: string;
  so_dien_thoai: string | null;
  vai_tro_id: number;
  ma_vai_tro: RoleCode;
  ten_vai_tro: string;
  dai_ly_id: number | null;
  ma_dai_ly: string | null;
  ten_dai_ly: string | null;
  trang_thai: 'HOAT_DONG' | 'KHOA';
  last_login_at: string | null;
  created_at: string;
}

interface AuditLogRow extends RowDataPacket {
  id: number;
  nguoi_dung_id: number | null;
  ho_ten: string | null;
  email: string | null;
  hanh_dong: string;
  doi_tuong: string;
  doi_tuong_id: string | null;
  ma_chung_tu: string | null;
  chi_tiet: unknown;
  ip_address: string | null;
  thoi_gian: string;
}

const createUserSchema = z.object({
  ho_ten: z.string().trim().min(1, 'Họ tên không được để trống.').max(150),
  email: z.string().trim().email('Email không hợp lệ.').max(150),
  mat_khau: z.string().min(6, 'Mật khẩu phải có ít nhất 6 ký tự.'),
  so_dien_thoai: z.string().trim().max(30).nullable().optional(),
  vai_tro_id: z.coerce.number().int().positive('Vai trò không hợp lệ.'),
  dai_ly_id: z.coerce.number().int().positive().nullable().optional(),
});

const updateUserSchema = z.object({
  ho_ten: z.string().trim().min(1, 'Họ tên không được để trống.').max(150).optional(),
  so_dien_thoai: z.string().trim().max(30).nullable().optional(),
  vai_tro_id: z.coerce.number().int().positive().optional(),
  dai_ly_id: z.coerce.number().int().positive().nullable().optional(),
  trang_thai: z.enum(['HOAT_DONG', 'KHOA']).optional(),
  mat_khau: z.string().min(6, 'Mật khẩu mới phải có ít nhất 6 ký tự.').optional(),
});

async function fetchUserById(userId: number): Promise<AdminUserRow | null> {
  const [rows] = await pool.query<AdminUserRow[]>(
    `SELECT u.id, u.ho_ten, u.email, u.so_dien_thoai, u.vai_tro_id,
            r.ma_vai_tro, r.ten_vai_tro,
            u.dai_ly_id, d.ma_dai_ly, d.ten_dai_ly,
            u.trang_thai,
            DATE_FORMAT(u.last_login_at, '%Y-%m-%d %H:%i:%s') AS last_login_at,
            DATE_FORMAT(u.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
     FROM nguoi_dung u
     INNER JOIN vai_tro r ON r.id = u.vai_tro_id
     LEFT JOIN dai_ly d ON d.id = u.dai_ly_id
     WHERE u.id = ?
     LIMIT 1`,
    [userId],
  );
  return rows[0] ?? null;
}

// GET /api/admin/roles (UC04)
router.get('/roles', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [rows] = await pool.query<RoleRow[]>(
      `SELECT id, ma_vai_tro, ten_vai_tro, mo_ta,
              DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at
       FROM vai_tro
       ORDER BY id ASC`,
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/users (UC04)
router.get('/users', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const vaiTro = typeof req.query.vai_tro === 'string' ? req.query.vai_tro.trim() : '';
    const trangThai = typeof req.query.trang_thai === 'string' ? req.query.trang_thai.trim() : '';

    const where: string[] = [];
    const params: unknown[] = [];

    if (search) {
      where.push('(u.ho_ten LIKE ? OR u.email LIKE ? OR COALESCE(u.so_dien_thoai, \'\') LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    if (vaiTro) {
      if (/^\d+$/.test(vaiTro)) {
        where.push('u.vai_tro_id = ?');
        params.push(Number(vaiTro));
      } else {
        where.push('r.ma_vai_tro = ?');
        params.push(vaiTro);
      }
    }

    if (trangThai) {
      where.push('u.trang_thai = ?');
      params.push(trangThai);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query<AdminUserRow[]>(
      `SELECT u.id, u.ho_ten, u.email, u.so_dien_thoai, u.vai_tro_id,
              r.ma_vai_tro, r.ten_vai_tro,
              u.dai_ly_id, d.ma_dai_ly, d.ten_dai_ly,
              u.trang_thai,
              DATE_FORMAT(u.last_login_at, '%Y-%m-%d %H:%i:%s') AS last_login_at,
              DATE_FORMAT(u.created_at, '%Y-%m-%d %H:%i:%s') AS created_at
       FROM nguoi_dung u
       INNER JOIN vai_tro r ON r.id = u.vai_tro_id
       LEFT JOIN dai_ly d ON d.id = u.dai_ly_id
       ${whereClause}
       ORDER BY u.id ASC`,
      params,
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/users (UC04)
router.post('/users', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        appError(400, 'VALIDATION_ERROR', 'Dữ liệu tạo người dùng không hợp lệ.', parsed.error.flatten()),
      );
    }

    const { ho_ten, email, mat_khau, so_dien_thoai, vai_tro_id, dai_ly_id } = parsed.data;

    const [roleRows] = await pool.query<RoleRow[]>(
      `SELECT id, ma_vai_tro, ten_vai_tro FROM vai_tro WHERE id = ? LIMIT 1`,
      [vai_tro_id],
    );
    const role = roleRows[0];
    if (!role) {
      return next(appError(400, 'VALIDATION_ERROR', 'Vai trò không tồn tại.'));
    }

    let resolvedDaiLyId: number | null = null;
    if (role.ma_vai_tro === 'DAI_LY') {
      if (!dai_ly_id) {
        return next(
          appError(400, 'VALIDATION_ERROR', 'Tài khoản vai trò Đại lý bắt buộc phải chọn đại lý.'),
        );
      }
      const [dealerRows] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM dai_ly WHERE id = ? LIMIT 1`,
        [dai_ly_id],
      );
      if (!dealerRows[0]) {
        return next(appError(400, 'VALIDATION_ERROR', 'Đại lý được chọn không tồn tại.'));
      }
      resolvedDaiLyId = dai_ly_id;
    }

    const passwordHash = await bcrypt.hash(mat_khau, 10);

    let newUserId: number;
    try {
      newUserId = await withTransaction(async (conn) => {
        const [result] = await conn.query<ResultSetHeader>(
          `INSERT INTO nguoi_dung (ho_ten, email, mat_khau_hash, so_dien_thoai, vai_tro_id, dai_ly_id)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [ho_ten, email, passwordHash, so_dien_thoai ?? null, vai_tro_id, resolvedDaiLyId],
        );

        await logAudit(
          {
            nguoi_dung_id: req.user!.id,
            hanh_dong: 'CREATE_USER',
            doi_tuong: 'NGUOI_DUNG',
            doi_tuong_id: result.insertId,
            ma_chung_tu: email,
            chi_tiet: { vai_tro: role.ma_vai_tro, dai_ly_id: resolvedDaiLyId },
            ip_address: getClientIp(req),
          },
          conn,
        );

        return result.insertId;
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return next(appError(409, 'DUPLICATE_ENTRY', 'Email đã tồn tại trong hệ thống.'));
      }
      throw err;
    }

    const created = await fetchUserById(newUserId);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/users/:id (UC04)
router.patch('/users/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(appError(400, 'VALIDATION_ERROR', 'ID người dùng không hợp lệ.'));
    }

    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        appError(400, 'VALIDATION_ERROR', 'Dữ liệu cập nhật người dùng không hợp lệ.', parsed.error.flatten()),
      );
    }

    const data = parsed.data;

    await withTransaction(async (conn) => {
      const [existingRows] = await conn.query<
        Array<
          RowDataPacket & {
            id: number;
            email: string;
            vai_tro_id: number;
            dai_ly_id: number | null;
            trang_thai: 'HOAT_DONG' | 'KHOA';
          }
        >
      >(`SELECT id, email, vai_tro_id, dai_ly_id, trang_thai FROM nguoi_dung WHERE id = ? FOR UPDATE`, [
        userId,
      ]);
      const existing = existingRows[0];
      if (!existing) {
        throw appError(404, 'NOT_FOUND', 'Không tìm thấy người dùng.');
      }

      const targetRoleId = data.vai_tro_id ?? existing.vai_tro_id;
      const [roleRows] = await conn.query<RoleRow[]>(
        `SELECT id, ma_vai_tro FROM vai_tro WHERE id = ? LIMIT 1`,
        [targetRoleId],
      );
      const targetRole = roleRows[0];
      if (!targetRole) {
        throw appError(400, 'VALIDATION_ERROR', 'Vai trò không tồn tại.');
      }

      let resolvedDaiLyId: number | null = null;
      if (targetRole.ma_vai_tro === 'DAI_LY') {
        const candidateDealerId =
          data.dai_ly_id !== undefined ? data.dai_ly_id : existing.dai_ly_id;
        if (!candidateDealerId) {
          throw appError(400, 'VALIDATION_ERROR', 'Tài khoản vai trò Đại lý bắt buộc phải có đại lý.');
        }
        const [dealerRows] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM dai_ly WHERE id = ? LIMIT 1`,
          [candidateDealerId],
        );
        if (!dealerRows[0]) {
          throw appError(400, 'VALIDATION_ERROR', 'Đại lý được chọn không tồn tại.');
        }
        resolvedDaiLyId = candidateDealerId;
      }

      const setClauses: string[] = ['dai_ly_id = ?'];
      const params: unknown[] = [resolvedDaiLyId];

      if (data.ho_ten !== undefined) {
        setClauses.push('ho_ten = ?');
        params.push(data.ho_ten);
      }
      if (data.so_dien_thoai !== undefined) {
        setClauses.push('so_dien_thoai = ?');
        params.push(data.so_dien_thoai);
      }
      if (data.vai_tro_id !== undefined) {
        setClauses.push('vai_tro_id = ?');
        params.push(data.vai_tro_id);
      }
      if (data.trang_thai !== undefined) {
        setClauses.push('trang_thai = ?');
        params.push(data.trang_thai);
      }
      if (data.mat_khau !== undefined) {
        const newHash = await bcrypt.hash(data.mat_khau, 10);
        setClauses.push('mat_khau_hash = ?');
        params.push(newHash);
      }

      const roleChanged = data.vai_tro_id !== undefined && data.vai_tro_id !== existing.vai_tro_id;
      const locked = data.trang_thai === 'KHOA' && existing.trang_thai !== 'KHOA';
      const passwordReset = data.mat_khau !== undefined;
      if (roleChanged || locked || passwordReset) {
        setClauses.push('token_version = token_version + 1');
      }

      params.push(userId);
      await conn.query<ResultSetHeader>(
        `UPDATE nguoi_dung SET ${setClauses.join(', ')} WHERE id = ?`,
        params,
      );

      await logAudit(
        {
          nguoi_dung_id: req.user!.id,
          hanh_dong: 'UPDATE_USER',
          doi_tuong: 'NGUOI_DUNG',
          doi_tuong_id: userId,
          ma_chung_tu: existing.email,
          chi_tiet: {
            vai_tro_id: targetRoleId,
            dai_ly_id: resolvedDaiLyId,
            trang_thai: data.trang_thai ?? existing.trang_thai,
            password_reset: passwordReset,
          },
          ip_address: getClientIp(req),
        },
        conn,
      );
    });

    const updated = await fetchUserById(userId);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/audit-logs (UC05)
router.get('/audit-logs', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hanhDong = typeof req.query.hanh_dong === 'string' ? req.query.hanh_dong.trim() : '';
    const doiTuong = typeof req.query.doi_tuong === 'string' ? req.query.doi_tuong.trim() : '';
    const nguoiDungId =
      typeof req.query.nguoi_dung_id === 'string' ? req.query.nguoi_dung_id.trim() : '';
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const rawLimit = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500) : 100;

    const where: string[] = [];
    const params: unknown[] = [];

    if (hanhDong) {
      where.push('nk.hanh_dong = ?');
      params.push(hanhDong);
    }
    if (doiTuong) {
      where.push('nk.doi_tuong = ?');
      params.push(doiTuong);
    }
    if (nguoiDungId) {
      if (!/^\d+$/.test(nguoiDungId)) {
        return next(appError(400, 'VALIDATION_ERROR', 'nguoi_dung_id không hợp lệ.'));
      }
      where.push('nk.nguoi_dung_id = ?');
      params.push(Number(nguoiDungId));
    }
    if (from) {
      where.push('DATE(nk.thoi_gian) >= ?');
      params.push(from);
    }
    if (to) {
      where.push('DATE(nk.thoi_gian) <= ?');
      params.push(to);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query<AuditLogRow[]>(
      `SELECT nk.id, nk.nguoi_dung_id, u.ho_ten, u.email,
              nk.hanh_dong, nk.doi_tuong, nk.doi_tuong_id, nk.ma_chung_tu,
              nk.chi_tiet, nk.ip_address,
              DATE_FORMAT(nk.thoi_gian, '%Y-%m-%d %H:%i:%s') AS thoi_gian
       FROM nhat_ky nk
       LEFT JOIN nguoi_dung u ON u.id = nk.nguoi_dung_id
       ${whereClause}
       ORDER BY nk.thoi_gian DESC, nk.id DESC
       LIMIT ?`,
      [...params, limit],
    );

    const formatted = rows.map((row) => ({
      ...row,
      chi_tiet:
        typeof row.chi_tiet === 'string'
          ? (() => {
              try {
                return JSON.parse(row.chi_tiet);
              } catch {
                return row.chi_tiet;
              }
            })()
          : row.chi_tiet,
    }));

    res.json({ success: true, data: formatted });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/backups (UC06)
router.get('/backups', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const entries = await fs.readdir(BACKUP_DIR, { withFileTypes: true });
    const backups = await Promise.all(
      entries
        .filter((e) => e.isFile() && BACKUP_FILENAME_RE.test(e.name))
        .map(async (e) => {
          const fullPath = path.join(BACKUP_DIR, e.name);
          const stat = await fs.stat(fullPath);
          return {
            filename: e.name,
            size_bytes: stat.size,
            created_at: stat.birthtime.getTime() > 0 ? stat.birthtime.toISOString() : stat.mtime.toISOString(),
          };
        }),
    );

    backups.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    res.json({ success: true, data: backups });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/backups (UC06)
router.post('/backups', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
      now.getHours(),
    )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    let filename = `kinetic_erp_${stamp}.sql`;
    let filePath = path.join(BACKUP_DIR, filename);

    try {
      await fs.access(filePath);
      filename = `kinetic_erp_${stamp}_${now.getMilliseconds()}.sql`;
      filePath = path.join(BACKUP_DIR, filename);
    } catch {
      // File does not exist yet — expected
    }

    await execFileAsync(
      MYSQLDUMP_BIN,
      [
        '-h',
        dbConfig.host,
        '-P',
        String(dbConfig.port),
        '-u',
        dbConfig.user,
        '--single-transaction',
        '--routines',
        '--triggers',
        '--set-gtid-purged=OFF',
        '--default-character-set=utf8mb4',
        `--result-file=${filePath}`,
        dbConfig.database,
      ],
      {
        env: buildMysqlEnv(),
        maxBuffer: 20 * 1024 * 1024,
      },
    );

    const stat = await fs.stat(filePath);
    const createdAt = stat.birthtime.getTime() > 0 ? stat.birthtime.toISOString() : stat.mtime.toISOString();

    await logAudit({
      nguoi_dung_id: req.user!.id,
      hanh_dong: 'CREATE_BACKUP',
      doi_tuong: 'HE_THONG',
      doi_tuong_id: filename,
      ma_chung_tu: filename,
      chi_tiet: { size_bytes: stat.size },
      ip_address: getClientIp(req),
    });

    res.status(201).json({
      success: true,
      data: {
        filename,
        size_bytes: stat.size,
        created_at: createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/backups/:filename/restore (UC06)
router.post('/backups/:filename/restore', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filename = req.params.filename;
    if (!BACKUP_FILENAME_RE.test(filename) || filename.includes('..') || filename.includes('/')) {
      return next(appError(400, 'VALIDATION_ERROR', 'Tên file sao lưu không hợp lệ.'));
    }

    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const resolvedBase = path.resolve(BACKUP_DIR);
    const resolvedTarget = path.resolve(BACKUP_DIR, filename);
    if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) {
      return next(appError(400, 'VALIDATION_ERROR', 'Đường dẫn file sao lưu không hợp lệ.'));
    }

    try {
      const stat = await fs.stat(resolvedTarget);
      if (!stat.isFile()) {
        return next(appError(404, 'NOT_FOUND', 'Không tìm thấy file sao lưu.'));
      }
    } catch {
      return next(appError(404, 'NOT_FOUND', 'Không tìm thấy file sao lưu.'));
    }

    const sqlContent = await fs.readFile(resolvedTarget, 'utf8');

    await new Promise<void>((resolve, reject) => {
      const child = execFile(
        MYSQL_BIN,
        [
          '-h',
          dbConfig.host,
          '-P',
          String(dbConfig.port),
          '-u',
          dbConfig.user,
          '--default-character-set=utf8mb4',
          dbConfig.database,
        ],
        {
          env: buildMysqlEnv(),
          maxBuffer: 20 * 1024 * 1024,
        },
        (error, _stdout, stderr) => {
          if (error) {
            reject(appError(500, 'INTERNAL_SERVER_ERROR', `Phục hồi thất bại: ${stderr || error.message}`));
            return;
          }
          resolve();
        },
      );
      child.stdin?.end(sqlContent);
    });

    await logAudit({
      nguoi_dung_id: req.user!.id,
      hanh_dong: 'RESTORE_BACKUP',
      doi_tuong: 'HE_THONG',
      doi_tuong_id: filename,
      ma_chung_tu: filename,
      ip_address: getClientIp(req),
    });

    res.json({
      success: true,
      data: {
        message: 'Phục hồi cơ sở dữ liệu thành công.',
        filename,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
