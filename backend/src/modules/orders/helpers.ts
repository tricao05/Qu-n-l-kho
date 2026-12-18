import { NextFunction, Request, RequestHandler, Response } from 'express';
import { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';

export class HttpError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

export function parseBody<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', {
      issues: parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
  }
  return parsed.data;
}

export function parsePositiveIntId(raw: string, label = 'ID'): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${label} không hợp lệ.`);
  }
  return n;
}

export function isDuplicateEntryError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; errno?: number };
  return e.code === 'ER_DUP_ENTRY' || e.errno === 1062;
}

export function getClientIp(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || null;
}

export async function assignDocCode(
  conn: PoolConnection,
  table: 'don_hang' | 'phieu_xuat' | 'phieu_tra_hang' | 'thanh_toan' | 'cong_no',
  column: 'ma_don' | 'ma_phieu' | 'ma_thanh_toan' | 'ma_giao_dich',
  prefix: string,
  id: number,
): Promise<string> {
  const year = new Date().getFullYear();
  const code = `${prefix}-${year}-${String(id).padStart(4, '0')}`;
  await conn.query(`UPDATE ${table} SET ${column} = ? WHERE id = ?`, [code, id]);
  return code;
}

export function tempCode(prefix: string): string {
  return `${prefix}-TMP-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
