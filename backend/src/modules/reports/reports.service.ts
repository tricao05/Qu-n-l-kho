import ExcelJS from 'exceljs';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db.js';
import { HttpError } from '../orders/helpers.js';

export interface SalesFilter {
  from?: string;
  to?: string;
  kho_id?: number;
}

function validateDateStr(val: string, field: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    throw new HttpError(400, 'VALIDATION_ERROR', `Tham số ${field} phải có định dạng YYYY-MM-DD.`);
  }
  return val;
}

export async function getSalesReport(filter: SalesFilter) {
  const conditions: string[] = ["dh.trang_thai = 'DA_GIAO'"];
  const params: Array<string | number> = [];

  if (filter.from) {
    const from = validateDateStr(filter.from, 'from');
    conditions.push('DATE(COALESCE(px.ngay_giao, dh.ngay_dat)) >= ?');
    params.push(from);
  }
  if (filter.to) {
    const to = validateDateStr(filter.to, 'to');
    conditions.push('DATE(COALESCE(px.ngay_giao, dh.ngay_dat)) <= ?');
    params.push(to);
  }
  if (filter.kho_id) {
    conditions.push('COALESCE(px.kho_id, dh.kho_id) = ?');
    params.push(filter.kho_id);
  }

  const whereClause = conditions.join(' AND ');

  const [summaryRows] = await pool.query<
    Array<RowDataPacket & { tong_doanh_thu: number; tong_don_da_giao: number }>
  >(
    `SELECT COALESCE(SUM(dh.tong_tien), 0) AS tong_doanh_thu,
            COUNT(dh.id) AS tong_don_da_giao
     FROM don_hang dh
     LEFT JOIN phieu_xuat px ON px.don_hang_id = dh.id
     WHERE ${whereClause}`,
    params,
  );

  const tongDoanhThu = Number(summaryRows[0]?.tong_doanh_thu ?? 0);
  const tongDonDaGiao = Number(summaryRows[0]?.tong_don_da_giao ?? 0);
  const giaTriTrungBinh =
    tongDonDaGiao > 0 ? Math.round(tongDoanhThu / tongDonDaGiao) : 0;

  const [byWarehouseRows] = await pool.query<RowDataPacket[]>(
    `SELECT k.id AS kho_id, k.ma_kho, k.ten_kho,
            COALESCE(SUM(dh.tong_tien), 0) AS doanh_thu,
            COUNT(dh.id) AS so_don
     FROM don_hang dh
     LEFT JOIN phieu_xuat px ON px.don_hang_id = dh.id
     INNER JOIN kho k ON k.id = COALESCE(px.kho_id, dh.kho_id)
     WHERE ${whereClause}
     GROUP BY k.id, k.ma_kho, k.ten_kho
     ORDER BY doanh_thu DESC, k.id ASC`,
    params,
  );

  const [topProductRows] = await pool.query<RowDataPacket[]>(
    `SELECT hh.id AS hang_hoa_id, hh.ma_hang, hh.ten_hang,
            COALESCE(SUM(ct.so_luong), 0) AS so_luong,
            COALESCE(SUM(ct.thanh_tien), 0) AS doanh_thu
     FROM ct_don_hang ct
     INNER JOIN don_hang dh ON dh.id = ct.don_hang_id
     LEFT JOIN phieu_xuat px ON px.don_hang_id = dh.id
     INNER JOIN hang_hoa hh ON hh.id = ct.hang_hoa_id
     WHERE ${whereClause}
     GROUP BY hh.id, hh.ma_hang, hh.ten_hang
     ORDER BY doanh_thu DESC, so_luong DESC
     LIMIT 10`,
    params,
  );

  return {
    summary: {
      tong_doanh_thu: tongDoanhThu,
      tong_don_da_giao: tongDonDaGiao,
      gia_tri_trung_binh: giaTriTrungBinh,
    },
    by_warehouse: byWarehouseRows.map((r) => ({
      kho_id: Number(r.kho_id),
      ma_kho: String(r.ma_kho),
      ten_kho: String(r.ten_kho),
      doanh_thu: Number(r.doanh_thu),
      so_don: Number(r.so_don),
    })),
    top_products: topProductRows.map((r) => ({
      hang_hoa_id: Number(r.hang_hoa_id),
      ma_hang: String(r.ma_hang),
      ten_hang: String(r.ten_hang),
      so_luong: Number(r.so_luong),
      doanh_thu: Number(r.doanh_thu),
    })),
  };
}

export async function getInventoryReport(khoId?: number) {
  const tkCond = khoId ? 'WHERE tk.kho_id = ?' : '';
  const tkParams = khoId ? [khoId] : [];

  const [sumRows] = await pool.query<
    Array<
      RowDataPacket & {
        tong_ton_kha_dung: number;
        tong_hang_loi: number;
        gia_tri_ton_kho: number;
        so_lo_can_han_15d: number;
        so_lo_can_han_30d: number;
      }
    >
  >(
    `SELECT COALESCE(SUM(tk.so_luong_kha_dung), 0) AS tong_ton_kha_dung,
            COALESCE(SUM(tk.so_luong_loi), 0) AS tong_hang_loi,
            COALESCE(SUM(tk.so_luong_kha_dung * lh.gia_von), 0) AS gia_tri_ton_kho,
            COUNT(DISTINCT CASE
              WHEN tk.so_luong_kha_dung > 0 AND lh.han_su_dung >= CURDATE() AND lh.han_su_dung <= DATE_ADD(CURDATE(), INTERVAL 15 DAY)
              THEN tk.lo_hang_id
            END) AS so_lo_can_han_15d,
            COUNT(DISTINCT CASE
              WHEN tk.so_luong_kha_dung > 0 AND lh.han_su_dung >= CURDATE() AND lh.han_su_dung <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
              THEN tk.lo_hang_id
            END) AS so_lo_can_han_30d
     FROM ton_kho tk
     INNER JOIN lo_hang lh ON lh.id = tk.lo_hang_id
     ${tkCond}`,
    tkParams,
  );

  const whCond = khoId ? 'WHERE k.id = ?' : '';
  const whParams = khoId ? [khoId] : [];
  const [byWhRows] = await pool.query<RowDataPacket[]>(
    `SELECT k.id AS kho_id, k.ma_kho, k.ten_kho,
            COALESCE(SUM(tk.so_luong_kha_dung), 0) AS ton_kha_dung,
            COALESCE(SUM(tk.so_luong_loi), 0) AS ton_loi,
            COALESCE(SUM(tk.so_luong_kha_dung * lh.gia_von), 0) AS gia_tri
     FROM kho k
     LEFT JOIN ton_kho tk ON tk.kho_id = k.id
     LEFT JOIN lo_hang lh ON lh.id = tk.lo_hang_id
     ${whCond}
     GROUP BY k.id, k.ma_kho, k.ten_kho
     ORDER BY k.id ASC`,
    whParams,
  );

  const joinKhoFilter = khoId ? 'AND tk.kho_id = ?' : '';
  const lowStockParams = khoId ? [khoId] : [];
  const [lowStockRows] = await pool.query<RowDataPacket[]>(
    `SELECT hh.id AS hang_hoa_id, hh.ma_hang, hh.ten_hang,
            COALESCE(SUM(tk.so_luong_kha_dung), 0) AS tong_ton,
            hh.nguong_ton_toi_thieu
     FROM hang_hoa hh
     LEFT JOIN lo_hang lh ON lh.hang_hoa_id = hh.id
     LEFT JOIN ton_kho tk ON tk.lo_hang_id = lh.id ${joinKhoFilter}
     WHERE hh.trang_thai = 'DANG_BAN'
     GROUP BY hh.id, hh.ma_hang, hh.ten_hang, hh.nguong_ton_toi_thieu
     HAVING tong_ton <= hh.nguong_ton_toi_thieu
     ORDER BY (tong_ton - hh.nguong_ton_toi_thieu) ASC, hh.id ASC`,
    lowStockParams,
  );

  const sum = sumRows[0];
  return {
    summary: {
      tong_ton_kha_dung: Number(sum?.tong_ton_kha_dung ?? 0),
      tong_hang_loi: Number(sum?.tong_hang_loi ?? 0),
      gia_tri_ton_kho: Number(sum?.gia_tri_ton_kho ?? 0),
      so_lo_can_han_15d: Number(sum?.so_lo_can_han_15d ?? 0),
      so_lo_can_han_30d: Number(sum?.so_lo_can_han_30d ?? 0),
    },
    by_warehouse: byWhRows.map((r) => ({
      kho_id: Number(r.kho_id),
      ma_kho: String(r.ma_kho),
      ten_kho: String(r.ten_kho),
      ton_kha_dung: Number(r.ton_kha_dung),
      ton_loi: Number(r.ton_loi),
      gia_tri: Number(r.gia_tri),
    })),
    low_stock: lowStockRows.map((r) => ({
      hang_hoa_id: Number(r.hang_hoa_id),
      ma_hang: String(r.ma_hang),
      ten_hang: String(r.ten_hang),
      tong_ton: Number(r.tong_ton),
      nguong_ton_toi_thieu: Number(r.nguong_ton_toi_thieu),
    })),
  };
}

export async function getDebtReport() {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, ma_dai_ly, ten_dai_ly, khu_vuc, han_muc, cong_no_hien_tai, cong_no_tam_tinh
     FROM dai_ly
     ORDER BY (CASE WHEN han_muc > 0 THEN (cong_no_hien_tai + cong_no_tam_tinh) / han_muc ELSE 0 END) DESC, id ASC`,
  );

  let tongHanMuc = 0;
  let tongCongNoHienTai = 0;
  let tongCongNoTamTinh = 0;
  let warningCount = 0;

  const dealers = rows.map((d) => {
    const hanMuc = Number(d.han_muc);
    const curr = Number(d.cong_no_hien_tai);
    const temp = Number(d.cong_no_tam_tinh);
    const remaining = Math.max(0, hanMuc - curr - temp);
    const util = hanMuc > 0 ? Number((((curr + temp) / hanMuc) * 100).toFixed(2)) : 0;
    const riskLevel = util >= 80 ? 'HIGH' : util >= 50 ? 'MEDIUM' : 'LOW';

    tongHanMuc += hanMuc;
    tongCongNoHienTai += curr;
    tongCongNoTamTinh += temp;
    if (util >= 80) warningCount += 1;

    return {
      id: Number(d.id),
      ma_dai_ly: String(d.ma_dai_ly),
      ten_dai_ly: String(d.ten_dai_ly),
      khu_vuc: d.khu_vuc ? String(d.khu_vuc) : null,
      han_muc: hanMuc,
      cong_no_hien_tai: curr,
      cong_no_tam_tinh: temp,
      han_muc_con_lai: remaining,
      ty_le_su_dung: util,
      risk_level: riskLevel,
    };
  });

  return {
    summary: {
      tong_han_muc: tongHanMuc,
      tong_cong_no_hien_tai: tongCongNoHienTai,
      tong_cong_no_tam_tinh: tongCongNoTamTinh,
      so_dai_ly_canh_bao_80pct: warningCount,
    },
    dealers,
  };
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A5F' },
  };
  row.alignment = { vertical: 'middle', horizontal: 'left' };
}

function autoFitColumns(sheet: ExcelJS.Worksheet) {
  sheet.columns.forEach((col) => {
    let maxLen = 14;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? '').length;
      if (len + 3 > maxLen) maxLen = Math.min(len + 3, 48);
    });
    col.width = maxLen;
  });
}

export async function generateReportsExcel(filter: SalesFilter): Promise<Buffer> {
  const [sales, inventory, debt] = await Promise.all([
    getSalesReport(filter),
    getInventoryReport(filter.kho_id),
    getDebtReport(),
  ]);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KINETIC ERP';
  workbook.created = new Date();

  // Sheet 1: Doanh số
  const wsSales = workbook.addWorksheet('Doanh số');
  wsSales.addRow(['BÁO CÁO DOANH SỐ BÁN HÀNG - KINETIC ERP']).font = { bold: true, size: 14 };
  wsSales.addRow(['Tổng doanh thu (VND)', sales.summary.tong_doanh_thu]);
  wsSales.addRow(['Tổng đơn đã giao', sales.summary.tong_don_da_giao]);
  wsSales.addRow(['Giá trị trung bình/đơn (VND)', sales.summary.gia_tri_trung_binh]);
  wsSales.getCell('B2').numFmt = '#,##0';
  wsSales.getCell('B4').numFmt = '#,##0';
  wsSales.addRow([]);

  const whHeader = wsSales.addRow(['Mã kho', 'Tên kho', 'Số đơn đã giao', 'Doanh thu (VND)']);
  styleHeaderRow(whHeader);
  for (const w of sales.by_warehouse) {
    const r = wsSales.addRow([w.ma_kho, w.ten_kho, w.so_don, w.doanh_thu]);
    r.getCell(4).numFmt = '#,##0';
  }

  wsSales.addRow([]);
  const prodHeader = wsSales.addRow(['Mã hàng', 'Tên hàng hóa', 'Số lượng bán', 'Doanh thu (VND)']);
  styleHeaderRow(prodHeader);
  for (const p of sales.top_products) {
    const r = wsSales.addRow([p.ma_hang, p.ten_hang, p.so_luong, p.doanh_thu]);
    r.getCell(3).numFmt = '#,##0';
    r.getCell(4).numFmt = '#,##0';
  }
  autoFitColumns(wsSales);

  // Sheet 2: Tồn kho
  const wsInv = workbook.addWorksheet('Tồn kho');
  wsInv.addRow(['BÁO CÁO TỒN KHO & CẢNH BÁO - KINETIC ERP']).font = { bold: true, size: 14 };
  wsInv.addRow(['Tổng tồn khả dụng', inventory.summary.tong_ton_kha_dung]);
  wsInv.addRow(['Tổng hàng lỗi', inventory.summary.tong_hang_loi]);
  wsInv.addRow(['Giá trị tồn kho (VND)', inventory.summary.gia_tri_ton_kho]);
  wsInv.addRow(['Số lô cận hạn <= 15 ngày', inventory.summary.so_lo_can_han_15d]);
  wsInv.addRow(['Số lô cận hạn <= 30 ngày', inventory.summary.so_lo_can_han_30d]);
  wsInv.getCell('B2').numFmt = '#,##0';
  wsInv.getCell('B3').numFmt = '#,##0';
  wsInv.getCell('B4').numFmt = '#,##0';
  wsInv.addRow([]);

  const invWhHeader = wsInv.addRow(['Mã kho', 'Tên kho', 'Tồn khả dụng', 'Tồn lỗi', 'Giá trị tồn (VND)']);
  styleHeaderRow(invWhHeader);
  for (const w of inventory.by_warehouse) {
    const r = wsInv.addRow([w.ma_kho, w.ten_kho, w.ton_kha_dung, w.ton_loi, w.gia_tri]);
    r.getCell(3).numFmt = '#,##0';
    r.getCell(4).numFmt = '#,##0';
    r.getCell(5).numFmt = '#,##0';
  }

  wsInv.addRow([]);
  const lowHeader = wsInv.addRow(['Mã hàng', 'Tên hàng hóa (dưới ngưỡng)', 'Tồn hiện tại', 'Ngưỡng tối thiểu']);
  styleHeaderRow(lowHeader);
  for (const l of inventory.low_stock) {
    wsInv.addRow([l.ma_hang, l.ten_hang, l.tong_ton, l.nguong_ton_toi_thieu]);
  }
  autoFitColumns(wsInv);

  // Sheet 3: Công nợ
  const wsDebt = workbook.addWorksheet('Công nợ');
  wsDebt.addRow(['BÁO CÁO CÔNG NỢ ĐẠI LÝ - KINETIC ERP']).font = { bold: true, size: 14 };
  wsDebt.addRow(['Tổng hạn mức (VND)', debt.summary.tong_han_muc]);
  wsDebt.addRow(['Tổng công nợ hiện tại (VND)', debt.summary.tong_cong_no_hien_tai]);
  wsDebt.addRow(['Tổng công nợ tạm tính (VND)', debt.summary.tong_cong_no_tam_tinh]);
  wsDebt.addRow(['Số đại lý cảnh báo >= 80%', debt.summary.so_dai_ly_canh_bao_80pct]);
  wsDebt.getCell('B2').numFmt = '#,##0';
  wsDebt.getCell('B3').numFmt = '#,##0';
  wsDebt.getCell('B4').numFmt = '#,##0';
  wsDebt.addRow([]);

  const debtHeader = wsDebt.addRow([
    'Mã đại lý',
    'Tên đại lý',
    'Khu vực',
    'Hạn mức (VND)',
    'Nợ hiện tại (VND)',
    'Nợ tạm tính (VND)',
    'Hạn mức còn lại (VND)',
    'Tỷ lệ sử dụng (%)',
    'Mức độ rủi ro',
  ]);
  styleHeaderRow(debtHeader);
  for (const d of debt.dealers) {
    const r = wsDebt.addRow([
      d.ma_dai_ly,
      d.ten_dai_ly,
      d.khu_vuc ?? '',
      d.han_muc,
      d.cong_no_hien_tai,
      d.cong_no_tam_tinh,
      d.han_muc_con_lai,
      d.ty_le_su_dung,
      d.risk_level,
    ]);
    r.getCell(4).numFmt = '#,##0';
    r.getCell(5).numFmt = '#,##0';
    r.getCell(6).numFmt = '#,##0';
    r.getCell(7).numFmt = '#,##0';
    r.getCell(8).numFmt = '0.00';
  }
  autoFitColumns(wsDebt);

  const raw = await workbook.xlsx.writeBuffer();
  return Buffer.from(raw);
}
