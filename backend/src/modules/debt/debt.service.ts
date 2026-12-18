import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../../config/db.js';
import { AuthUser } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';
import { HttpError, assignDocCode, tempCode } from '../orders/helpers.js';

interface DealerRow extends RowDataPacket {
  id: number;
  ma_dai_ly: string;
  ten_dai_ly: string;
  khu_vuc: string | null;
  han_muc: number;
  cong_no_hien_tai: number;
  cong_no_tam_tinh: number;
  trang_thai: 'HOAT_DONG' | 'KHOA';
}

function getLast6MonthsKeys(): string[] {
  const keys: string[] = [];
  const now = new Date();
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    keys.push(`${yyyy}-${mm}`);
  }
  return keys;
}

export async function getDebtSummary(user: AuthUser) {
  const dealerConditions: string[] = ['1=1'];
  const dealerParams: Array<number> = [];
  const chartConditions: string[] = [
    "cn.ngay_phat_sinh >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m-01')",
  ];
  const chartParams: Array<number> = [];

  if (user.vai_tro === 'DAI_LY') {
    if (!user.dai_ly_id) {
      throw new HttpError(403, 'FORBIDDEN', 'Tài khoản đại lý chưa được gắn đại lý.');
    }
    dealerConditions.push('id = ?');
    dealerParams.push(user.dai_ly_id);
    chartConditions.push('cn.dai_ly_id = ?');
    chartParams.push(user.dai_ly_id);
  }

  const [dealerRows] = await pool.query<DealerRow[]>(
    `SELECT id, ma_dai_ly, ten_dai_ly, khu_vuc, han_muc, cong_no_hien_tai, cong_no_tam_tinh, trang_thai
     FROM dai_ly
     WHERE ${dealerConditions.join(' AND ')}
     ORDER BY (cong_no_hien_tai + cong_no_tam_tinh) DESC, id ASC`,
    dealerParams,
  );

  let tongHanMuc = 0;
  let tongCongNoHienTai = 0;
  let tongCongNoTamTinh = 0;
  let tongHanMucKhaDung = 0;

  const dealers = dealerRows.map((d) => {
    const hanMuc = Number(d.han_muc);
    const curr = Number(d.cong_no_hien_tai);
    const temp = Number(d.cong_no_tam_tinh);
    const remaining = Math.max(0, hanMuc - curr - temp);
    const util = hanMuc > 0 ? Number((((curr + temp) / hanMuc) * 100).toFixed(2)) : 0;

    tongHanMuc += hanMuc;
    tongCongNoHienTai += curr;
    tongCongNoTamTinh += temp;
    tongHanMucKhaDung += remaining;

    return {
      id: d.id,
      ma_dai_ly: d.ma_dai_ly,
      ten_dai_ly: d.ten_dai_ly,
      khu_vuc: d.khu_vuc,
      han_muc: hanMuc,
      cong_no_hien_tai: curr,
      cong_no_tam_tinh: temp,
      han_muc_con_lai: remaining,
      ty_le_su_dung: util,
    };
  });

  const [chartRows] = await pool.query<
    Array<
      RowDataPacket & {
        month: string;
        ghi_no: number;
        thanh_toan: number;
        tra_hang: number;
      }
    >
  >(
    `SELECT DATE_FORMAT(cn.ngay_phat_sinh, '%Y-%m') AS month,
            COALESCE(SUM(CASE WHEN cn.loai = 'GHI_NO' THEN cn.so_tien ELSE 0 END), 0) AS ghi_no,
            COALESCE(SUM(CASE WHEN cn.loai = 'THANH_TOAN' THEN cn.so_tien ELSE 0 END), 0) AS thanh_toan,
            COALESCE(SUM(CASE WHEN cn.loai = 'DIEU_CHINH_TRA_HANG' THEN cn.so_tien ELSE 0 END), 0) AS tra_hang
     FROM cong_no cn
     WHERE ${chartConditions.join(' AND ')}
     GROUP BY DATE_FORMAT(cn.ngay_phat_sinh, '%Y-%m')
     ORDER BY month ASC`,
    chartParams,
  );

  const chartMap = new Map<string, { ghi_no: number; thanh_toan: number; tra_hang: number }>();
  for (const row of chartRows) {
    chartMap.set(row.month, {
      ghi_no: Number(row.ghi_no),
      thanh_toan: Number(row.thanh_toan),
      tra_hang: Number(row.tra_hang),
    });
  }

  const monthlyChart = getLast6MonthsKeys().map((month) => {
    const val = chartMap.get(month) ?? { ghi_no: 0, thanh_toan: 0, tra_hang: 0 };
    return { month, ...val };
  });

  return {
    totals: {
      tong_han_muc: tongHanMuc,
      tong_cong_no_hien_tai: tongCongNoHienTai,
      tong_cong_no_tam_tinh: tongCongNoTamTinh,
      tong_han_muc_kha_dung: tongHanMucKhaDung,
    },
    monthly_chart: monthlyChart,
    dealers,
  };
}

export async function getDealerLedger(user: AuthUser, dealerId: number) {
  if (user.vai_tro === 'DAI_LY' && user.dai_ly_id !== dealerId) {
    throw new HttpError(403, 'FORBIDDEN', 'Bạn chỉ được phép xem sổ công nợ của đại lý mình.');
  }

  const [dealerRows] = await pool.query<DealerRow[]>(
    `SELECT id, ma_dai_ly, ten_dai_ly, han_muc, cong_no_hien_tai, cong_no_tam_tinh
     FROM dai_ly WHERE id = ? LIMIT 1`,
    [dealerId],
  );
  const dealer = dealerRows[0];
  if (!dealer) {
    throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đại lý.');
  }

  const hanMuc = Number(dealer.han_muc);
  const curr = Number(dealer.cong_no_hien_tai);
  const temp = Number(dealer.cong_no_tam_tinh);

  const [entries] = await pool.query<RowDataPacket[]>(
    `SELECT cn.id, cn.ma_giao_dich, cn.loai, cn.so_tien, cn.so_du_sau, cn.ngay_phat_sinh,
            dh.ma_don, px.ma_phieu AS ma_phieu_xuat, pth.ma_phieu AS ma_phieu_tra,
            tt.ma_thanh_toan, cn.ghi_chu
     FROM cong_no cn
     LEFT JOIN don_hang dh ON dh.id = cn.don_hang_id
     LEFT JOIN phieu_xuat px ON px.id = cn.phieu_xuat_id
     LEFT JOIN phieu_tra_hang pth ON pth.id = cn.phieu_tra_hang_id
     LEFT JOIN thanh_toan tt ON tt.id = cn.thanh_toan_id
     WHERE cn.dai_ly_id = ?
     ORDER BY cn.ngay_phat_sinh DESC, cn.id DESC`,
    [dealerId],
  );

  return {
    dealer: {
      id: dealer.id,
      ma_dai_ly: dealer.ma_dai_ly,
      ten_dai_ly: dealer.ten_dai_ly,
      han_muc: hanMuc,
      cong_no_hien_tai: curr,
      cong_no_tam_tinh: temp,
      han_muc_con_lai: Math.max(0, hanMuc - curr - temp),
    },
    entries,
  };
}

export async function recordPayment(
  user: AuthUser,
  input: {
    dai_ly_id: number;
    so_tien: number;
    hinh_thuc: 'CHUYEN_KHOAN' | 'TIEN_MAT' | 'BU_TRU';
    so_tham_chieu?: string | null;
    ghi_chu?: string | null;
  },
  ipAddress: string | null,
) {
  return withTransaction(async (conn) => {
    const [dealerRows] = await conn.query<DealerRow[]>(
      `SELECT id, ma_dai_ly, ten_dai_ly, han_muc, cong_no_hien_tai, cong_no_tam_tinh, trang_thai
       FROM dai_ly WHERE id = ? FOR UPDATE`,
      [input.dai_ly_id],
    );
    const dealer = dealerRows[0];
    if (!dealer) {
      throw new HttpError(404, 'NOT_FOUND', 'Không tìm thấy đại lý.');
    }

    const currDebt = Number(dealer.cong_no_hien_tai);
    if (input.so_tien > currDebt) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        `Số tiền thanh toán (${input.so_tien.toLocaleString('vi-VN')} đ) không được vượt quá công nợ hiện tại (${currDebt.toLocaleString('vi-VN')} đ).`,
        {
          cong_no_hien_tai: currDebt,
          so_tien_thanh_toan: input.so_tien,
        },
      );
    }

    const [ttRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO thanh_toan
         (ma_thanh_toan, dai_ly_id, nguoi_tao_id, so_tien, hinh_thuc, so_tham_chieu, ngay_thanh_toan, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)`,
      [
        tempCode('TT'),
        dealer.id,
        user.id,
        input.so_tien,
        input.hinh_thuc,
        input.so_tham_chieu ?? null,
        input.ghi_chu ?? null,
      ],
    );
    const ttId = ttRes.insertId;
    const maThanhToan = await assignDocCode(conn, 'thanh_toan', 'ma_thanh_toan', 'TT', ttId);

    const newDebt = Math.max(0, currDebt - input.so_tien);
    await conn.query(`UPDATE dai_ly SET cong_no_hien_tai = ? WHERE id = ?`, [newDebt, dealer.id]);

    const noteText =
      input.ghi_chu?.trim() || `Thu tiền ${input.hinh_thuc} ${maThanhToan}`;
    const [cnRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO cong_no
         (ma_giao_dich, dai_ly_id, thanh_toan_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
       VALUES (?, ?, ?, 'THANH_TOAN', ?, ?, NOW(), ?, ?)`,
      [tempCode('CN'), dealer.id, ttId, input.so_tien, newDebt, noteText, user.id],
    );
    const cnId = cnRes.insertId;
    const maGiaoDich = await assignDocCode(conn, 'cong_no', 'ma_giao_dich', 'CN', cnId);

    const [ttRows] = await conn.query<RowDataPacket[]>(
      `SELECT * FROM thanh_toan WHERE id = ? LIMIT 1`,
      [ttId],
    );
    const [cnRows] = await conn.query<RowDataPacket[]>(
      `SELECT * FROM cong_no WHERE id = ? LIMIT 1`,
      [cnId],
    );

    await logAudit(
      {
        nguoi_dung_id: user.id,
        hanh_dong: 'RECORD_PAYMENT',
        doi_tuong: 'THANH_TOAN',
        doi_tuong_id: ttId,
        ma_chung_tu: maThanhToan,
        chi_tiet: {
          dai_ly: dealer.ma_dai_ly,
          so_tien: input.so_tien,
          hinh_thuc: input.hinh_thuc,
          so_tham_chieu: input.so_tham_chieu ?? null,
          ma_giao_dich_cong_no: maGiaoDich,
          cong_no_hien_tai_moi: newDebt,
        },
        ip_address: ipAddress,
      },
      conn,
    );

    const hanMuc = Number(dealer.han_muc);
    const tempDebt = Number(dealer.cong_no_tam_tinh);

    return {
      thanh_toan: ttRows[0],
      cong_no: cnRows[0],
      dealer: {
        id: dealer.id,
        ma_dai_ly: dealer.ma_dai_ly,
        ten_dai_ly: dealer.ten_dai_ly,
        han_muc: hanMuc,
        cong_no_hien_tai: newDebt,
        cong_no_tam_tinh: tempDebt,
        han_muc_con_lai: Math.max(0, hanMuc - newDebt - tempDebt),
      },
    };
  });
}
