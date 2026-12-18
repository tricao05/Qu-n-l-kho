import { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../../config/db.js';
import { AuthUser } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';
import {
  HttpError,
  assignDocCode,
  isDuplicateEntryError,
  tempCode,
} from '../orders/helpers.js';

interface ReturnRow extends RowDataPacket {
  id: number;
  ma_phieu: string;
  don_hang_id: number;
  phieu_xuat_id: number;
  dai_ly_id: number;
  kho_id: number;
  nguoi_tao_id: number;
  nguoi_xac_nhan_id: number | null;
  ngay_tra: string;
  ngay_xac_nhan: string | null;
  tong_tien_tra: number;
  trang_thai: 'CHO_XAC_NHAN_CONG_NO' | 'DA_DIEU_CHINH_CONG_NO' | 'TU_CHOI_DIEU_CHINH';
  ly_do: string;
  ly_do_tu_choi: string | null;
}

interface ShipmentLineRow extends RowDataPacket {
  hang_hoa_id: number;
  lo_hang_id: number;
  so_luong: number;
  don_gia: number;
}

export interface ReturnItemInput {
  hang_hoa_id: number;
  lo_hang_id: number;
  so_luong: number;
  tinh_trang: 'HANG_LOI' | 'BAN_DUOC';
}

async function fetchReturnById(conn: PoolConnection | typeof pool, returnId: number) {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT pth.*, dh.ma_don, px.ma_phieu AS ma_phieu_xuat,
            dl.ma_dai_ly, dl.ten_dai_ly,
            k.ma_kho, k.ten_kho,
            u_tao.ho_ten AS nguoi_tao_ten, u_xn.ho_ten AS nguoi_xac_nhan_ten
     FROM phieu_tra_hang pth
     INNER JOIN don_hang dh ON dh.id = pth.don_hang_id
     INNER JOIN phieu_xuat px ON px.id = pth.phieu_xuat_id
     INNER JOIN dai_ly dl ON dl.id = pth.dai_ly_id
     INNER JOIN kho k ON k.id = pth.kho_id
     LEFT JOIN nguoi_dung u_tao ON u_tao.id = pth.nguoi_tao_id
     LEFT JOIN nguoi_dung u_xn ON u_xn.id = pth.nguoi_xac_nhan_id
     WHERE pth.id = ?
     LIMIT 1`,
    [returnId],
  );
  const pth = rows[0];
  if (!pth) {
    throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu trả hàng.');
  }

  const [items] = await conn.query<RowDataPacket[]>(
    `SELECT cth.*, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh,
            lh.ma_lo, lh.han_su_dung
     FROM ct_tra_hang cth
     INNER JOIN hang_hoa hh ON hh.id = cth.hang_hoa_id
     INNER JOIN lo_hang lh ON lh.id = cth.lo_hang_id
     WHERE cth.phieu_tra_hang_id = ?
     ORDER BY cth.id ASC`,
    [returnId],
  );

  return { ...pth, items };
}

export async function listReturns(
  user: AuthUser,
  filters: { trang_thai?: string; dai_ly_id?: number },
) {
  const conditions: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (user.vai_tro === 'DAI_LY') {
    if (!user.dai_ly_id) {
      throw new HttpError(403, 'FORBIDDEN', 'Tài khoản đại lý chưa được gắn đại lý.');
    }
    conditions.push('pth.dai_ly_id = ?');
    params.push(user.dai_ly_id);
  } else if (filters.dai_ly_id) {
    conditions.push('pth.dai_ly_id = ?');
    params.push(filters.dai_ly_id);
  }

  if (filters.trang_thai) {
    conditions.push('pth.trang_thai = ?');
    params.push(filters.trang_thai);
  }

  const [returns] = await pool.query<RowDataPacket[]>(
    `SELECT pth.*, dh.ma_don, px.ma_phieu AS ma_phieu_xuat,
            dl.ma_dai_ly, dl.ten_dai_ly,
            k.ma_kho, k.ten_kho,
            u_tao.ho_ten AS nguoi_tao_ten, u_xn.ho_ten AS nguoi_xac_nhan_ten
     FROM phieu_tra_hang pth
     INNER JOIN don_hang dh ON dh.id = pth.don_hang_id
     INNER JOIN phieu_xuat px ON px.id = pth.phieu_xuat_id
     INNER JOIN dai_ly dl ON dl.id = pth.dai_ly_id
     INNER JOIN kho k ON k.id = pth.kho_id
     LEFT JOIN nguoi_dung u_tao ON u_tao.id = pth.nguoi_tao_id
     LEFT JOIN nguoi_dung u_xn ON u_xn.id = pth.nguoi_xac_nhan_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY pth.ngay_tra DESC, pth.id DESC`,
    params,
  );

  if (returns.length === 0) return [];

  const ids = returns.map((r) => r.id as number);
  const placeholders = ids.map(() => '?').join(',');
  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT cth.*, hh.ma_hang, hh.ten_hang, hh.don_vi_tinh,
            lh.ma_lo, lh.han_su_dung
     FROM ct_tra_hang cth
     INNER JOIN hang_hoa hh ON hh.id = cth.hang_hoa_id
     INNER JOIN lo_hang lh ON lh.id = cth.lo_hang_id
     WHERE cth.phieu_tra_hang_id IN (${placeholders})
     ORDER BY cth.id ASC`,
    ids,
  );

  const itemsMap = new Map<number, RowDataPacket[]>();
  for (const item of items) {
    const pthId = item.phieu_tra_hang_id as number;
    const list = itemsMap.get(pthId) ?? [];
    list.push(item);
    itemsMap.set(pthId, list);
  }

  return returns.map((r) => ({
    ...r,
    items: itemsMap.get(r.id as number) ?? [],
  }));
}

export async function createReturn(
  user: AuthUser,
  input: {
    phieu_xuat_id: number;
    ly_do: string;
    items: ReturnItemInput[];
  },
  ipAddress: string | null,
) {
  // Ensure unique (hang_hoa_id, lo_hang_id) pairs inside a single return document
  const seenKeys = new Set<string>();
  for (const item of input.items) {
    const key = `${item.hang_hoa_id}:${item.lo_hang_id}`;
    if (seenKeys.has(key)) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        'Không được trùng lặp cặp (hàng hóa, lô hàng) trong cùng một phiếu trả hàng.',
      );
    }
    seenKeys.add(key);
  }

  return withTransaction(async (conn) => {
    const [pxRows] = await conn.query<RowDataPacket[]>(
      `SELECT px.*, dh.dai_ly_id, dh.trang_thai AS don_hang_trang_thai, dh.ma_don
       FROM phieu_xuat px
       INNER JOIN don_hang dh ON dh.id = px.don_hang_id
       WHERE px.id = ?
       FOR UPDATE`,
      [input.phieu_xuat_id],
    );
    const px = pxRows[0];
    if (!px) {
      throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu xuất kho.');
    }

    if (px.trang_thai !== 'DA_GIAO' || px.don_hang_trang_thai !== 'DA_GIAO') {
      throw new HttpError(
        400,
        'INVALID_STATE_TRANSITION',
        `Chỉ được tiếp nhận hàng trả từ đơn hàng và phiếu xuất ở trạng thái DA_GIAO.`,
      );
    }

    const [shippedRows] = await conn.query<ShipmentLineRow[]>(
      `SELECT hang_hoa_id, lo_hang_id, so_luong, don_gia
       FROM ct_phieu_xuat
       WHERE phieu_xuat_id = ?`,
      [input.phieu_xuat_id],
    );
    const shippedMap = new Map<string, ShipmentLineRow>();
    for (const row of shippedRows) {
      shippedMap.set(`${row.hang_hoa_id}:${row.lo_hang_id}`, row);
    }

    const [returnedRows] = await conn.query<
      Array<RowDataPacket & { hang_hoa_id: number; lo_hang_id: number; da_tra: number }>
    >(
      `SELECT cth.hang_hoa_id, cth.lo_hang_id, COALESCE(SUM(cth.so_luong), 0) AS da_tra
       FROM ct_tra_hang cth
       INNER JOIN phieu_tra_hang pth ON pth.id = cth.phieu_tra_hang_id
       WHERE pth.phieu_xuat_id = ?
         AND pth.trang_thai <> 'TU_CHOI_DIEU_CHINH'
       GROUP BY cth.hang_hoa_id, cth.lo_hang_id`,
      [input.phieu_xuat_id],
    );
    const returnedMap = new Map<string, number>();
    for (const row of returnedRows) {
      returnedMap.set(`${row.hang_hoa_id}:${row.lo_hang_id}`, Number(row.da_tra));
    }

    let tongTienTra = 0;
    const preparedLines = input.items.map((item) => {
      const key = `${item.hang_hoa_id}:${item.lo_hang_id}`;
      const shipped = shippedMap.get(key);
      if (!shipped) {
        throw new HttpError(
          400,
          'INVALID_LOT',
          `Hàng hóa ID ${item.hang_hoa_id} thuộc lô ID ${item.lo_hang_id} không nằm trong phiếu xuất ${px.ma_phieu}.`,
        );
      }

      const shippedQty = Number(shipped.so_luong);
      const alreadyReturned = returnedMap.get(key) ?? 0;
      const maxReturnable = shippedQty - alreadyReturned;

      if (item.so_luong > maxReturnable) {
        throw new HttpError(
          400,
          'RETURN_QUANTITY_EXCEEDED',
          `Số lượng trả (${item.so_luong}) vượt quá số lượng được phép trả còn lại (${maxReturnable}) cho hàng ID ${item.hang_hoa_id}, lô ID ${item.lo_hang_id}.`,
          {
            hang_hoa_id: item.hang_hoa_id,
            lo_hang_id: item.lo_hang_id,
            da_giao: shippedQty,
            da_tra_truoc_do: alreadyReturned,
            toi_da_duoc_tra: maxReturnable,
            yeu_cau_tra: item.so_luong,
          },
        );
      }

      const donGia = Number(shipped.don_gia);
      const thanhTien = item.so_luong * donGia;
      tongTienTra += thanhTien;

      return {
        ...item,
        don_gia: donGia,
        thanh_tien: thanhTien,
      };
    });

    const [pthRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_tra_hang
         (ma_phieu, don_hang_id, phieu_xuat_id, dai_ly_id, kho_id, nguoi_tao_id, tong_tien_tra, trang_thai, ly_do)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'CHO_XAC_NHAN_CONG_NO', ?)`,
      [
        tempCode('PTH'),
        px.don_hang_id,
        px.id,
        px.dai_ly_id,
        px.kho_id,
        user.id,
        tongTienTra,
        input.ly_do,
      ],
    );
    const pthId = pthRes.insertId;
    const maPhieu = await assignDocCode(conn, 'phieu_tra_hang', 'ma_phieu', 'PTH', pthId);

    for (const line of preparedLines) {
      await conn.query(
        `INSERT INTO ct_tra_hang
           (phieu_tra_hang_id, hang_hoa_id, lo_hang_id, so_luong, don_gia, thanh_tien, tinh_trang)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          pthId,
          line.hang_hoa_id,
          line.lo_hang_id,
          line.so_luong,
          line.don_gia,
          line.thanh_tien,
          line.tinh_trang,
        ],
      );

      // Update ton_kho defective or available quantity at px.kho_id
      const [tkRows] = await conn.query<RowDataPacket[]>(
        `SELECT id FROM ton_kho WHERE kho_id = ? AND lo_hang_id = ? FOR UPDATE`,
        [px.kho_id, line.lo_hang_id],
      );
      if (tkRows[0]) {
        const col = line.tinh_trang === 'BAN_DUOC' ? 'so_luong_kha_dung' : 'so_luong_loi';
        await conn.query(
          `UPDATE ton_kho SET ${col} = ${col} + ? WHERE id = ?`,
          [line.so_luong, tkRows[0].id],
        );
      } else {
        const avail = line.tinh_trang === 'BAN_DUOC' ? line.so_luong : 0;
        const defective = line.tinh_trang === 'HANG_LOI' ? line.so_luong : 0;
        await conn.query(
          `INSERT INTO ton_kho (kho_id, lo_hang_id, so_luong_kha_dung, so_luong_loi)
           VALUES (?, ?, ?, ?)`,
          [px.kho_id, line.lo_hang_id, avail, defective],
        );
      }
    }

    await logAudit(
      {
        nguoi_dung_id: user.id,
        hanh_dong: 'CREATE_RETURN',
        doi_tuong: 'PHIEU_TRA_HANG',
        doi_tuong_id: pthId,
        ma_chung_tu: maPhieu,
        chi_tiet: {
          phieu_xuat_id: px.id,
          ma_phieu_xuat: px.ma_phieu,
          don_hang_id: px.don_hang_id,
          tong_tien_tra: tongTienTra,
        },
        ip_address: ipAddress,
      },
      conn,
    );

    return fetchReturnById(conn, pthId);
  });
}

export async function confirmReturnDebt(
  user: AuthUser,
  returnId: number,
  ipAddress: string | null,
) {
  try {
    return await withTransaction(async (conn) => {
      const [pthRows] = await conn.query<ReturnRow[]>(
        `SELECT * FROM phieu_tra_hang WHERE id = ? FOR UPDATE`,
        [returnId],
      );
      const pth = pthRows[0];
      if (!pth) {
        throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu trả hàng.');
      }

      if (pth.trang_thai === 'DA_DIEU_CHINH_CONG_NO') {
        throw new HttpError(
          409,
          'ALREADY_PROCESSED',
          `Phiếu trả hàng ${pth.ma_phieu} đã được điều chỉnh công nợ trước đó.`,
        );
      }
      if (pth.trang_thai !== 'CHO_XAC_NHAN_CONG_NO') {
        throw new HttpError(
          400,
          'INVALID_STATE_TRANSITION',
          `Phiếu trả hàng ${pth.ma_phieu} đang ở trạng thái ${pth.trang_thai}, không thể xác nhận điều chỉnh công nợ.`,
        );
      }

      const [existingCn] = await conn.query<RowDataPacket[]>(
        `SELECT id, ma_giao_dich FROM cong_no WHERE phieu_tra_hang_id = ? AND loai = 'DIEU_CHINH_TRA_HANG' LIMIT 1`,
        [pth.id],
      );
      if (existingCn.length > 0) {
        throw new HttpError(
          409,
          'ALREADY_PROCESSED',
          `Phiếu trả ${pth.ma_phieu} đã có bút toán công nợ (${existingCn[0].ma_giao_dich}).`,
        );
      }

      const [dealerRows] = await conn.query<RowDataPacket[]>(
        `SELECT id, ma_dai_ly, ten_dai_ly, han_muc, cong_no_hien_tai, cong_no_tam_tinh
         FROM dai_ly WHERE id = ? FOR UPDATE`,
        [pth.dai_ly_id],
      );
      const dealer = dealerRows[0];
      if (!dealer) {
        throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đại lý.');
      }

      const adjustAmt = Number(pth.tong_tien_tra);
      const newDebt = Math.max(0, Number(dealer.cong_no_hien_tai) - adjustAmt);

      await conn.query(
        `UPDATE dai_ly SET cong_no_hien_tai = ? WHERE id = ?`,
        [newDebt, dealer.id],
      );

      let congNoEntry: RowDataPacket | null = null;
      if (adjustAmt > 0) {
        const [cnRes] = await conn.query<ResultSetHeader>(
          `INSERT INTO cong_no
             (ma_giao_dich, dai_ly_id, don_hang_id, phieu_tra_hang_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
           VALUES (?, ?, ?, ?, 'DIEU_CHINH_TRA_HANG', ?, ?, NOW(), ?, ?)`,
          [
            tempCode('CN'),
            dealer.id,
            pth.don_hang_id,
            pth.id,
            adjustAmt,
            newDebt,
            `Giảm trừ công nợ theo phiếu trả ${pth.ma_phieu}`,
            user.id,
          ],
        );
        const cnId = cnRes.insertId;
        await assignDocCode(conn, 'cong_no', 'ma_giao_dich', 'CN', cnId);
        const [cnRows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM cong_no WHERE id = ? LIMIT 1`,
          [cnId],
        );
        congNoEntry = cnRows[0] ?? null;
      }

      await conn.query(
        `UPDATE phieu_tra_hang
         SET trang_thai = 'DA_DIEU_CHINH_CONG_NO', nguoi_xac_nhan_id = ?, ngay_xac_nhan = NOW()
         WHERE id = ?`,
        [user.id, pth.id],
      );

      await logAudit(
        {
          nguoi_dung_id: user.id,
          hanh_dong: 'CONFIRM_RETURN_DEBT',
          doi_tuong: 'PHIEU_TRA_HANG',
          doi_tuong_id: pth.id,
          ma_chung_tu: pth.ma_phieu,
          chi_tiet: {
            dai_ly: dealer.ma_dai_ly,
            giam_no: adjustAmt,
            cong_no_hien_tai_moi: newDebt,
          },
          ip_address: ipAddress,
        },
        conn,
      );

      const updatedReturn = await fetchReturnById(conn, pth.id);
      return {
        phieu_tra_hang: updatedReturn,
        cong_no: congNoEntry,
        dealer: {
          id: dealer.id,
          ma_dai_ly: dealer.ma_dai_ly,
          ten_dai_ly: dealer.ten_dai_ly,
          han_muc: Number(dealer.han_muc),
          cong_no_hien_tai: newDebt,
          cong_no_tam_tinh: Number(dealer.cong_no_tam_tinh),
          han_muc_con_lai: Math.max(
            0,
            Number(dealer.han_muc) - newDebt - Number(dealer.cong_no_tam_tinh),
          ),
        },
      };
    });
  } catch (err) {
    if (isDuplicateEntryError(err)) {
      throw new HttpError(
        409,
        'ALREADY_PROCESSED',
        'Phiếu trả hàng này đã được điều chỉnh công nợ trước đó.',
      );
    }
    throw err;
  }
}

export async function rejectReturnDebt(
  user: AuthUser,
  returnId: number,
  input: { ly_do_tu_choi: string },
  ipAddress: string | null,
) {
  return withTransaction(async (conn) => {
    const [pthRows] = await conn.query<ReturnRow[]>(
      `SELECT * FROM phieu_tra_hang WHERE id = ? FOR UPDATE`,
      [returnId],
    );
    const pth = pthRows[0];
    if (!pth) {
      throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu trả hàng.');
    }

    if (pth.trang_thai !== 'CHO_XAC_NHAN_CONG_NO') {
      throw new HttpError(
        400,
        'INVALID_STATE_TRANSITION',
        `Phiếu trả hàng ${pth.ma_phieu} đang ở trạng thái ${pth.trang_thai}, không thể từ chối điều chỉnh.`,
      );
    }

    await conn.query(
      `UPDATE phieu_tra_hang
       SET trang_thai = 'TU_CHOI_DIEU_CHINH', nguoi_xac_nhan_id = ?, ngay_xac_nhan = NOW(), ly_do_tu_choi = ?
       WHERE id = ?`,
      [user.id, input.ly_do_tu_choi, pth.id],
    );

    await logAudit(
      {
        nguoi_dung_id: user.id,
        hanh_dong: 'REJECT_RETURN_DEBT',
        doi_tuong: 'PHIEU_TRA_HANG',
        doi_tuong_id: pth.id,
        ma_chung_tu: pth.ma_phieu,
        chi_tiet: { ly_do_tu_choi: input.ly_do_tu_choi },
        ip_address: ipAddress,
      },
      conn,
    );

    return fetchReturnById(conn, pth.id);
  });
}
