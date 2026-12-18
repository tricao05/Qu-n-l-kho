import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { NextFunction, Request, Response, Router } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { AppError } from '../../app.js';
import { pool, withTransaction } from '../../config/db.js';
import { authenticate, RoleCode, signAuthToken } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();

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

interface LoginUserRow extends RowDataPacket {
  id: number;
  ho_ten: string;
  email: string;
  mat_khau_hash: string;
  vai_tro_id: number;
  ma_vai_tro: RoleCode;
  ten_vai_tro: string;
  dai_ly_id: number | null;
  ma_dai_ly: string | null;
  ten_dai_ly: string | null;
  trang_thai: 'HOAT_DONG' | 'KHOA';
  token_version: number;
}

interface ResetUserRow extends RowDataPacket {
  id: number;
  email: string;
  trang_thai: 'HOAT_DONG' | 'KHOA';
  otp_code: string | null;
  otp_valid: number;
}

const loginSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ.'),
  mat_khau: z.string().min(1, 'Vui lòng nhập mật khẩu.'),
});

const changePasswordSchema = z.object({
  mat_khau_cu: z.string().min(1, 'Vui lòng nhập mật khẩu cũ.'),
  mat_khau_moi: z.string().min(6, 'Mật khẩu mới phải có ít nhất 6 ký tự.'),
});

const forgotRequestSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ.'),
});

const forgotResetSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ.'),
  otp_code: z.string().trim().regex(/^\d{6}$/, 'Mã OTP phải gồm 6 chữ số.'),
  mat_khau_moi: z.string().min(6, 'Mật khẩu mới phải có ít nhất 6 ký tự.'),
});

// POST /api/auth/login (UC01)
router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        appError(400, 'VALIDATION_ERROR', 'Dữ liệu đăng nhập không hợp lệ.', parsed.error.flatten()),
      );
    }

    const { email, mat_khau } = parsed.data;
    const [rows] = await pool.query<LoginUserRow[]>(
      `SELECT u.id, u.ho_ten, u.email, u.mat_khau_hash, u.vai_tro_id,
              r.ma_vai_tro, r.ten_vai_tro, u.dai_ly_id, d.ma_dai_ly, d.ten_dai_ly,
              u.trang_thai, u.token_version
       FROM nguoi_dung u
       INNER JOIN vai_tro r ON r.id = u.vai_tro_id
       LEFT JOIN dai_ly d ON d.id = u.dai_ly_id
       WHERE u.email = ?
       LIMIT 1`,
      [email],
    );

    const user = rows[0];
    if (!user) {
      return next(appError(401, 'UNAUTHORIZED', 'Email hoặc mật khẩu không chính xác.'));
    }

    const passwordMatches = await bcrypt.compare(mat_khau, user.mat_khau_hash);
    if (!passwordMatches) {
      return next(appError(401, 'UNAUTHORIZED', 'Email hoặc mật khẩu không chính xác.'));
    }

    if (user.trang_thai !== 'HOAT_DONG') {
      return next(appError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.'));
    }

    await pool.query<ResultSetHeader>(
      `UPDATE nguoi_dung SET last_login_at = NOW() WHERE id = ?`,
      [user.id],
    );

    const token = signAuthToken({
      sub: user.id,
      email: user.email,
      vai_tro: user.ma_vai_tro,
      dai_ly_id: user.dai_ly_id,
      token_version: user.token_version,
    });

    await logAudit({
      nguoi_dung_id: user.id,
      hanh_dong: 'LOGIN',
      doi_tuong: 'NGUOI_DUNG',
      doi_tuong_id: user.id,
      ma_chung_tu: user.email,
      chi_tiet: { vai_tro: user.ma_vai_tro },
      ip_address: getClientIp(req),
    });

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          ho_ten: user.ho_ten,
          email: user.email,
          vai_tro_id: user.vai_tro_id,
          vai_tro: user.ma_vai_tro,
          ten_vai_tro: user.ten_vai_tro,
          dai_ly_id: user.dai_ly_id,
          ma_dai_ly: user.ma_dai_ly,
          ten_dai_ly: user.ten_dai_ly,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', authenticate, (req: Request, res: Response) => {
  res.json({
    success: true,
    data: req.user,
  });
});

// POST /api/auth/change-password (UC02)
router.post('/change-password', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        appError(400, 'VALIDATION_ERROR', 'Dữ liệu đổi mật khẩu không hợp lệ.', parsed.error.flatten()),
      );
    }

    const { mat_khau_cu, mat_khau_moi } = parsed.data;
    const userId = req.user!.id;

    const newToken = await withTransaction(async (conn) => {
      const [rows] = await conn.query<Array<RowDataPacket & { mat_khau_hash: string; token_version: number }>>(
        `SELECT mat_khau_hash, token_version FROM nguoi_dung WHERE id = ? FOR UPDATE`,
        [userId],
      );
      const current = rows[0];
      if (!current) {
        throw appError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản.');
      }

      const validOld = await bcrypt.compare(mat_khau_cu, current.mat_khau_hash);
      if (!validOld) {
        throw appError(400, 'VALIDATION_ERROR', 'Mật khẩu cũ không chính xác.');
      }

      const newHash = await bcrypt.hash(mat_khau_moi, 10);
      const nextVersion = current.token_version + 1;

      await conn.query<ResultSetHeader>(
        `UPDATE nguoi_dung SET mat_khau_hash = ?, token_version = ? WHERE id = ?`,
        [newHash, nextVersion, userId],
      );

      await logAudit(
        {
          nguoi_dung_id: userId,
          hanh_dong: 'CHANGE_PASSWORD',
          doi_tuong: 'NGUOI_DUNG',
          doi_tuong_id: userId,
          ma_chung_tu: req.user!.email,
          chi_tiet: { token_version: nextVersion },
          ip_address: getClientIp(req),
        },
        conn,
      );

      return signAuthToken({
        sub: userId,
        email: req.user!.email,
        vai_tro: req.user!.vai_tro,
        dai_ly_id: req.user!.dai_ly_id,
        token_version: nextVersion,
      });
    });

    res.json({
      success: true,
      data: {
        message: 'Đổi mật khẩu thành công.',
        token: newToken,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot-password/request (UC03)
router.post('/forgot-password/request', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = forgotRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        appError(400, 'VALIDATION_ERROR', 'Email không hợp lệ.', parsed.error.flatten()),
      );
    }

    const { email } = parsed.data;
    const [rows] = await pool.query<Array<RowDataPacket & { id: number; email: string; trang_thai: string }>>(
      `SELECT id, email, trang_thai FROM nguoi_dung WHERE email = ? LIMIT 1`,
      [email],
    );

    const user = rows[0];
    if (!user) {
      return next(appError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản với email này.'));
    }

    if (user.trang_thai !== 'HOAT_DONG') {
      return next(appError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.'));
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await pool.query<ResultSetHeader>(
      `UPDATE nguoi_dung
       SET otp_code = ?, otp_expires_at = DATE_ADD(NOW(), INTERVAL 15 MINUTE)
       WHERE id = ?`,
      [otp, user.id],
    );

    await logAudit({
      nguoi_dung_id: user.id,
      hanh_dong: 'REQUEST_PASSWORD_RESET',
      doi_tuong: 'NGUOI_DUNG',
      doi_tuong_id: user.id,
      ma_chung_tu: user.email,
      ip_address: getClientIp(req),
    });

    const isProd = process.env.NODE_ENV === 'production';

    res.json({
      success: true,
      data: {
        message: 'Mã OTP 6 chữ số đã được tạo (hiệu lực 15 phút).',
        email: user.email,
        ...(isProd ? {} : { demo_otp: otp, demoOtp: otp }),
        expires_at: expiresAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/forgot-password/reset (UC03)
router.post('/forgot-password/reset', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = forgotResetSchema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        appError(400, 'VALIDATION_ERROR', 'Dữ liệu đặt lại mật khẩu không hợp lệ.', parsed.error.flatten()),
      );
    }

    const { email, otp_code, mat_khau_moi } = parsed.data;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<ResetUserRow[]>(
        `SELECT id, email, trang_thai, otp_code,
                CASE WHEN otp_expires_at IS NOT NULL AND otp_expires_at > NOW() THEN 1 ELSE 0 END AS otp_valid
         FROM nguoi_dung
         WHERE email = ?
         FOR UPDATE`,
        [email],
      );

      const user = rows[0];
      if (!user) {
        throw appError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản với email này.');
      }

      if (user.trang_thai !== 'HOAT_DONG') {
        throw appError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.');
      }

      if (!user.otp_code || user.otp_code !== otp_code || user.otp_valid !== 1) {
        throw appError(400, 'VALIDATION_ERROR', 'Mã OTP không hợp lệ hoặc đã hết hạn.');
      }

      const newHash = await bcrypt.hash(mat_khau_moi, 10);
      await conn.query<ResultSetHeader>(
        `UPDATE nguoi_dung
         SET mat_khau_hash = ?, otp_code = NULL, otp_expires_at = NULL, token_version = token_version + 1
         WHERE id = ?`,
        [newHash, user.id],
      );

      await logAudit(
        {
          nguoi_dung_id: user.id,
          hanh_dong: 'RESET_PASSWORD',
          doi_tuong: 'NGUOI_DUNG',
          doi_tuong_id: user.id,
          ma_chung_tu: user.email,
          ip_address: getClientIp(req),
        },
        conn,
      );
    });

    res.json({
      success: true,
      data: {
        message: 'Đặt lại mật khẩu thành công.',
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
