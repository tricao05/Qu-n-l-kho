import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { RowDataPacket } from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { pool } from '../src/config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '..');
const BACKUP_DIR = path.resolve(BACKEND_ROOT, 'backups');

const createdBackupFiles: string[] = [];

function runDbSetup() {
  execSync('npm run db:setup', {
    cwd: BACKEND_ROOT,
    stdio: 'pipe',
  });
}

async function loginAs(email: string, password = 'Kinetic@2026'): Promise<{
  token: string;
  user: Record<string, unknown>;
}> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, mat_khau: password });
  expect(res.status).toBe(200);
  expect(res.body.success).toBe(true);
  expect(res.body.data.token).toBeTruthy();
  return res.body.data;
}

describe('KINETIC ERP — End-to-End Integration & Concurrency Suite', () => {
  beforeAll(() => {
    runDbSetup();
  }, 60000);

  afterAll(async () => {
    for (const file of createdBackupFiles) {
      await fs.rm(path.join(BACKUP_DIR, file), { force: true }).catch(() => undefined);
    }
    runDbSetup();
    await pool.end();
  }, 60000);

  // ===========================================================================
  // GROUP 1: Auth & RBAC (UC01–UC04)
  // ===========================================================================
  describe('Group 1: Auth, RBAC, DAI_LY Isolation, Change Password & OTP Reset (UC01–UC04)', () => {
    const tokens: Record<string, string> = {};

    it('logs in all 7 demo accounts across all 6 roles and verifies /api/auth/me', async () => {
      const accounts: Array<[string, string, string]> = [
        ['admin', 'admin@kinetic-erp.vn', 'QUAN_TRI'],
        ['thukho', 'thukho@kinetic-erp.vn', 'THU_KHO'],
        ['nvkho', 'nvkho@kinetic-erp.vn', 'NHAN_VIEN_KHO'],
        ['ketoan', 'ketoan@kinetic-erp.vn', 'KE_TOAN'],
        ['tpkd', 'tpkd@kinetic-erp.vn', 'TRUONG_PHONG_KD'],
        ['minhphat', 'daily.minhphat@kinetic-erp.vn', 'DAI_LY'],
        ['hoanggia', 'daily.hoanggia@kinetic-erp.vn', 'DAI_LY'],
      ];

      for (const [key, email, expectedRole] of accounts) {
        const { token, user } = await loginAs(email);
        expect(user.vai_tro).toBe(expectedRole);
        tokens[key] = token;

        const meRes = await request(app)
          .get('/api/auth/me')
          .set('Authorization', `Bearer ${token}`);
        expect(meRes.status).toBe(200);
        expect(meRes.body.data.email).toBe(email);
        expect(meRes.body.data.vai_tro).toBe(expectedRole);
      }

      // Unauthenticated request returns 401
      const unauth = await request(app).get('/api/orders');
      expect(unauth.status).toBe(401);
    });

    it('enforces RBAC 403 across restricted endpoints', async () => {
      // NV_KHO cannot approve inbound
      const r1 = await request(app)
        .post('/api/inbound/2/approve')
        .set('Authorization', `Bearer ${tokens.nvkho}`);
      expect(r1.status).toBe(403);

      // THU_KHO cannot approve orders or record debt payments
      const r2 = await request(app)
        .post('/api/orders/7/approve')
        .set('Authorization', `Bearer ${tokens.thukho}`)
        .send({});
      expect(r2.status).toBe(403);

      const r3 = await request(app)
        .post('/api/debt/payments')
        .set('Authorization', `Bearer ${tokens.thukho}`)
        .send({ dai_ly_id: 1, so_tien: 1000000, hinh_thuc: 'TIEN_MAT' });
      expect(r3.status).toBe(403);

      // DAI_LY cannot access admin users, inbound receipts, or sales reports
      const r4 = await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${tokens.minhphat}`);
      expect(r4.status).toBe(403);

      const r5 = await request(app)
        .get('/api/inbound')
        .set('Authorization', `Bearer ${tokens.minhphat}`);
      expect(r5.status).toBe(403);

      const r6 = await request(app)
        .get('/api/reports/sales')
        .set('Authorization', `Bearer ${tokens.minhphat}`);
      expect(r6.status).toBe(403);

      // KE_TOAN cannot ship FEFO orders or adjust credit limit
      const r7 = await request(app)
        .post('/api/orders/8/ship')
        .set('Authorization', `Bearer ${tokens.ketoan}`)
        .send({});
      expect(r7.status).toBe(403);
    });

    it('isolates DAI_LY (DL-042 cannot view DL-098 orders/debt or spoof dai_ly_id)', async () => {
      // Find a DL-098 order ID (DH-2026-0005)
      const [rows] = await pool.query<Array<RowDataPacket & { id: number }>>(
        `SELECT id FROM don_hang WHERE dai_ly_id = 2 LIMIT 1`,
      );
      const dl098OrderId = rows[0].id;

      // DL-042 viewing DL-098 order -> 403
      const orderDetailRes = await request(app)
        .get(`/api/orders/${dl098OrderId}`)
        .set('Authorization', `Bearer ${tokens.minhphat}`);
      expect(orderDetailRes.status).toBe(403);

      // DL-042 viewing DL-098 debt ledger -> 403
      const ledgerRes = await request(app)
        .get('/api/debt/ledger/2')
        .set('Authorization', `Bearer ${tokens.minhphat}`);
      expect(ledgerRes.status).toBe(403);

      // DL-042 spoofing dai_ly_id = 2 on POST /api/orders -> 403
      const spoofRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${tokens.minhphat}`)
        .send({
          dai_ly_id: 2,
          kho_id: 1,
          items: [{ hang_hoa_id: 1, so_luong: 1 }],
        });
      expect(spoofRes.status).toBe(403);

      // DL-042 listing orders / dealers / debt summary only returns DL-042
      const listOrdersRes = await request(app)
        .get('/api/orders')
        .set('Authorization', `Bearer ${tokens.minhphat}`);
      expect(listOrdersRes.status).toBe(200);
      expect(listOrdersRes.body.data.every((o: { dai_ly_id: number }) => o.dai_ly_id === 1)).toBe(true);

      const dealersRes = await request(app)
        .get('/api/catalog/dealers')
        .set('Authorization', `Bearer ${tokens.minhphat}`);
      expect(dealersRes.status).toBe(200);
      expect(dealersRes.body.data).toHaveLength(1);
      expect(dealersRes.body.data[0].ma_dai_ly).toBe('DL-042');
    });

    it('UC02 change-password increments token_version and revokes prior JWT', async () => {
      const { token: oldToken } = await loginAs('nvkho@kinetic-erp.vn');

      const changeRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${oldToken}`)
        .send({
          mat_khau_cu: 'Kinetic@2026',
          mat_khau_moi: 'NewPass@2026',
        });
      expect(changeRes.status).toBe(200);
      const newToken = changeRes.body.data.token as string;
      expect(newToken).toBeTruthy();

      const [userRows] = await pool.query<Array<RowDataPacket & { token_version: number }>>(
        `SELECT token_version FROM nguoi_dung WHERE email = ?`,
        ['nvkho@kinetic-erp.vn'],
      );
      expect(userRows[0].token_version).toBe(2);

      // Prior token must be rejected
      const oldMeRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${oldToken}`);
      expect(oldMeRes.status).toBe(401);
      expect(oldMeRes.body.error.code).toBe('TOKEN_REVOKED');

      // New token works
      const newMeRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${newToken}`);
      expect(newMeRes.status).toBe(200);

      // Restore original password so downstream tests stay consistent
      const restoreRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${newToken}`)
        .send({
          mat_khau_cu: 'NewPass@2026',
          mat_khau_moi: 'Kinetic@2026',
        });
      expect(restoreRes.status).toBe(200);
    });

    it('UC03 forgot-password OTP request & reset flow works and increments token_version', async () => {
      const { token: priorToken } = await loginAs('thukho@kinetic-erp.vn');

      const reqOtpRes = await request(app)
        .post('/api/auth/forgot-password/request')
        .send({ email: 'thukho@kinetic-erp.vn' });
      expect(reqOtpRes.status).toBe(200);
      const otp = reqOtpRes.body.data.demo_otp as string;
      expect(otp).toMatch(/^\d{6}$/);

      // Wrong OTP fails
      const badReset = await request(app)
        .post('/api/auth/forgot-password/reset')
        .send({
          email: 'thukho@kinetic-erp.vn',
          otp_code: otp === '000000' ? '111111' : '000000',
          mat_khau_moi: 'ResetPass@2026',
        });
      expect(badReset.status).toBe(400);

      // Valid OTP succeeds
      const resetRes = await request(app)
        .post('/api/auth/forgot-password/reset')
        .send({
          email: 'thukho@kinetic-erp.vn',
          otp_code: otp,
          mat_khau_moi: 'ResetPass@2026',
        });
      expect(resetRes.status).toBe(200);

      // Prior JWT is revoked
      const staleMe = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${priorToken}`);
      expect(staleMe.status).toBe(401);

      // Login with new password works, then restore Kinetic@2026
      const { token: resetToken } = await loginAs('thukho@kinetic-erp.vn', 'ResetPass@2026');
      const restoreRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${resetToken}`)
        .send({
          mat_khau_cu: 'ResetPass@2026',
          mat_khau_moi: 'Kinetic@2026',
        });
      expect(restoreRes.status).toBe(200);
    });
  });

  // ===========================================================================
  // GROUP 2: Inbound & Lot/HSD (UC10–UC12)
  // ===========================================================================
  describe('Group 2: Inbound & Lot/HSD Validation + Transactional Approval (UC10–UC12)', () => {
    it('rejects empty ma_lo and past/today han_su_dung with 400', async () => {
      const { token: nvkhoToken } = await loginAs('nvkho@kinetic-erp.vn');

      const emptyLotRes = await request(app)
        .post('/api/inbound')
        .set('Authorization', `Bearer ${nvkhoToken}`)
        .send({
          kho_id: 1,
          nha_cung_cap_id: 1,
          items: [
            {
              hang_hoa_id: 1,
              ma_lo: '   ',
              han_su_dung: '2028-06-01',
              so_luong: 10,
              don_gia_nhap: 310000,
            },
          ],
        });
      expect(emptyLotRes.status).toBe(400);
      expect(emptyLotRes.body.error.code).toBe('VALIDATION_ERROR');

      const pastExpiryRes = await request(app)
        .post('/api/inbound')
        .set('Authorization', `Bearer ${nvkhoToken}`)
        .send({
          kho_id: 1,
          nha_cung_cap_id: 1,
          items: [
            {
              hang_hoa_id: 1,
              ma_lo: 'LOT-PAST-001',
              han_su_dung: '2020-01-01',
              so_luong: 10,
              don_gia_nhap: 310000,
            },
          ],
        });
      expect(pastExpiryRes.status).toBe(400);
      expect(pastExpiryRes.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('creates inbound and transactionally creates lo_hang + adds ton_kho on approval', async () => {
      const { token: nvkhoToken } = await loginAs('nvkho@kinetic-erp.vn');
      const { token: thukhoToken } = await loginAs('thukho@kinetic-erp.vn');

      const uniqueLot = `LOT-QA-${Date.now()}`;
      const createRes = await request(app)
        .post('/api/inbound')
        .set('Authorization', `Bearer ${nvkhoToken}`)
        .send({
          kho_id: 1,
          nha_cung_cap_id: 1,
          ghi_chu: 'QA test inbound receipt',
          items: [
            {
              hang_hoa_id: 2,
              ma_lo: uniqueLot,
              ngay_san_xuat: '2026-12-01',
              han_su_dung: '2028-12-01',
              so_luong: 45,
              don_gia_nhap: 310000,
            },
          ],
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.trang_thai).toBe('CHO_DUYET');
      const inboundId = createRes.body.data.id as number;

      // Before approval, lo_hang does not exist
      const [beforeLots] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM lo_hang WHERE ma_lo = ?`,
        [uniqueLot],
      );
      expect(beforeLots).toHaveLength(0);

      // Approve inbound
      const approveRes = await request(app)
        .post(`/api/inbound/${inboundId}/approve`)
        .set('Authorization', `Bearer ${thukhoToken}`);
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.trang_thai).toBe('DA_DUYET');
      const createdLotId = approveRes.body.data.items[0].lo_hang_id as number;
      expect(createdLotId).toBeGreaterThan(0);

      // Verify lo_hang and ton_kho created with exact quantity
      const [stockRows] = await pool.query<Array<RowDataPacket & { so_luong_kha_dung: number }>>(
        `SELECT tk.so_luong_kha_dung
         FROM ton_kho tk
         INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
         WHERE tk.kho_id = 1 AND lh.ma_lo = ?`,
        [uniqueLot],
      );
      expect(stockRows).toHaveLength(1);
      expect(stockRows[0].so_luong_kha_dung).toBe(45);

      // Second approval attempt is blocked
      const dupApprove = await request(app)
        .post(`/api/inbound/${inboundId}/approve`)
        .set('Authorization', `Bearer ${thukhoToken}`);
      expect(dupApprove.status).toBe(400);
    });
  });

  // ===========================================================================
  // GROUP 3: Ordering, Credit Lock & Parallel Race Test (UC16–UC17)
  // ===========================================================================
  describe('Group 3: Ordering, Credit Lock & Concurrent Credit Race (UC16–UC17)', () => {
    it('DL-042 valid order creates CHO_DUYET and increases cong_no_tam_tinh', async () => {
      const { token: minhphatToken } = await loginAs('daily.minhphat@kinetic-erp.vn');

      // 10 * 355,000 = 3,550,000
      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${minhphatToken}`)
        .send({
          kho_id: 1,
          ghi_chu: 'DL-042 valid order QA',
          items: [{ hang_hoa_id: 1, so_luong: 10 }],
        });
      expect(res.status).toBe(201);
      expect(res.body.data.trang_thai).toBe('CHO_DUYET');
      expect(Number(res.body.data.tong_tien)).toBe(3550000);

      const [dlRows] = await pool.query<Array<RowDataPacket & { cong_no_tam_tinh: number }>>(
        `SELECT cong_no_tam_tinh FROM dai_ly WHERE ma_dai_ly = 'DL-042'`,
      );
      expect(Number(dlRows[0].cong_no_tam_tinh)).toBe(3550000);
    });

    it('DL-098 over-limit order returns 400 with remaining credit and leaves DB untouched', async () => {
      const { token: hoanggiaToken } = await loginAs('daily.hoanggia@kinetic-erp.vn');

      const [beforeCount] = await pool.query<Array<RowDataPacket & { cnt: number }>>(
        `SELECT COUNT(*) AS cnt FROM don_hang WHERE dai_ly_id = 2`,
      );

      // 30 * 355,000 = 10,650,000 > 10,000,000 remaining credit
      const previewRes = await request(app)
        .post('/api/orders/check-credit')
        .set('Authorization', `Bearer ${hoanggiaToken}`)
        .send({
          items: [{ hang_hoa_id: 1, so_luong: 30 }],
        });
      expect(previewRes.status).toBe(200);
      expect(previewRes.body.data.accepted).toBe(false);
      expect(previewRes.body.data.han_muc_con_lai).toBe(10000000);
      expect(previewRes.body.data.thieu_han_muc).toBe(650000);

      const createRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${hoanggiaToken}`)
        .send({
          kho_id: 2,
          items: [{ hang_hoa_id: 1, so_luong: 30 }],
        });
      expect(createRes.status).toBe(400);
      expect(createRes.body.error.code).toBe('CREDIT_LIMIT_EXCEEDED');
      expect(createRes.body.error.details.han_muc_con_lai).toBe(10000000);
      expect(createRes.body.error.details.thieu_han_muc).toBe(650000);

      const [afterCount] = await pool.query<Array<RowDataPacket & { cnt: number }>>(
        `SELECT COUNT(*) AS cnt FROM don_hang WHERE dai_ly_id = 2`,
      );
      expect(afterCount[0].cnt).toBe(beforeCount[0].cnt);

      const [dlRows] = await pool.query<Array<RowDataPacket & { cong_no_tam_tinh: number }>>(
        `SELECT cong_no_tam_tinh FROM dai_ly WHERE ma_dai_ly = 'DL-098'`,
      );
      expect(Number(dlRows[0].cong_no_tam_tinh)).toBe(0);
    });

    it('Concurrency Race Test: 2 parallel POST /api/orders exceeding DL-098 credit accepts at most 1 and rejects the other', async () => {
      const { token: hoanggiaToken } = await loginAs('daily.hoanggia@kinetic-erp.vn');

      // Each order is 20 * 355,000 = 7,100,000.
      // DL-098 remaining credit is 10,000,000 -> 1 fits (7.1M), 2 exceed (14.2M > 10M).
      const payload = {
        kho_id: 2,
        ghi_chu: 'Concurrency race credit check',
        items: [{ hang_hoa_id: 1, so_luong: 20 }],
      };

      const [resA, resB] = await Promise.all([
        request(app)
          .post('/api/orders')
          .set('Authorization', `Bearer ${hoanggiaToken}`)
          .send(payload),
        request(app)
          .post('/api/orders')
          .set('Authorization', `Bearer ${hoanggiaToken}`)
          .send(payload),
      ]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 400]);

      const rejected = resA.status === 400 ? resA : resB;
      expect(rejected.body.error.code).toBe('CREDIT_LIMIT_EXCEEDED');

      const [dlRows] = await pool.query<
        Array<RowDataPacket & { han_muc: number; cong_no_hien_tai: number; cong_no_tam_tinh: number }>
      >(`SELECT han_muc, cong_no_hien_tai, cong_no_tam_tinh FROM dai_ly WHERE ma_dai_ly = 'DL-098'`);
      const dl = dlRows[0];
      expect(Number(dl.cong_no_tam_tinh)).toBe(7100000);
      expect(Number(dl.cong_no_hien_tai) + Number(dl.cong_no_tam_tinh)).toBeLessThanOrEqual(
        Number(dl.han_muc),
      );
    });
  });

  // ===========================================================================
  // GROUP 4: Approve / Reject / Cancel (UC18–UC19)
  // ===========================================================================
  describe('Group 4: Order Approve, Reject & Cancel Credit Release (UC18–UC19)', () => {
    it('Approve keeps cong_no_tam_tinh; Cancel releases cong_no_tam_tinh; Reject releases cong_no_tam_tinh', async () => {
      const { token: minhphatToken } = await loginAs('daily.minhphat@kinetic-erp.vn');
      const { token: tpkdToken } = await loginAs('tpkd@kinetic-erp.vn');

      const getTempDebt = async () => {
        const [rows] = await pool.query<Array<RowDataPacket & { cong_no_tam_tinh: number }>>(
          `SELECT cong_no_tam_tinh FROM dai_ly WHERE id = 1`,
        );
        return Number(rows[0].cong_no_tam_tinh);
      };

      const baseTempDebt = await getTempDebt();

      // Order A: create -> approve -> cancel
      const orderARes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${minhphatToken}`)
        .send({ kho_id: 1, items: [{ hang_hoa_id: 1, so_luong: 10 }] }); // 3,550,000
      expect(orderARes.status).toBe(201);
      const orderAId = orderARes.body.data.id as number;
      expect(await getTempDebt()).toBe(baseTempDebt + 3550000);

      const approveARes = await request(app)
        .post(`/api/orders/${orderAId}/approve`)
        .set('Authorization', `Bearer ${tpkdToken}`)
        .send({});
      expect(approveARes.status).toBe(200);
      expect(approveARes.body.data.trang_thai).toBe('DA_DUYET');
      expect(await getTempDebt()).toBe(baseTempDebt + 3550000);

      const cancelARes = await request(app)
        .post(`/api/orders/${orderAId}/cancel`)
        .set('Authorization', `Bearer ${minhphatToken}`)
        .send({ ly_do: 'Thay đổi kế hoạch nhập hàng' });
      expect(cancelARes.status).toBe(200);
      expect(cancelARes.body.data.trang_thai).toBe('HUY');
      expect(await getTempDebt()).toBe(baseTempDebt);

      // Order B: create -> reject
      const orderBRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${minhphatToken}`)
        .send({ kho_id: 1, items: [{ hang_hoa_id: 1, so_luong: 10 }] });
      expect(orderBRes.status).toBe(201);
      const orderBId = orderBRes.body.data.id as number;
      expect(await getTempDebt()).toBe(baseTempDebt + 3550000);

      const rejectBRes = await request(app)
        .post(`/api/orders/${orderBId}/reject`)
        .set('Authorization', `Bearer ${tpkdToken}`)
        .send({ ly_do_tu_choi: 'Tạm hoãn điều phối khu vực' });
      expect(rejectBRes.status).toBe(200);
      expect(rejectBRes.body.data.trang_thai).toBe('TU_CHOI');
      expect(await getTempDebt()).toBe(baseTempDebt);
    });
  });

  // ===========================================================================
  // GROUP 5: FEFO & 2nd-check Lock + Stock Concurrency Race (UC21)
  // ===========================================================================
  describe('Group 5: FEFO Allocation, Partial Rejection, Duplicate Lock & Stock Race (UC21)', () => {
    it('FEFO preview & ship allocates earliest han_su_dung ASC across multiple lots and blocks duplicate shipment (409)', async () => {
      const { token: thukhoToken } = await loginAs('thukho@kinetic-erp.vn');

      // Seeded DH-2026-0008 (id = 8): DA_DUYET, KHO-HN (1), 45x SKU-VNM-001 (id=1) + 60x SKU-ACE-001 (id=16)
      const [dhRows] = await pool.query<Array<RowDataPacket & { id: number }>>(
        `SELECT id FROM don_hang WHERE ma_don = 'DH-2026-0008'`,
      );
      const orderId = dhRows[0].id;

      const previewRes = await request(app)
        .get(`/api/orders/${orderId}/fefo-preview`)
        .set('Authorization', `Bearer ${thukhoToken}`);
      expect(previewRes.status).toBe(200);
      expect(previewRes.body.data.can_fulfill).toBe(true);

      const vnmAlloc = previewRes.body.data.allocations.find(
        (a: { ma_hang: string }) => a.ma_hang === 'SKU-VNM-001',
      );
      expect(vnmAlloc.lots).toHaveLength(2);
      expect(vnmAlloc.lots[0].ma_lo).toBe('LOT-VNM001-A');
      expect(vnmAlloc.lots[0].so_luong_xuat).toBe(25);
      expect(vnmAlloc.lots[1].ma_lo).toBe('LOT-VNM001-B');
      expect(vnmAlloc.lots[1].so_luong_xuat).toBe(20);

      const shipRes = await request(app)
        .post(`/api/orders/${orderId}/ship`)
        .set('Authorization', `Bearer ${thukhoToken}`)
        .send({ ghi_chu: 'QA FEFO ship' });
      expect(shipRes.status).toBe(201);
      expect(shipRes.body.data.trang_thai).toBe('CHO_GIAO');

      // Verify stock deducted from LOT-VNM001-A (25 -> 0) and LOT-VNM001-B (60 -> 40)
      const [lotStock] = await pool.query<
        Array<RowDataPacket & { ma_lo: string; so_luong_kha_dung: number }>
      >(
        `SELECT lh.ma_lo, tk.so_luong_kha_dung
         FROM ton_kho tk
         INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
         WHERE tk.kho_id = 1 AND lh.ma_lo IN ('LOT-VNM001-A', 'LOT-VNM001-B')
         ORDER BY lh.han_su_dung ASC`,
      );
      expect(lotStock[0].so_luong_kha_dung).toBe(0);
      expect(lotStock[1].so_luong_kha_dung).toBe(40);

      // Duplicate shipment attempt -> 409 ALREADY_PROCESSED
      const dupShipRes = await request(app)
        .post(`/api/orders/${orderId}/ship`)
        .set('Authorization', `Bearer ${thukhoToken}`)
        .send({});
      expect(dupShipRes.status).toBe(409);
      expect(dupShipRes.body.error.code).toBe('ALREADY_PROCESSED');
    });

    it('rejects partial stock on ship when target warehouse lacks full order quantity', async () => {
      const { token: tpkdToken } = await loginAs('tpkd@kinetic-erp.vn');
      const { token: thukhoToken } = await loginAs('thukho@kinetic-erp.vn');

      // SKU-VNM-001 in KHO-DN (kho_id = 2) has 15 + 90 = 105 cartons. System-wide > 120.
      // Create order for 120 cartons (120 * 355,000 = 42,600,000) for DL-042 without kho_id
      const createRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${tpkdToken}`)
        .send({
          dai_ly_id: 1,
          kho_id: null,
          items: [{ hang_hoa_id: 1, so_luong: 120 }],
        });
      expect(createRes.status).toBe(201);
      const orderId = createRes.body.data.id as number;

      // Approve assigning KHO-DN (kho_id = 2)
      const approveRes = await request(app)
        .post(`/api/orders/${orderId}/approve`)
        .set('Authorization', `Bearer ${tpkdToken}`)
        .send({ kho_id: 2 });
      expect(approveRes.status).toBe(200);

      const previewRes = await request(app)
        .get(`/api/orders/${orderId}/fefo-preview`)
        .set('Authorization', `Bearer ${thukhoToken}`);
      expect(previewRes.status).toBe(200);
      expect(previewRes.body.data.can_fulfill).toBe(false);

      const shipRes = await request(app)
        .post(`/api/orders/${orderId}/ship`)
        .set('Authorization', `Bearer ${thukhoToken}`)
        .send({ kho_id: 2 });
      expect(shipRes.status).toBe(400);
      expect(shipRes.body.error.code).toBe('INSUFFICIENT_STOCK');

      // Clean up by cancelling this order so DL-042 credit stays free
      await request(app)
        .post(`/api/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${tpkdToken}`)
        .send({ ly_do: 'Cleanup after partial stock test' });
    });

    it('Concurrency Race Test: 2 parallel POST /api/orders/:id/ship sharing limited stock commits 1 and rolls back 1 without negative stock', async () => {
      const { token: tpkdToken } = await loginAs('tpkd@kinetic-erp.vn');
      const { token: thukhoToken } = await loginAs('thukho@kinetic-erp.vn');

      // SKU-THM-001 (id = 6, price 415,000) in KHO-DN (kho_id = 2) has 28 + 70 = 98 cartons total.
      // Create 2 competing orders of 60 cartons each (60 * 415,000 = 24,900,000) for DL-011 (id=6, limit=500M, debt=210M).
      const createCompetingOrder = async () => {
        const c = await request(app)
          .post('/api/orders')
          .set('Authorization', `Bearer ${tpkdToken}`)
          .send({
            dai_ly_id: 6,
            kho_id: 2,
            items: [{ hang_hoa_id: 6, so_luong: 60 }],
          });
        expect(c.status).toBe(201);
        const a = await request(app)
          .post(`/api/orders/${c.body.data.id}/approve`)
          .set('Authorization', `Bearer ${tpkdToken}`)
          .send({});
        expect(a.status).toBe(200);
        return c.body.data.id as number;
      };

      const order1Id = await createCompetingOrder();
      const order2Id = await createCompetingOrder();

      // Parallel ship! 60 + 60 = 120 > 98 available in KHO-DN
      const [ship1, ship2] = await Promise.all([
        request(app)
          .post(`/api/orders/${order1Id}/ship`)
          .set('Authorization', `Bearer ${thukhoToken}`)
          .send({}),
        request(app)
          .post(`/api/orders/${order2Id}/ship`)
          .set('Authorization', `Bearer ${thukhoToken}`)
          .send({}),
      ]);

      const statuses = [ship1.status, ship2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 400]);

      const failed = ship1.status === 400 ? ship1 : ship2;
      expect(failed.body.error.code).toBe('INSUFFICIENT_STOCK');

      // Verify remaining stock in KHO-DN for SKU-THM-001 is 98 - 60 = 38 and no negative stock anywhere
      const [stockAfter] = await pool.query<Array<RowDataPacket & { total: number; min_qty: number }>>(
        `SELECT COALESCE(SUM(tk.so_luong_kha_dung), 0) AS total,
                MIN(tk.so_luong_kha_dung) AS min_qty
         FROM ton_kho tk
         INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
         WHERE tk.kho_id = 2 AND lh.hang_hoa_id = 6`,
      );
      expect(Number(stockAfter[0].total)).toBe(38);
      expect(Number(stockAfter[0].min_qty)).toBeGreaterThanOrEqual(0);
    });
  });

  // ===========================================================================
  // GROUP 6: Delivery & Debt Idempotency (UC22–UC23)
  // ===========================================================================
  describe('Group 6: Delivery Confirmation & Idempotent Debt Debit (UC22–UC23)', () => {
    it('POST /api/orders/shipments/:id/deliver moves cong_no_tam_tinh -> cong_no_hien_tai and rejects 2nd call with 409', async () => {
      const { token: nvkhoToken } = await loginAs('nvkho@kinetic-erp.vn');

      // Seeded PX-2026-0007 (DH-2026-0009, DL-005 id=5, tong_tien = 16,550,000)
      const [pxRows] = await pool.query<
        Array<RowDataPacket & { id: number; dai_ly_id: number; tong_tien: number }>
      >(
        `SELECT px.id, dh.dai_ly_id, dh.tong_tien
         FROM phieu_xuat px
         INNER JOIN don_hang dh ON dh.id = px.don_hang_id
         WHERE px.ma_phieu = 'PX-2026-0007'`,
      );
      const px = pxRows[0];
      const orderAmount = Number(px.tong_tien);

      const [beforeDealer] = await pool.query<
        Array<RowDataPacket & { cong_no_hien_tai: number; cong_no_tam_tinh: number }>
      >(`SELECT cong_no_hien_tai, cong_no_tam_tinh FROM dai_ly WHERE id = ?`, [px.dai_ly_id]);

      const deliverRes = await request(app)
        .post(`/api/orders/shipments/${px.id}/deliver`)
        .set('Authorization', `Bearer ${nvkhoToken}`);
      expect(deliverRes.status).toBe(200);
      expect(deliverRes.body.data.phieu_xuat.trang_thai).toBe('DA_GIAO');
      expect(deliverRes.body.data.cong_no.loai).toBe('GHI_NO');
      expect(Number(deliverRes.body.data.cong_no.so_tien)).toBe(orderAmount);

      const [afterDealer] = await pool.query<
        Array<RowDataPacket & { cong_no_hien_tai: number; cong_no_tam_tinh: number }>
      >(`SELECT cong_no_hien_tai, cong_no_tam_tinh FROM dai_ly WHERE id = ?`, [px.dai_ly_id]);
      expect(Number(afterDealer[0].cong_no_tam_tinh)).toBe(
        Number(beforeDealer[0].cong_no_tam_tinh) - orderAmount,
      );
      expect(Number(afterDealer[0].cong_no_hien_tai)).toBe(
        Number(beforeDealer[0].cong_no_hien_tai) + orderAmount,
      );

      // 2nd deliver attempt -> 409 ALREADY_PROCESSED, no double debit
      const secondDeliver = await request(app)
        .post(`/api/orders/shipments/${px.id}/deliver`)
        .set('Authorization', `Bearer ${nvkhoToken}`);
      expect(secondDeliver.status).toBe(409);
      expect(secondDeliver.body.error.code).toBe('ALREADY_PROCESSED');

      const [afterSecond] = await pool.query<
        Array<RowDataPacket & { cong_no_hien_tai: number }>
      >(`SELECT cong_no_hien_tai FROM dai_ly WHERE id = ?`, [px.dai_ly_id]);
      expect(Number(afterSecond[0].cong_no_hien_tai)).toBe(Number(afterDealer[0].cong_no_hien_tai));
    });
  });

  // ===========================================================================
  // GROUP 7: Returns & Debt Adjustment (UC25–UC26)
  // ===========================================================================
  describe('Group 7: Returns Validation, Confirm/Reject Debt & Floor >= 0 (UC25–UC26)', () => {
    it('blocks wrong lot & exceeded qty, confirms debt adjustment once (409 on 2nd), rejects debt with required reason', async () => {
      const { token: nvkhoToken } = await loginAs('nvkho@kinetic-erp.vn');
      const { token: ketoanToken } = await loginAs('ketoan@kinetic-erp.vn');

      // Delivered PX-2026-0004 (DL-042): has SKU-VNM-001 (id=1) from LOT-VNM001-C (80 delivered, 3 pending in PTH-2026-0001)
      const [pxRows] = await pool.query<Array<RowDataPacket & { id: number }>>(
        `SELECT id FROM phieu_xuat WHERE ma_phieu = 'PX-2026-0004'`,
      );
      const px4Id = pxRows[0].id;

      const [lotRows] = await pool.query<Array<RowDataPacket & { id: number; ma_lo: string }>>(
        `SELECT id, ma_lo FROM lo_hang WHERE ma_lo IN ('LOT-VNM001-C', 'LOT-VNM001-A')`,
      );
      const lotCId = lotRows.find((r) => r.ma_lo === 'LOT-VNM001-C')!.id;
      const wrongLotId = lotRows.find((r) => r.ma_lo === 'LOT-VNM001-A')!.id;

      // Wrong lot -> 400 INVALID_LOT
      const wrongLotRes = await request(app)
        .post('/api/returns')
        .set('Authorization', `Bearer ${nvkhoToken}`)
        .send({
          phieu_xuat_id: px4Id,
          ly_do: 'Test sai lô',
          items: [{ hang_hoa_id: 1, lo_hang_id: wrongLotId, so_luong: 1, tinh_trang: 'HANG_LOI' }],
        });
      expect(wrongLotRes.status).toBe(400);
      expect(wrongLotRes.body.error.code).toBe('INVALID_LOT');

      // Exceeding remaining returnable qty (80 - 3 = 77 max, request 78) -> 400 RETURN_QUANTITY_EXCEEDED
      const exceedRes = await request(app)
        .post('/api/returns')
        .set('Authorization', `Bearer ${nvkhoToken}`)
        .send({
          phieu_xuat_id: px4Id,
          ly_do: 'Test vượt số lượng',
          items: [{ hang_hoa_id: 1, lo_hang_id: lotCId, so_luong: 78, tinh_trang: 'HANG_LOI' }],
        });
      expect(exceedRes.status).toBe(400);
      expect(exceedRes.body.error.code).toBe('RETURN_QUANTITY_EXCEEDED');

      // Valid return of 2 units (HANG_LOI) -> 201
      const validReturnRes = await request(app)
        .post('/api/returns')
        .set('Authorization', `Bearer ${nvkhoToken}`)
        .send({
          phieu_xuat_id: px4Id,
          ly_do: '2 thùng sữa bị rách vỏ',
          items: [{ hang_hoa_id: 1, lo_hang_id: lotCId, so_luong: 2, tinh_trang: 'HANG_LOI' }],
        });
      expect(validReturnRes.status).toBe(201);
      const return1Id = validReturnRes.body.data.id as number;
      expect(Number(validReturnRes.body.data.tong_tien_tra)).toBe(710000);

      const [beforeDebtRows] = await pool.query<Array<RowDataPacket & { cong_no_hien_tai: number }>>(
        `SELECT cong_no_hien_tai FROM dai_ly WHERE id = 1`,
      );
      const debtBefore = Number(beforeDebtRows[0].cong_no_hien_tai);

      // Confirm debt adjustment
      const confirmRes = await request(app)
        .post(`/api/returns/${return1Id}/confirm-debt`)
        .set('Authorization', `Bearer ${ketoanToken}`);
      expect(confirmRes.status).toBe(200);
      expect(confirmRes.body.data.phieu_tra_hang.trang_thai).toBe('DA_DIEU_CHINH_CONG_NO');
      expect(confirmRes.body.data.dealer.cong_no_hien_tai).toBe(debtBefore - 710000);

      // 2nd confirm-debt -> 409 ALREADY_PROCESSED
      const dupConfirm = await request(app)
        .post(`/api/returns/${return1Id}/confirm-debt`)
        .set('Authorization', `Bearer ${ketoanToken}`);
      expect(dupConfirm.status).toBe(409);
      expect(dupConfirm.body.error.code).toBe('ALREADY_PROCESSED');

      // Test reject-debt requires ly_do_tu_choi and keeps debt intact
      const return2Res = await request(app)
        .post('/api/returns')
        .set('Authorization', `Bearer ${nvkhoToken}`)
        .send({
          phieu_xuat_id: px4Id,
          ly_do: '1 thùng trả lại còn nguyên vẹn',
          items: [{ hang_hoa_id: 1, lo_hang_id: lotCId, so_luong: 1, tinh_trang: 'BAN_DUOC' }],
        });
      expect(return2Res.status).toBe(201);
      const return2Id = return2Res.body.data.id as number;

      const rejectNoReason = await request(app)
        .post(`/api/returns/${return2Id}/reject-debt`)
        .set('Authorization', `Bearer ${ketoanToken}`)
        .send({ ly_do_tu_choi: '' });
      expect(rejectNoReason.status).toBe(400);

      const rejectOk = await request(app)
        .post(`/api/returns/${return2Id}/reject-debt`)
        .set('Authorization', `Bearer ${ketoanToken}`)
        .send({ ly_do_tu_choi: 'Chứng từ đối chiếu không hợp lệ' });
      expect(rejectOk.status).toBe(200);
      expect(rejectOk.body.data.trang_thai).toBe('TU_CHOI_DIEU_CHINH');

      // Verify floor >= 0: pay DL-042 down to 100,000 then confirm PTH-2026-0001 (1,065,000)
      const [curDebtRows] = await pool.query<Array<RowDataPacket & { cong_no_hien_tai: number }>>(
        `SELECT cong_no_hien_tai FROM dai_ly WHERE id = 1`,
      );
      const payToLeave100k = Number(curDebtRows[0].cong_no_hien_tai) - 100000;
      const payRes = await request(app)
        .post('/api/debt/payments')
        .set('Authorization', `Bearer ${ketoanToken}`)
        .send({
          dai_ly_id: 1,
          so_tien: payToLeave100k,
          hinh_thuc: 'CHUYEN_KHOAN',
          so_tham_chieu: 'QA-FLOOR-TEST',
        });
      expect(payRes.status).toBe(201);

      const [pth1Rows] = await pool.query<Array<RowDataPacket & { id: number }>>(
        `SELECT id FROM phieu_tra_hang WHERE ma_phieu = 'PTH-2026-0001'`,
      );
      const floorConfirmRes = await request(app)
        .post(`/api/returns/${pth1Rows[0].id}/confirm-debt`)
        .set('Authorization', `Bearer ${ketoanToken}`);
      expect(floorConfirmRes.status).toBe(200);
      expect(floorConfirmRes.body.data.dealer.cong_no_hien_tai).toBe(0);
    });
  });

  // ===========================================================================
  // GROUP 8: Payments, Stocktake, Reports, Excel, Backup & Audit (UC05, UC06, UC14, UC27, UC29–31)
  // ===========================================================================
  describe('Group 8: Payments, Stocktake, Reports, Excel Export, Backup & Audit', () => {
    it('UC27 payment unlocks dealer credit and blocks overpayment', async () => {
      const { token: ketoanToken } = await loginAs('ketoan@kinetic-erp.vn');

      // DL-179 has cong_no_hien_tai = 95,000,000
      const overpay = await request(app)
        .post('/api/debt/payments')
        .set('Authorization', `Bearer ${ketoanToken}`)
        .send({
          dai_ly_id: 3,
          so_tien: 999000000,
          hinh_thuc: 'CHUYEN_KHOAN',
        });
      expect(overpay.status).toBe(400);

      const [before] = await pool.query<
        Array<RowDataPacket & { han_muc: number; cong_no_hien_tai: number; cong_no_tam_tinh: number }>
      >(`SELECT han_muc, cong_no_hien_tai, cong_no_tam_tinh FROM dai_ly WHERE id = 3`);
      const prevDebt = Number(before[0].cong_no_hien_tai);

      const payRes = await request(app)
        .post('/api/debt/payments')
        .set('Authorization', `Bearer ${ketoanToken}`)
        .send({
          dai_ly_id: 3,
          so_tien: 25000000,
          hinh_thuc: 'CHUYEN_KHOAN',
          so_tham_chieu: 'VCB-QA-179',
          ghi_chu: 'QA payment credit unlock',
        });
      expect(payRes.status).toBe(201);
      expect(payRes.body.data.dealer.cong_no_hien_tai).toBe(prevDebt - 25000000);
      expect(payRes.body.data.dealer.han_muc_con_lai).toBe(
        Number(before[0].han_muc) - (prevDebt - 25000000) - Number(before[0].cong_no_tam_tinh),
      );
    });

    it('UC14 stocktake creation and approval adjusts ton_kho', async () => {
      const { token: nvkhoToken } = await loginAs('nvkho@kinetic-erp.vn');
      const { token: thukhoToken } = await loginAs('thukho@kinetic-erp.vn');

      // Find a lot at KHO-HCM (id = 3)
      const [tkRows] = await pool.query<
        Array<RowDataPacket & { lo_hang_id: number; so_luong_kha_dung: number }>
      >(
        `SELECT lo_hang_id, so_luong_kha_dung FROM ton_kho WHERE kho_id = 3 AND so_luong_kha_dung >= 10 LIMIT 1`,
      );
      const target = tkRows[0];
      const newQty = Number(target.so_luong_kha_dung) - 3;

      const createRes = await request(app)
        .post('/api/inventory/stocktakes')
        .set('Authorization', `Bearer ${nvkhoToken}`)
        .send({
          kho_id: 3,
          ghi_chu: 'QA stocktake check',
          items: [{ lo_hang_id: target.lo_hang_id, so_luong_thuc_te: newQty, ghi_chu: 'Thiếu 3' }],
        });
      expect(createRes.status).toBe(201);
      const stocktakeId = createRes.body.data.id as number;
      expect(createRes.body.data.items[0].chenh_lech).toBe(-3);

      const approveRes = await request(app)
        .post(`/api/inventory/stocktakes/${stocktakeId}/approve`)
        .set('Authorization', `Bearer ${thukhoToken}`);
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.trang_thai).toBe('DA_DUYET');

      const [updatedTk] = await pool.query<Array<RowDataPacket & { so_luong_kha_dung: number }>>(
        `SELECT so_luong_kha_dung FROM ton_kho WHERE kho_id = 3 AND lo_hang_id = ?`,
        [target.lo_hang_id],
      );
      expect(updatedTk[0].so_luong_kha_dung).toBe(newQty);
    });

    it('UC29–31 reports JSON endpoints and valid .xlsx binary export', async () => {
      const { token: adminToken } = await loginAs('admin@kinetic-erp.vn');

      const salesRes = await request(app)
        .get('/api/reports/sales')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(salesRes.status).toBe(200);
      expect(salesRes.body.data.summary).toBeDefined();
      expect(Array.isArray(salesRes.body.data.by_warehouse)).toBe(true);

      const invRes = await request(app)
        .get('/api/reports/inventory')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(invRes.status).toBe(200);
      expect(invRes.body.data.summary).toBeDefined();

      const debtRes = await request(app)
        .get('/api/reports/debt')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(debtRes.status).toBe(200);
      expect(Array.isArray(debtRes.body.data.dealers)).toBe(true);

      const xlsxRes = await request(app)
        .get('/api/reports/export/excel?type=sales')
        .set('Authorization', `Bearer ${adminToken}`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.headers['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      const buf = xlsxRes.body as Buffer;
      expect(Buffer.isBuffer(buf)).toBe(true);
      expect(buf.length).toBeGreaterThan(1000);
      // XLSX is a ZIP archive starting with 'PK' (0x50, 0x4b)
      expect(buf[0]).toBe(0x50);
      expect(buf[1]).toBe(0x4b);
    });

    it('UC06 backup creates real .sql file on disk and UC05 audit logs record operations', async () => {
      const { token: adminToken } = await loginAs('admin@kinetic-erp.vn');

      const backupRes = await request(app)
        .post('/api/admin/backups')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(backupRes.status).toBe(201);
      const filename = backupRes.body.data.filename as string;
      expect(filename).toMatch(/\.sql$/);
      expect(backupRes.body.data.size_bytes).toBeGreaterThan(0);
      createdBackupFiles.push(filename);

      const fileStat = await fs.stat(path.join(BACKUP_DIR, filename));
      expect(fileStat.size).toBeGreaterThan(0);

      const listBackupsRes = await request(app)
        .get('/api/admin/backups')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listBackupsRes.status).toBe(200);
      expect(
        listBackupsRes.body.data.some((b: { filename: string }) => b.filename === filename),
      ).toBe(true);

      const auditRes = await request(app)
        .get('/api/admin/audit-logs?limit=100')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditRes.status).toBe(200);
      const actions = new Set(
        auditRes.body.data.map((row: { hanh_dong: string }) => row.hanh_dong),
      );
      expect(actions.has('LOGIN')).toBe(true);
      expect(actions.has('CREATE_ORDER')).toBe(true);
      expect(actions.has('APPROVE_ORDER')).toBe(true);
      expect(actions.has('CREATE_FEFO_SHIPMENT')).toBe(true);
      expect(actions.has('CONFIRM_DELIVERY')).toBe(true);
      expect(actions.has('CREATE_RETURN')).toBe(true);
      expect(actions.has('CONFIRM_RETURN_DEBT')).toBe(true);
      expect(actions.has('RECORD_PAYMENT')).toBe(true);
      expect(actions.has('CREATE_BACKUP')).toBe(true);
    });
  });
});
