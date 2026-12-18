import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db.js';

export type RoleCode =
  | 'QUAN_TRI'
  | 'THU_KHO'
  | 'NHAN_VIEN_KHO'
  | 'KE_TOAN'
  | 'TRUONG_PHONG_KD'
  | 'DAI_LY';

export interface AuthUser {
  id: number;
  email: string;
  ho_ten: string;
  vai_tro_id: number;
  vai_tro: RoleCode;
  ten_vai_tro: string;
  dai_ly_id: number | null;
  ma_dai_ly: string | null;
  ten_dai_ly: string | null;
  token_version: number;
}

export interface JwtPayload {
  sub: number;
  email: string;
  vai_tro: RoleCode;
  dai_ly_id: number | null;
  token_version: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const JWT_SECRET = process.env.JWT_SECRET || 'kinetic-erp-super-secret-jwt-key-2026';

export function signAuthToken(payload: JwtPayload): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];
  return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

interface UserRow extends RowDataPacket {
  id: number;
  email: string;
  ho_ten: string;
  vai_tro_id: number;
  ma_vai_tro: RoleCode;
  ten_vai_tro: string;
  dai_ly_id: number | null;
  ma_dai_ly: string | null;
  ten_dai_ly: string | null;
  trang_thai: 'HOAT_DONG' | 'KHOA';
  token_version: number;
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Thiếu hoặc sai định dạng Authorization Bearer token.',
        },
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Token xác thực không hợp lệ.',
        },
      });
      return;
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, JWT_SECRET) as unknown as JwtPayload;
    } catch {
      res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_TOKEN',
          message: 'Token đã hết hạn hoặc không hợp lệ.',
        },
      });
      return;
    }

    const [rows] = await pool.query<UserRow[]>(
      `SELECT u.id, u.email, u.ho_ten, u.vai_tro_id, r.ma_vai_tro, r.ten_vai_tro,
              u.dai_ly_id, d.ma_dai_ly, d.ten_dai_ly, u.trang_thai, u.token_version
       FROM nguoi_dung u
       INNER JOIN vai_tro r ON r.id = u.vai_tro_id
       LEFT JOIN dai_ly d ON d.id = u.dai_ly_id
       WHERE u.id = ?
       LIMIT 1`,
      [decoded.sub],
    );

    const userRow = rows[0];
    if (!userRow) {
      res.status(401).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: 'Tài khoản không còn tồn tại.',
        },
      });
      return;
    }

    if (userRow.trang_thai !== 'HOAT_DONG') {
      res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_LOCKED',
          message: 'Tài khoản đã bị khóa.',
        },
      });
      return;
    }

    if (userRow.token_version !== decoded.token_version) {
      res.status(401).json({
        success: false,
        error: {
          code: 'TOKEN_REVOKED',
          message: 'Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.',
        },
      });
      return;
    }

    req.user = {
      id: userRow.id,
      email: userRow.email,
      ho_ten: userRow.ho_ten,
      vai_tro_id: userRow.vai_tro_id,
      vai_tro: userRow.ma_vai_tro,
      ten_vai_tro: userRow.ten_vai_tro,
      dai_ly_id: userRow.dai_ly_id,
      ma_dai_ly: userRow.ma_dai_ly,
      ten_dai_ly: userRow.ten_dai_ly,
      token_version: userRow.token_version,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(...roleCodes: RoleCode[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Chưa xác thực người dùng.',
        },
      });
      return;
    }

    if (roleCodes.length > 0 && !roleCodes.includes(req.user.vai_tro)) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Vai trò ${req.user.vai_tro} không có quyền thực hiện thao tác này.`,
        },
      });
      return;
    }

    next();
  };
}
