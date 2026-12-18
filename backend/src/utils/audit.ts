import { Pool, PoolConnection } from 'mysql2/promise';
import { pool } from '../config/db.js';

export interface AuditLogInput {
  nguoi_dung_id?: number | null;
  hanh_dong: string;
  doi_tuong: string;
  doi_tuong_id?: string | number | null;
  ma_chung_tu?: string | null;
  chi_tiet?: Record<string, unknown> | null;
  ip_address?: string | null;
}

export async function logAudit(
  input: AuditLogInput,
  executor: Pool | PoolConnection = pool,
): Promise<void> {
  await executor.query(
    `INSERT INTO nhat_ky
       (nguoi_dung_id, hanh_dong, doi_tuong, doi_tuong_id, ma_chung_tu, chi_tiet, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      input.nguoi_dung_id ?? null,
      input.hanh_dong,
      input.doi_tuong,
      input.doi_tuong_id !== undefined && input.doi_tuong_id !== null
        ? String(input.doi_tuong_id)
        : null,
      input.ma_chung_tu ?? null,
      input.chi_tiet ? JSON.stringify(input.chi_tiet) : null,
      input.ip_address ?? null,
    ],
  );
}
