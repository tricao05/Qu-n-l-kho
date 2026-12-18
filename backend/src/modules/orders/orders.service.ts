import { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../../config/db.js';
import { AuthUser } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';
import {
  HttpError,
  assignDocCode,
  isDuplicateEntryError,
  tempCode,
} from './helpers.js';

interface DealerRow extends RowDataPacket {
  id: number;
  ma_dai_ly: string;
  ten_dai_ly: string;
  han_muc: number;
  cong_no_hien_tai: number;
  cong_no_tam_tinh: number;
  trang_thai: 'HOAT_DONG' | 'KHOA';
}

interface ProductRow extends RowDataPacket {
  id: number;
  ma_hang: string;
  ten_hang: string;
  don_vi_tinh: string;
  don_gia_ban: number;
  trang_thai: 'DANG_BAN' | 'NGUNG_BAN';
}

interface WarehouseRow extends RowDataPacket {
  id: number;
  ma_kho: string;
  ten_kho: string;
  trang_thai: 'HOAT_DONG' | 'BAO_TRI';
}

interface OrderRow extends RowDataPacket {
  id: number;
  ma_don: string;
  dai_ly_id: number;
  kho_id: number | null;
  nguoi_tao_id: number;
  nguoi_duyet_id: number | null;
  ngay_dat: string;
  ngay_duyet: string | null;
  tong_tien: number;
  trang_thai: 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI' | 'DA_XUAT_KHO' | 'DA_GIAO' | 'HUY';
  ghi_chu: string | null;
  ly_do_tu_choi: string | null;
}

interface OrderItemRow extends RowDataPacket {
  id: number;
  don_hang_id: number;
  hang_hoa_id: number;
  ma_hang: string;
  ten_hang: string;
  don_vi_tinh: string;
  so_luong: number;
  don_gia: number;
  thanh_tien: number;
}

interface FefoStockRow extends RowDataPacket {
  ton_kho_id: number;
  lo_hang_id: number;
  ma_lo: string;
  hang_hoa_id: number;
  ngay_nhap: Date | string;
  han_su_dung: Date | string;
  so_luong_kha_dung: number;
}

interface ShipmentRow extends RowDataPacket {
  id: number;
  ma_phieu: string;
  don_hang_id: number;
  kho_id: number;
  nguoi_tao_id: number;
  nguoi_giao_id: number | null;
  ngay_xuat: string;
  ngay_giao: string | null;
  trang_thai: 'CHO_GIAO' | 'DA_GIAO';
  ghi_chu: string | null;
}

export interface OrderItemInput {
  hang_hoa_id: number;
  so_luong: number;
}

function mergeOrderItems(items: OrderItemInput[]): OrderItemInput[] {
  const map = new Map<number, number>();
  for (const item of items) {
    map.set(item.hang_hoa_id, (map.get(item.hang_hoa_id) ?? 0) + item.so_luong);
  }
  return Array.from(map.entries()).map(([hang_hoa_id, so_luong]) => ({
    hang_hoa_id,
    so_luong,
  }));
}

async function fetchActiveProductsMap(
  conn: PoolConnection | typeof pool,
  productIds: number[],
): Promise<Map<number, ProductRow>> {
  const placeholders = productIds.map(() => '?').join(',');
  const [rows] = await conn.query<ProductRow[]>(
    `SELECT id, ma_hang, ten_hang, don_vi_tinh, don_gia_ban, trang_thai
     FROM hang_hoa
     WHERE id IN (${placeholders})`,
    productIds,
  );
  const map = new Map<number, ProductRow>();
  for (const row of rows) {
    map.set(row.id, row);
  }
  for (const pid of productIds) {
    const prod = map.get(pid);
    if (!prod) {
      throw new HttpError(400, 'VALIDATION_ERROR', `Hàng hóa ID ${pid} không tồn tại.`);
    }
    if (prod.trang_thai !== 'DANG_BAN') {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        `Hàng hóa ${prod.ma_hang} (${prod.ten_hang}) đã ngừng bán.`,
      );
    }
  }
  return map;
}

async function ensureActiveWarehouse(
  conn: PoolConnection | typeof pool,
  khoId: number,
): Promise<WarehouseRow> {
  const [rows] = await conn.query<WarehouseRow[]>(
    `SELECT id, ma_kho, ten_kho, trang_thai FROM kho WHERE id = ? LIMIT 1`,
    [khoId],
  );
  const wh = rows[0];
  if (!wh) {
    throw new HttpError(404, 'NOT_FOUND', `Không tìm thấy kho ID ${khoId}.`);
  }
  if (wh.trang_thai !== 'HOAT_DONG') {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      `Kho ${wh.ma_kho} hiện đang bảo trì, không thể xuất/đặt hàng.`,
    );
  }
  return wh;
}

export async function checkCreditPreview(
  user: AuthUser,
  input: { dai_ly_id?: number; items: OrderItemInput[] },
) {
  const dealerId = user.vai_tro === 'DAI_LY' ? user.dai_ly_id : input.dai_ly_id;
  if (!dealerId) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Thiếu mã đại lý để kiểm tra hạn mức công nợ.',
    );
  }

  const mergedItems = mergeOrderItems(input.items);
  const [dealerRows] = await pool.query<DealerRow[]>(
    `SELECT id, ma_dai_ly, ten_dai_ly, han_muc, cong_no_hien_tai, cong_no_tam_tinh, trang_thai
     FROM dai_ly
     WHERE id = ?
     LIMIT 1`,
    [dealerId],
  );
  const dealer = dealerRows[0];
  if (!dealer) {
    throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy thông tin đại lý.');
  }

  const productMap = await fetchActiveProductsMap(
    pool,
    mergedItems.map((i) => i.hang_hoa_id),
  );

  const donHangMoi = mergedItems.reduce((sum, item) => {
    const prod = productMap.get(item.hang_hoa_id)!;
    return sum + item.so_luong * Number(prod.don_gia_ban);
  }, 0);

  const hanMuc = Number(dealer.han_muc);
  const congNoHienTai = Number(dealer.cong_no_hien_tai);
  const congNoTamTinh = Number(dealer.cong_no_tam_tinh);
  const hanMucConLai = Math.max(0, hanMuc - congNoHienTai - congNoTamTinh);
  const tongDuNoDuKien = congNoHienTai + congNoTamTinh + donHangMoi;
  const thieuHanMuc = Math.max(0, tongDuNoDuKien - hanMuc);
  const accepted = dealer.trang_thai === 'HOAT_DONG' && tongDuNoDuKien <= hanMuc;

  return {
    accepted,
    dai_ly_id: dealer.id,
    ma_dai_ly: dealer.ma_dai_ly,
    ten_dai_ly: dealer.ten_dai_ly,
    han_muc: hanMuc,
    cong_no_hien_tai: congNoHienTai,
    cong_no_tam_tinh: congNoTamTinh,
    han_muc_con_lai: hanMucConLai,
    don_hang_moi: donHangMoi,
    tong_du_no_du_kien: tongDuNoDuKien,
    thieu_han_muc: thieuHanMuc,
  };
}

export async function createOrder(
  user: AuthUser,
  input: {
    dai_ly_id?: number;
    kho_id?: number | null;
    ghi_chu?: string | null;
    items: OrderItemInput[];
  },
  ipAddress: string | null,
) {
  let dealerId: number;
  if (user.vai_tro === 'DAI_LY') {
    if (!user.dai_ly_id) {
      throw new HttpError(403, 'FORBIDDEN', 'Tài khoản đại lý chưa được gắn với đại lý hợp lệ.');
    }
    if (
      input.dai_ly_id !== undefined &&
      input.dai_ly_id !== null &&
      Number(input.dai_ly_id) !== user.dai_ly_id
    ) {
      throw new HttpError(403, 'FORBIDDEN', 'Đại lý không được phép đặt đơn cho đại lý khác.');
    }
    dealerId = user.dai_ly_id;
  } else {
    if (!input.dai_ly_id) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Vui lòng chọn đại lý đặt hàng.');
    }
    dealerId = input.dai_ly_id;
  }

  const mergedItems = mergeOrderItems(input.items);

  return withTransaction(async (conn) => {
    const [dealerRows] = await conn.query<DealerRow[]>(
      `SELECT id, ma_dai_ly, ten_dai_ly, han_muc, cong_no_hien_tai, cong_no_tam_tinh, trang_thai
       FROM dai_ly
       WHERE id = ?
       FOR UPDATE`,
      [dealerId],
    );
    const dealer = dealerRows[0];
    if (!dealer) {
      throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đại lý.');
    }
    if (dealer.trang_thai !== 'HOAT_DONG') {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Đại lý đang bị khóa, không thể tạo đơn hàng.');
    }

    if (input.kho_id !== undefined && input.kho_id !== null) {
      await ensureActiveWarehouse(conn, input.kho_id);
    }

    const productIds = mergedItems.map((i) => i.hang_hoa_id);
    const productMap = await fetchActiveProductsMap(conn, productIds);

    // Check available unexpired stock across selected warehouse or all active warehouses
    const placeholders = productIds.map(() => '?').join(',');
    const stockParams: Array<number> = [...productIds];
    let khoClause = '';
    if (input.kho_id !== undefined && input.kho_id !== null) {
      khoClause = 'AND tk.kho_id = ?';
      stockParams.push(input.kho_id);
    }
    const [stockRows] = await conn.query<Array<RowDataPacket & { hang_hoa_id: number; total_avail: number }>>(
      `SELECT lh.hang_hoa_id, COALESCE(SUM(tk.so_luong_kha_dung), 0) AS total_avail
       FROM ton_kho tk
       INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
       INNER JOIN kho k ON k.id = tk.kho_id
       WHERE lh.hang_hoa_id IN (${placeholders})
         AND k.trang_thai = 'HOAT_DONG'
         AND lh.han_su_dung >= CURDATE()
         AND tk.so_luong_kha_dung > 0
         ${khoClause}
       GROUP BY lh.hang_hoa_id`,
      stockParams,
    );
    const availMap = new Map<number, number>();
    for (const row of stockRows) {
      availMap.set(row.hang_hoa_id, Number(row.total_avail));
    }

    const shortages: Array<{
      hang_hoa_id: number;
      ma_hang: string;
      ten_hang: string;
      so_luong_dat: number;
      kha_dung: number;
    }> = [];
    for (const item of mergedItems) {
      const avail = availMap.get(item.hang_hoa_id) ?? 0;
      if (avail < item.so_luong) {
        const prod = productMap.get(item.hang_hoa_id)!;
        shortages.push({
          hang_hoa_id: item.hang_hoa_id,
          ma_hang: prod.ma_hang,
          ten_hang: prod.ten_hang,
          so_luong_dat: item.so_luong,
          kha_dung: avail,
        });
      }
    }
    if (shortages.length > 0) {
      throw new HttpError(
        400,
        'INSUFFICIENT_STOCK',
        `Tồn kho khả dụng không đủ cho ${shortages[0].ma_hang} (cần ${shortages[0].so_luong_dat}, còn ${shortages[0].kha_dung}).`,
        { shortages },
      );
    }

    let tongTien = 0;
    const preparedLines = mergedItems.map((item) => {
      const prod = productMap.get(item.hang_hoa_id)!;
      const donGia = Number(prod.don_gia_ban);
      const thanhTien = item.so_luong * donGia;
      tongTien += thanhTien;
      return {
        hang_hoa_id: item.hang_hoa_id,
        ma_hang: prod.ma_hang,
        ten_hang: prod.ten_hang,
        don_vi_tinh: prod.don_vi_tinh,
        so_luong: item.so_luong,
        don_gia: donGia,
        thanh_tien: thanhTien,
      };
    });

    const hanMuc = Number(dealer.han_muc);
    const congNoHienTai = Number(dealer.cong_no_hien_tai);
    const congNoTamTinh = Number(dealer.cong_no_tam_tinh);
    const hanMucConLai = Math.max(0, hanMuc - congNoHienTai - congNoTamTinh);
    const tongDuNoDuKien = congNoHienTai + congNoTamTinh + tongTien;

    if (tongDuNoDuKien > hanMuc) {
      const thieuHanMuc = tongDuNoDuKien - hanMuc;
      throw new HttpError(
        400,
        'CREDIT_LIMIT_EXCEEDED',
        `Đơn hàng vượt hạn mức tín dụng của đại lý ${dealer.ma_dai_ly} (thiếu ${thieuHanMuc.toLocaleString('vi-VN')} đ).`,
        {
          han_muc: hanMuc,
          cong_no_hien_tai: congNoHienTai,
          cong_no_tam_tinh: congNoTamTinh,
          don_hang_moi: tongTien,
          thieu_han_muc: thieuHanMuc,
          han_muc_con_lai: hanMucConLai,
        },
      );
    }

    const [orderRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO don_hang (ma_don, dai_ly_id, kho_id, nguoi_tao_id, tong_tien, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, 'CHO_DUYET', ?)`,
      [tempCode('DH'), dealerId, input.kho_id ?? null, user.id, tongTien, input.ghi_chu ?? null],
    );
    const orderId = orderRes.insertId;
    const maDon = await assignDocCode(conn, 'don_hang', 'ma_don', 'DH', orderId);

    for (const line of preparedLines) {
      await conn.query(
        `INSERT INTO ct_don_hang (don_hang_id, hang_hoa_id, so_luong, don_gia, thanh_tien)
         VALUES (?, ?, ?, ?, ?)`,
        [orderId, line.hang_hoa_id, line.so_luong, line.don_gia, line.thanh_tien],
      );
    }

    const newTamTinh = congNoTamTinh + tongTien;
    await conn.query(`UPDATE dai_ly SET cong_no_tam_tinh = ? WHERE id = ?`, [newTamTinh, dealerId]);

    await logAudit(
      {
        nguoi_dung_id: user.id,
        hanh_dong: 'CREATE_ORDER',
        doi_tuong: 'DON_HANG',
        doi_tuong_id: orderId,
        ma_chung_tu: maDon,
        chi_tiet: {
          dai_ly: dealer.ma_dai_ly,
          kho_id: input.kho_id ?? null,
          tong_tien: tongTien,
          cong_no_tam_tinh_moi: newTamTinh,
        },
        ip_address: ipAddress,
      },
      conn,
    );

    const created = await fetchOrderDetail(conn, orderId);
    return {
      ...created,
      dealer_credit: {
        dai_ly_id: dealer.id,
        ma_dai_ly: dealer.ma_dai_ly,
        ten_dai_ly: dealer.ten_dai_ly,
        han_muc: hanMuc,
        cong_no_hien_tai: congNoHienTai,
        cong_no_tam_tinh: newTamTinh,
        han_muc_con_lai: Math.max(0, hanMuc - congNoHienTai - newTamTinh),
      },
    };
  });
}

export async function listOrders(
  user: AuthUser,
  filters: {
    trang_thai?: string;
    dai_ly_id?: number;
    kho_id?: number;
    search?: string;
  },
) {
  const conditions: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (user.vai_tro === 'DAI_LY') {
    if (!user.dai_ly_id) {
      throw new HttpError(403, 'FORBIDDEN', 'Tài khoản đại lý chưa được gắn đại lý.');
    }
    conditions.push('dh.dai_ly_id = ?');
    params.push(user.dai_ly_id);
  } else if (filters.dai_ly_id) {
    conditions.push('dh.dai_ly_id = ?');
    params.push(filters.dai_ly_id);
  }

  if (filters.trang_thai) {
    conditions.push('dh.trang_thai = ?');
    params.push(filters.trang_thai);
  }

  if (filters.kho_id) {
    conditions.push('dh.kho_id = ?');
    params.push(filters.kho_id);
  }

  if (filters.search) {
    const kw = `%${filters.search}%`;
    conditions.push('(dh.ma_don LIKE ? OR dl.ma_dai_ly LIKE ? OR dl.ten_dai_ly LIKE ?)');
    params.push(kw, kw, kw);
  }

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT dh.id, dh.ma_don, dh.dai_ly_id, dl.ma_dai_ly, dl.ten_dai_ly,
            dh.kho_id, k.ma_kho, k.ten_kho,
            dh.nguoi_tao_id, u_tao.ho_ten AS nguoi_tao_ten,
            dh.nguoi_duyet_id, u_duyet.ho_ten AS nguoi_duyet_ten,
            dh.ngay_dat, dh.ngay_duyet, dh.tong_tien, dh.trang_thai,
            dh.ghi_chu, dh.ly_do_tu_choi, dh.created_at, dh.updated_at,
            px.id AS phieu_xuat_id, px.ma_phieu AS ma_phieu_xuat, px.trang_thai AS phieu_xuat_trang_thai,
            (SELECT COUNT(*) FROM ct_don_hang ct WHERE ct.don_hang_id = dh.id) AS so_mat_hang
     FROM don_hang dh
     INNER JOIN dai_ly dl ON dl.id = dh.dai_ly_id
     LEFT JOIN kho k ON k.id = dh.kho_id
     LEFT JOIN nguoi_dung u_tao ON u_tao.id = dh.nguoi_tao_id
     LEFT JOIN nguoi_dung u_duyet ON u_duyet.id = dh.nguoi_duyet_id
     LEFT JOIN phieu_xuat px ON px.don_hang_id = dh.id
     WHERE ${conditions.join(' AND ')}
     ORDER BY dh.ngay_dat DESC, dh.id DESC`,
    params,
  );

  return rows;
}

async function fetchOrderDetail(
  conn: PoolConnection | typeof pool,
  orderId: number,
) {
  const [orderRows] = await conn.query<OrderRow[]>(
    `SELECT dh.id, dh.ma_don, dh.dai_ly_id, dl.ma_dai_ly, dl.ten_dai_ly,
            dl.han_muc, dl.cong_no_hien_tai, dl.cong_no_tam_tinh,
            dh.kho_id, k.ma_kho, k.ten_kho,
            dh.nguoi_tao_id, u_tao.ho_ten AS nguoi_tao_ten,
            dh.nguoi_duyet_id, u_duyet.ho_ten AS nguoi_duyet_ten,
            dh.ngay_dat, dh.ngay_duyet, dh.tong_tien, dh.trang_thai,
            dh.ghi_chu, dh.ly_do_tu_choi, dh.created_at, dh.updated_at
     FROM don_hang dh
     INNER JOIN dai_ly dl ON dl.id = dh.dai_ly_id
     LEFT JOIN kho k ON k.id = dh.kho_id
     LEFT JOIN nguoi_dung u_tao ON u_tao.id = dh.nguoi_tao_id
     LEFT JOIN nguoi_dung u_duyet ON u_duyet.id = dh.nguoi_duyet_id
     WHERE dh.id = ?
     LIMIT 1`,
    [orderId],
  );

  const order = orderRows[0];
  if (!order) {
    throw new HttpError(404, 'NOT_FOUND', `Không tìm thấy đơn hàng ID ${orderId}.`);
  }

  const [items] = await conn.query<OrderItemRow[]>(
    `SELECT ct.id, ct.don_hang_id, ct.hang_hoa_id, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh,
            ct.so_luong, ct.don_gia, ct.thanh_tien
     FROM ct_don_hang ct
     INNER JOIN hang_hoa hh ON hh.id = ct.hang_hoa_id
     WHERE ct.don_hang_id = ?
     ORDER BY ct.id ASC`,
    [orderId],
  );

  const [pxRows] = await conn.query<RowDataPacket[]>(
    `SELECT px.*, k.ma_kho, k.ten_kho,
            u_tao.ho_ten AS nguoi_tao_ten, u_giao.ho_ten AS nguoi_giao_ten
     FROM phieu_xuat px
     INNER JOIN kho k ON k.id = px.kho_id
     LEFT JOIN nguoi_dung u_tao ON u_tao.id = px.nguoi_tao_id
     LEFT JOIN nguoi_dung u_giao ON u_giao.id = px.nguoi_giao_id
     WHERE px.don_hang_id = ?
     LIMIT 1`,
    [orderId],
  );

  let phieuXuat: Record<string, unknown> | null = null;
  if (pxRows[0]) {
    const [pxItems] = await conn.query<RowDataPacket[]>(
      `SELECT ct.id, ct.phieu_xuat_id, ct.hang_hoa_id, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh,
              ct.lo_hang_id, lh.ma_lo, lh.han_su_dung, lh.ngay_nhap,
              ct.so_luong, ct.don_gia, ct.thanh_tien
       FROM ct_phieu_xuat ct
       INNER JOIN hang_hoa hh ON hh.id = ct.hang_hoa_id
       INNER JOIN lo_hang lh ON lh.id = ct.lo_hang_id
       WHERE ct.phieu_xuat_id = ?
       ORDER BY ct.id ASC`,
      [pxRows[0].id],
    );
    phieuXuat = { ...pxRows[0], items: pxItems };
  }

  return {
    ...order,
    items,
    phieu_xuat: phieuXuat,
  };
}

export async function getOrderById(user: AuthUser, orderId: number) {
  const detail = await fetchOrderDetail(pool, orderId);
  if (user.vai_tro === 'DAI_LY' && detail.dai_ly_id !== user.dai_ly_id) {
    throw new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền xem đơn hàng của đại lý khác.');
  }
  return detail;
}

export async function approveOrder(
  user: AuthUser,
  orderId: number,
  input: { kho_id?: number | null },
  ipAddress: string | null,
) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query<OrderRow[]>(
      `SELECT * FROM don_hang WHERE id = ? FOR UPDATE`,
      [orderId],
    );
    const order = rows[0];
    if (!order) {
      throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }
    if (order.trang_thai !== 'CHO_DUYET') {
      throw new HttpError(
        400,
        'INVALID_STATE_TRANSITION',
        `Chỉ được duyệt đơn hàng ở trạng thái CHO_DUYET (hiện tại: ${order.trang_thai}).`,
      );
    }

    const targetKhoId = input.kho_id !== undefined ? input.kho_id : order.kho_id;
    if (targetKhoId !== null && targetKhoId !== undefined) {
      await ensureActiveWarehouse(conn, targetKhoId);
    }

    await conn.query(
      `UPDATE don_hang
       SET trang_thai = 'DA_DUYET', nguoi_duyet_id = ?, ngay_duyet = NOW(), kho_id = ?
       WHERE id = ?`,
      [user.id, targetKhoId ?? null, orderId],
    );

    await logAudit(
      {
        nguoi_dung_id: user.id,
        hanh_dong: 'APPROVE_ORDER',
        doi_tuong: 'DON_HANG',
        doi_tuong_id: orderId,
        ma_chung_tu: order.ma_don,
        chi_tiet: { kho_id: targetKhoId ?? null, trang_thai: 'DA_DUYET' },
        ip_address: ipAddress,
      },
      conn,
    );

    return fetchOrderDetail(conn, orderId);
  });
}

export async function rejectOrder(
  user: AuthUser,
  orderId: number,
  input: { ly_do_tu_choi: string },
  ipAddress: string | null,
) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query<OrderRow[]>(
      `SELECT * FROM don_hang WHERE id = ? FOR UPDATE`,
      [orderId],
    );
    const order = rows[0];
    if (!order) {
      throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }
    if (order.trang_thai !== 'CHO_DUYET') {
      throw new HttpError(
        400,
        'INVALID_STATE_TRANSITION',
        `Chỉ được từ chối đơn hàng ở trạng thái CHO_DUYET (hiện tại: ${order.trang_thai}).`,
      );
    }

    await conn.query(`SELECT id FROM dai_ly WHERE id = ? FOR UPDATE`, [order.dai_ly_id]);

    await conn.query(
      `UPDATE don_hang
       SET trang_thai = 'TU_CHOI', nguoi_duyet_id = ?, ngay_duyet = NOW(), ly_do_tu_choi = ?
       WHERE id = ?`,
      [user.id, input.ly_do_tu_choi, orderId],
    );

    await conn.query(
      `UPDATE dai_ly
       SET cong_no_tam_tinh = GREATEST(0, cong_no_tam_tinh - ?)
       WHERE id = ?`,
      [Number(order.tong_tien), order.dai_ly_id],
    );

    await logAudit(
      {
        nguoi_dung_id: user.id,
        hanh_dong: 'REJECT_ORDER',
        doi_tuong: 'DON_HANG',
        doi_tuong_id: orderId,
        ma_chung_tu: order.ma_don,
        chi_tiet: {
          ly_do_tu_choi: input.ly_do_tu_choi,
          giai_phong_cong_no_tam_tinh: Number(order.tong_tien),
        },
        ip_address: ipAddress,
      },
      conn,
    );

    return fetchOrderDetail(conn, orderId);
  });
}

export async function cancelOrder(
  user: AuthUser,
  orderId: number,
  input: { ly_do?: string },
  ipAddress: string | null,
) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query<OrderRow[]>(
      `SELECT * FROM don_hang WHERE id = ? FOR UPDATE`,
      [orderId],
    );
    const order = rows[0];
    if (!order) {
      throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }

    if (user.vai_tro === 'DAI_LY' && order.dai_ly_id !== user.dai_ly_id) {
      throw new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền hủy đơn hàng của đại lý khác.');
    }

    if (order.trang_thai !== 'CHO_DUYET' && order.trang_thai !== 'DA_DUYET') {
      throw new HttpError(
        400,
        'INVALID_STATE_TRANSITION',
        `Chỉ có thể hủy đơn hàng ở trạng thái CHO_DUYET hoặc DA_DUYET trước khi xuất kho (hiện tại: ${order.trang_thai}).`,
      );
    }

    const [pxRows] = await conn.query<RowDataPacket[]>(
      `SELECT id FROM phieu_xuat WHERE don_hang_id = ? LIMIT 1`,
      [orderId],
    );
    if (pxRows.length > 0) {
      throw new HttpError(
        400,
        'INVALID_STATE_TRANSITION',
        'Đơn hàng đã có phiếu xuất kho, không thể hủy.',
      );
    }

    await conn.query(`SELECT id FROM dai_ly WHERE id = ? FOR UPDATE`, [order.dai_ly_id]);

    const reason = input.ly_do?.trim() || 'Hủy đơn hàng theo yêu cầu';
    await conn.query(
      `UPDATE don_hang SET trang_thai = 'HUY', ly_do_tu_choi = ? WHERE id = ?`,
      [reason, orderId],
    );

    await conn.query(
      `UPDATE dai_ly
       SET cong_no_tam_tinh = GREATEST(0, cong_no_tam_tinh - ?)
       WHERE id = ?`,
      [Number(order.tong_tien), order.dai_ly_id],
    );

    await logAudit(
      {
        nguoi_dung_id: user.id,
        hanh_dong: 'CANCEL_ORDER',
        doi_tuong: 'DON_HANG',
        doi_tuong_id: orderId,
        ma_chung_tu: order.ma_don,
        chi_tiet: {
          trang_thai_truoc: order.trang_thai,
          ly_do: reason,
          giai_phong_cong_no_tam_tinh: Number(order.tong_tien),
        },
        ip_address: ipAddress,
      },
      conn,
    );

    return fetchOrderDetail(conn, orderId);
  });
}

function buildFefoAllocations(
  orderItems: OrderItemRow[],
  stockRows: FefoStockRow[],
) {
  const lotsByProduct = new Map<number, FefoStockRow[]>();
  for (const row of stockRows) {
    const list = lotsByProduct.get(row.hang_hoa_id) ?? [];
    list.push(row);
    lotsByProduct.set(row.hang_hoa_id, list);
  }

  let canFulfill = true;
  const allocations = orderItems.map((item) => {
    const candidateLots = lotsByProduct.get(item.hang_hoa_id) ?? [];
    let remaining = Number(item.so_luong);
    const allocatedLots: Array<{
      ton_kho_id: number;
      lo_hang_id: number;
      ma_lo: string;
      han_su_dung: string;
      ngay_nhap: string;
      ton_kha_dung: number;
      so_luong_xuat: number;
      don_gia: number;
    }> = [];

    for (const lot of candidateLots) {
      if (remaining <= 0) break;
      const avail = Number(lot.so_luong_kha_dung);
      if (avail <= 0) continue;
      const take = Math.min(remaining, avail);
      const formatSqlDate = (val: Date | string): string => {
        if (val instanceof Date) {
          const y = val.getFullYear();
          const m = String(val.getMonth() + 1).padStart(2, '0');
          const d = String(val.getDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
        return String(val).slice(0, 10);
      };
      allocatedLots.push({
        ton_kho_id: lot.ton_kho_id,
        lo_hang_id: lot.lo_hang_id,
        ma_lo: lot.ma_lo,
        han_su_dung: formatSqlDate(lot.han_su_dung),
        ngay_nhap: formatSqlDate(lot.ngay_nhap),
        ton_kha_dung: avail,
        so_luong_xuat: take,
        don_gia: Number(item.don_gia),
      });
      remaining -= take;
    }

    const allocatedQty = Number(item.so_luong) - remaining;
    if (remaining > 0) {
      canFulfill = false;
    }

    return {
      hang_hoa_id: item.hang_hoa_id,
      ma_hang: item.ma_hang,
      ten_hang: item.ten_hang,
      so_luong_dat: Number(item.so_luong),
      so_luong_du_kien_xuat: allocatedQty,
      thieu: remaining,
      lots: allocatedLots,
    };
  });

  return { canFulfill, allocations };
}

export async function fefoPreview(orderId: number, queryKhoId?: number) {
  const [orderRows] = await pool.query<OrderRow[]>(
    `SELECT * FROM don_hang WHERE id = ? LIMIT 1`,
    [orderId],
  );
  const order = orderRows[0];
  if (!order) {
    throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đơn hàng.');
  }
  if (order.trang_thai !== 'DA_DUYET') {
    throw new HttpError(
      400,
      'INVALID_STATE_TRANSITION',
      `Đơn hàng phải ở trạng thái DA_DUYET để xem phân bổ FEFO (hiện tại: ${order.trang_thai}).`,
    );
  }

  const khoId = queryKhoId ?? order.kho_id;
  if (!khoId) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Vui lòng chọn kho để kiểm tra phân bổ FEFO.');
  }
  const warehouse = await ensureActiveWarehouse(pool, khoId);

  const [orderItems] = await pool.query<OrderItemRow[]>(
    `SELECT ct.*, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh
     FROM ct_don_hang ct
     INNER JOIN hang_hoa hh ON hh.id = ct.hang_hoa_id
     WHERE ct.don_hang_id = ?
     ORDER BY ct.id ASC`,
    [orderId],
  );

  const productIds = orderItems.map((i) => i.hang_hoa_id);
  const placeholders = productIds.map(() => '?').join(',');
  const [stockRows] = await pool.query<FefoStockRow[]>(
    `SELECT tk.id AS ton_kho_id, tk.lo_hang_id, lh.ma_lo, lh.hang_hoa_id,
            lh.ngay_nhap, lh.han_su_dung, tk.so_luong_kha_dung
     FROM ton_kho tk
     INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
     WHERE tk.kho_id = ?
       AND lh.hang_hoa_id IN (${placeholders})
       AND tk.so_luong_kha_dung > 0
       AND lh.han_su_dung >= CURDATE()
     ORDER BY lh.han_su_dung ASC, lh.ngay_nhap ASC, lh.id ASC`,
    [khoId, ...productIds],
  );

  const { canFulfill, allocations } = buildFefoAllocations(orderItems, stockRows);

  return {
    don_hang_id: order.id,
    ma_don: order.ma_don,
    kho_id: warehouse.id,
    ma_kho: warehouse.ma_kho,
    ten_kho: warehouse.ten_kho,
    can_fulfill: canFulfill,
    allocations: allocations.map((a) => ({
      ...a,
      lots: a.lots.map(({ ton_kho_id: _tkId, don_gia: _dg, ...lot }) => lot),
    })),
  };
}

export async function shipOrderFefo(
  user: AuthUser,
  orderId: number,
  input: { kho_id?: number; ghi_chu?: string | null },
  ipAddress: string | null,
) {
  try {
    return await withTransaction(async (conn) => {
      const [orderRows] = await conn.query<OrderRow[]>(
        `SELECT * FROM don_hang WHERE id = ? FOR UPDATE`,
        [orderId],
      );
      const order = orderRows[0];
      if (!order) {
        throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đơn hàng.');
      }

      const [existingPx] = await conn.query<RowDataPacket[]>(
        `SELECT id, ma_phieu FROM phieu_xuat WHERE don_hang_id = ? LIMIT 1`,
        [orderId],
      );
      if (existingPx.length > 0) {
        throw new HttpError(
          409,
          'ALREADY_PROCESSED',
          `Đơn hàng ${order.ma_don} đã có phiếu xuất kho ${existingPx[0].ma_phieu}.`,
        );
      }

      if (order.trang_thai !== 'DA_DUYET') {
        throw new HttpError(
          400,
          'INVALID_STATE_TRANSITION',
          `Chỉ được xuất kho đơn hàng ở trạng thái DA_DUYET (hiện tại: ${order.trang_thai}).`,
        );
      }

      const khoId = input.kho_id ?? order.kho_id;
      if (!khoId) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'Vui lòng chỉ định kho xuất hàng.');
      }
      const warehouse = await ensureActiveWarehouse(conn, khoId);

      const [orderItems] = await conn.query<OrderItemRow[]>(
        `SELECT ct.*, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh
         FROM ct_don_hang ct
         INNER JOIN hang_hoa hh ON hh.id = ct.hang_hoa_id
         WHERE ct.don_hang_id = ?
         ORDER BY ct.id ASC`,
        [orderId],
      );
      if (orderItems.length === 0) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'Đơn hàng không có chi tiết mặt hàng.');
      }

      const productIds = orderItems.map((i) => i.hang_hoa_id);
      const placeholders = productIds.map(() => '?').join(',');

      // Step 2 (Transaction Lock 2nd-check): lock all eligible ton_kho rows with FOR UPDATE
      const [lockedStock] = await conn.query<FefoStockRow[]>(
        `SELECT tk.id AS ton_kho_id, tk.lo_hang_id, lh.ma_lo, lh.hang_hoa_id,
                lh.ngay_nhap, lh.han_su_dung, tk.so_luong_kha_dung
         FROM ton_kho tk
         INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
         WHERE tk.kho_id = ?
           AND lh.hang_hoa_id IN (${placeholders})
           AND tk.so_luong_kha_dung > 0
           AND lh.han_su_dung >= CURDATE()
         ORDER BY lh.han_su_dung ASC, lh.ngay_nhap ASC, lh.id ASC
         FOR UPDATE`,
        [khoId, ...productIds],
      );

      const { canFulfill, allocations } = buildFefoAllocations(orderItems, lockedStock);
      if (!canFulfill) {
        const shortages = allocations
          .filter((a) => a.thieu > 0)
          .map((a) => ({
            hang_hoa_id: a.hang_hoa_id,
            ma_hang: a.ma_hang,
            ten_hang: a.ten_hang,
            so_luong_dat: a.so_luong_dat,
            kha_dung: a.so_luong_du_kien_xuat,
            thieu: a.thieu,
          }));
        throw new HttpError(
          400,
          'INSUFFICIENT_STOCK',
          `Tồn kho khả dụng tại ${warehouse.ma_kho} đã thay đổi và không đủ xuất toàn bộ đơn ${order.ma_don} (từ chối xuất một phần).`,
          { shortages },
        );
      }

      const [pxRes] = await conn.query<ResultSetHeader>(
        `INSERT INTO phieu_xuat (ma_phieu, don_hang_id, kho_id, nguoi_tao_id, trang_thai, ghi_chu)
         VALUES (?, ?, ?, ?, 'CHO_GIAO', ?)`,
        [tempCode('PX'), orderId, khoId, user.id, input.ghi_chu ?? `Xuất FEFO cho ${order.ma_don}`],
      );
      const pxId = pxRes.insertId;
      const maPhieu = await assignDocCode(conn, 'phieu_xuat', 'ma_phieu', 'PX', pxId);

      for (const alloc of allocations) {
        for (const lot of alloc.lots) {
          const [updRes] = await conn.query<ResultSetHeader>(
            `UPDATE ton_kho
             SET so_luong_kha_dung = so_luong_kha_dung - ?
             WHERE id = ? AND so_luong_kha_dung >= ?`,
            [lot.so_luong_xuat, lot.ton_kho_id, lot.so_luong_xuat],
          );
          if (updRes.affectedRows !== 1) {
            throw new HttpError(
              400,
              'INSUFFICIENT_STOCK',
              `Không thể trừ tồn kho lô ${lot.ma_lo} do tồn khả dụng không đủ.`,
            );
          }

          await conn.query(
            `INSERT INTO ct_phieu_xuat (phieu_xuat_id, hang_hoa_id, lo_hang_id, so_luong, don_gia, thanh_tien)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              pxId,
              alloc.hang_hoa_id,
              lot.lo_hang_id,
              lot.so_luong_xuat,
              lot.don_gia,
              lot.so_luong_xuat * lot.don_gia,
            ],
          );
        }
      }

      await conn.query(
        `UPDATE don_hang SET trang_thai = 'DA_XUAT_KHO', kho_id = ? WHERE id = ?`,
        [khoId, orderId],
      );

      await logAudit(
        {
          nguoi_dung_id: user.id,
          hanh_dong: 'CREATE_FEFO_SHIPMENT',
          doi_tuong: 'PHIEU_XUAT',
          doi_tuong_id: pxId,
          ma_chung_tu: maPhieu,
          chi_tiet: {
            don_hang_id: orderId,
            ma_don: order.ma_don,
            kho_id: khoId,
            ma_kho: warehouse.ma_kho,
            so_lo_xuat: allocations.reduce((acc, a) => acc + a.lots.length, 0),
          },
          ip_address: ipAddress,
        },
        conn,
      );

      return fetchShipmentById(conn, pxId);
    });
  } catch (err) {
    if (isDuplicateEntryError(err)) {
      throw new HttpError(
        409,
        'ALREADY_PROCESSED',
        'Đơn hàng này đã được tạo phiếu xuất kho trước đó.',
      );
    }
    throw err;
  }
}

async function fetchShipmentById(conn: PoolConnection | typeof pool, shipmentId: number) {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT px.*, dh.ma_don, dh.dai_ly_id, dh.tong_tien, dh.trang_thai AS don_hang_trang_thai,
            dl.ma_dai_ly, dl.ten_dai_ly,
            k.ma_kho, k.ten_kho,
            u_tao.ho_ten AS nguoi_tao_ten, u_giao.ho_ten AS nguoi_giao_ten
     FROM phieu_xuat px
     INNER JOIN don_hang dh ON dh.id = px.don_hang_id
     INNER JOIN dai_ly dl ON dl.id = dh.dai_ly_id
     INNER JOIN kho k ON k.id = px.kho_id
     LEFT JOIN nguoi_dung u_tao ON u_tao.id = px.nguoi_tao_id
     LEFT JOIN nguoi_dung u_giao ON u_giao.id = px.nguoi_giao_id
     WHERE px.id = ?
     LIMIT 1`,
    [shipmentId],
  );
  const px = rows[0];
  if (!px) {
    throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu xuất kho.');
  }

  const [items] = await conn.query<RowDataPacket[]>(
    `SELECT ct.id, ct.phieu_xuat_id, ct.hang_hoa_id, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh,
            ct.lo_hang_id, lh.ma_lo, lh.han_su_dung, lh.ngay_nhap,
            ct.so_luong, ct.don_gia, ct.thanh_tien,
            COALESCE((
              SELECT SUM(cth.so_luong)
              FROM ct_tra_hang cth
              INNER JOIN phieu_tra_hang pth ON pth.id = cth.phieu_tra_hang_id
              WHERE pth.phieu_xuat_id = ct.phieu_xuat_id
                AND cth.hang_hoa_id = ct.hang_hoa_id
                AND cth.lo_hang_id = ct.lo_hang_id
                AND pth.trang_thai <> 'TU_CHOI_DIEU_CHINH'
            ), 0) AS so_luong_da_tra
     FROM ct_phieu_xuat ct
     INNER JOIN hang_hoa hh ON hh.id = ct.hang_hoa_id
     INNER JOIN lo_hang lh ON lh.id = ct.lo_hang_id
     WHERE ct.phieu_xuat_id = ?
     ORDER BY ct.id ASC`,
    [shipmentId],
  );

  return { ...px, items };
}

export async function listShipments(
  user: AuthUser,
  filters: {
    trang_thai?: string;
    kho_id?: number;
    dai_ly_id?: number;
  },
) {
  const conditions: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (user.vai_tro === 'DAI_LY') {
    if (!user.dai_ly_id) {
      throw new HttpError(403, 'FORBIDDEN', 'Tài khoản đại lý chưa được gắn đại lý.');
    }
    conditions.push('dh.dai_ly_id = ?');
    params.push(user.dai_ly_id);
  } else if (filters.dai_ly_id) {
    conditions.push('dh.dai_ly_id = ?');
    params.push(filters.dai_ly_id);
  }

  if (filters.trang_thai) {
    conditions.push('px.trang_thai = ?');
    params.push(filters.trang_thai);
  }

  if (filters.kho_id) {
    conditions.push('px.kho_id = ?');
    params.push(filters.kho_id);
  }

  const [shipments] = await pool.query<RowDataPacket[]>(
    `SELECT px.*, dh.ma_don, dh.dai_ly_id, dh.tong_tien, dh.trang_thai AS don_hang_trang_thai,
            dl.ma_dai_ly, dl.ten_dai_ly,
            k.ma_kho, k.ten_kho,
            u_tao.ho_ten AS nguoi_tao_ten, u_giao.ho_ten AS nguoi_giao_ten
     FROM phieu_xuat px
     INNER JOIN don_hang dh ON dh.id = px.don_hang_id
     INNER JOIN dai_ly dl ON dl.id = dh.dai_ly_id
     INNER JOIN kho k ON k.id = px.kho_id
     LEFT JOIN nguoi_dung u_tao ON u_tao.id = px.nguoi_tao_id
     LEFT JOIN nguoi_dung u_giao ON u_giao.id = px.nguoi_giao_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY px.ngay_xuat DESC, px.id DESC`,
    params,
  );

  if (shipments.length === 0) return [];

  const pxIds = shipments.map((s) => s.id as number);
  const placeholders = pxIds.map(() => '?').join(',');
  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT ct.id, ct.phieu_xuat_id, ct.hang_hoa_id, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh,
            ct.lo_hang_id, lh.ma_lo, lh.han_su_dung, lh.ngay_nhap,
            ct.so_luong, ct.don_gia, ct.thanh_tien,
            COALESCE((
              SELECT SUM(cth.so_luong)
              FROM ct_tra_hang cth
              INNER JOIN phieu_tra_hang pth ON pth.id = cth.phieu_tra_hang_id
              WHERE pth.phieu_xuat_id = ct.phieu_xuat_id
                AND cth.hang_hoa_id = ct.hang_hoa_id
                AND cth.lo_hang_id = ct.lo_hang_id
                AND pth.trang_thai <> 'TU_CHOI_DIEU_CHINH'
            ), 0) AS so_luong_da_tra
     FROM ct_phieu_xuat ct
     INNER JOIN hang_hoa hh ON hh.id = ct.hang_hoa_id
     INNER JOIN lo_hang lh ON lh.id = ct.lo_hang_id
     WHERE ct.phieu_xuat_id IN (${placeholders})
     ORDER BY ct.id ASC`,
    pxIds,
  );

  const itemsByPx = new Map<number, RowDataPacket[]>();
  for (const item of items) {
    const pxId = item.phieu_xuat_id as number;
    const list = itemsByPx.get(pxId) ?? [];
    list.push(item);
    itemsByPx.set(pxId, list);
  }

  return shipments.map((px) => ({
    ...px,
    items: itemsByPx.get(px.id as number) ?? [],
  }));
}

export async function deliverShipment(
  user: AuthUser,
  shipmentId: number,
  ipAddress: string | null,
) {
  try {
    return await withTransaction(async (conn) => {
      const [pxRows] = await conn.query<ShipmentRow[]>(
        `SELECT * FROM phieu_xuat WHERE id = ? FOR UPDATE`,
        [shipmentId],
      );
      const px = pxRows[0];
      if (!px) {
        throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu xuất kho.');
      }

      const [orderRows] = await conn.query<OrderRow[]>(
        `SELECT * FROM don_hang WHERE id = ? FOR UPDATE`,
        [px.don_hang_id],
      );
      const order = orderRows[0];
      if (!order) {
        throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đơn hàng liên kết với phiếu xuất.');
      }

      const [dealerRows] = await conn.query<DealerRow[]>(
        `SELECT id, ma_dai_ly, ten_dai_ly, han_muc, cong_no_hien_tai, cong_no_tam_tinh, trang_thai
         FROM dai_ly WHERE id = ? FOR UPDATE`,
        [order.dai_ly_id],
      );
      const dealer = dealerRows[0];
      if (!dealer) {
        throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đại lý.');
      }

      if (px.trang_thai === 'DA_GIAO') {
        throw new HttpError(
          409,
          'ALREADY_PROCESSED',
          `Phiếu xuất ${px.ma_phieu} đã được xác nhận giao hàng trước đó.`,
        );
      }

      if (px.trang_thai !== 'CHO_GIAO' || order.trang_thai !== 'DA_XUAT_KHO') {
        throw new HttpError(
          400,
          'INVALID_STATE_TRANSITION',
          `Trạng thái phiếu xuất (${px.trang_thai}) hoặc đơn hàng (${order.trang_thai}) không hợp lệ để xác nhận giao.`,
        );
      }

      // Idempotency check on cong_no (also enforced by UNIQUE(phieu_xuat_id, loai))
      const [existingDebt] = await conn.query<RowDataPacket[]>(
        `SELECT id, ma_giao_dich FROM cong_no WHERE phieu_xuat_id = ? AND loai = 'GHI_NO' LIMIT 1`,
        [px.id],
      );
      if (existingDebt.length > 0) {
        throw new HttpError(
          409,
          'ALREADY_PROCESSED',
          `Khoản công nợ của phiếu xuất ${px.ma_phieu} đã được ghi nhận (${existingDebt[0].ma_giao_dich}).`,
        );
      }

      await conn.query(
        `UPDATE phieu_xuat
         SET trang_thai = 'DA_GIAO', ngay_giao = NOW(), nguoi_giao_id = ?
         WHERE id = ?`,
        [user.id, px.id],
      );

      await conn.query(`UPDATE don_hang SET trang_thai = 'DA_GIAO' WHERE id = ?`, [order.id]);

      const amount = Number(order.tong_tien);
      const newTamTinh = Math.max(0, Number(dealer.cong_no_tam_tinh) - amount);
      const newCongNo = Number(dealer.cong_no_hien_tai) + amount;

      await conn.query(
        `UPDATE dai_ly SET cong_no_tam_tinh = ?, cong_no_hien_tai = ? WHERE id = ?`,
        [newTamTinh, newCongNo, dealer.id],
      );

      let congNoEntry: RowDataPacket | null = null;
      let maGiaoDich: string | null = null;
      if (amount > 0) {
        const [cnRes] = await conn.query<ResultSetHeader>(
          `INSERT INTO cong_no
             (ma_giao_dich, dai_ly_id, don_hang_id, phieu_xuat_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
           VALUES (?, ?, ?, ?, 'GHI_NO', ?, ?, NOW(), ?, ?)`,
          [
            tempCode('CN'),
            dealer.id,
            order.id,
            px.id,
            amount,
            newCongNo,
            `Ghi nhận công nợ khi giao phiếu xuất ${px.ma_phieu} (${order.ma_don})`,
            user.id,
          ],
        );
        const cnId = cnRes.insertId;
        maGiaoDich = await assignDocCode(conn, 'cong_no', 'ma_giao_dich', 'CN', cnId);

        const [congNoRows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM cong_no WHERE id = ? LIMIT 1`,
          [cnId],
        );
        congNoEntry = congNoRows[0] ?? null;
      }

      await logAudit(
        {
          nguoi_dung_id: user.id,
          hanh_dong: 'CONFIRM_DELIVERY',
          doi_tuong: 'PHIEU_XUAT',
          doi_tuong_id: px.id,
          ma_chung_tu: px.ma_phieu,
          chi_tiet: {
            don_hang_id: order.id,
            ma_don: order.ma_don,
            dai_ly: dealer.ma_dai_ly,
            so_tien_ghi_no: amount,
            ma_giao_dich_cong_no: maGiaoDich,
            cong_no_hien_tai_moi: newCongNo,
            cong_no_tam_tinh_moi: newTamTinh,
          },
          ip_address: ipAddress,
        },
        conn,
      );

      const updatedShipment = await fetchShipmentById(conn, px.id);
      return {
        phieu_xuat: updatedShipment,
        cong_no: congNoEntry,
        dealer: {
          id: dealer.id,
          ma_dai_ly: dealer.ma_dai_ly,
          ten_dai_ly: dealer.ten_dai_ly,
          han_muc: Number(dealer.han_muc),
          cong_no_hien_tai: newCongNo,
          cong_no_tam_tinh: newTamTinh,
          han_muc_con_lai: Math.max(0, Number(dealer.han_muc) - newCongNo - newTamTinh),
        },
      };
    });
  } catch (err) {
    if (isDuplicateEntryError(err)) {
      throw new HttpError(
        409,
        'ALREADY_PROCESSED',
        'Khoản công nợ cho phiếu xuất này đã được ghi nhận trước đó.',
      );
    }
    throw err;
  }
}
