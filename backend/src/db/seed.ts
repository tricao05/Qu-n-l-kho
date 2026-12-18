import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql, { ResultSetHeader } from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatDateTime(d: Date): string {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

async function seed() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || 'kinetic_erp',
    charset: 'utf8mb4',
  });

  try {
    await conn.beginTransaction();

    // Clear existing data in reverse FK order
    const tables = [
      'nhat_ky',
      'cong_no',
      'thanh_toan',
      'ct_tra_hang',
      'phieu_tra_hang',
      'ct_phieu_xuat',
      'phieu_xuat',
      'ct_don_hang',
      'don_hang',
      'ct_kiem_ke',
      'phieu_kiem_ke',
      'ct_phieu_nhap',
      'phieu_nhap',
      'ton_kho',
      'lo_hang',
      'hang_hoa',
      'kho',
      'nha_cung_cap',
      'nguoi_dung',
      'dai_ly',
      'vai_tro',
    ];
    for (const tbl of tables) {
      await conn.query(`DELETE FROM ${tbl}`);
      await conn.query(`ALTER TABLE ${tbl} AUTO_INCREMENT = 1`);
    }

    // 1. VAI_TRO (6 roles)
    const rolesData = [
      ['QUAN_TRI', 'Quản trị hệ thống', 'Quản lý tài khoản, phân quyền, xem nhật ký, sao lưu & phục hồi dữ liệu'],
      ['THU_KHO', 'Thủ kho', 'Quản lý hàng hóa & NCC, duyệt phiếu nhập, kiểm kê, xuất kho FEFO, cảnh báo cận hạn'],
      ['NHAN_VIEN_KHO', 'Nhân viên kho', 'Tạo phiếu nhập, xác nhận giao hàng, tiếp nhận hàng trả'],
      ['KE_TOAN', 'Kế toán công nợ', 'Quản lý đại lý, điều chỉnh công nợ hàng trả, ghi nhận thanh toán, báo cáo công nợ'],
      ['TRUONG_PHONG_KD', 'Trưởng phòng kinh doanh', 'Duyệt/từ chối/hủy đơn, thiết lập hạn mức, báo cáo doanh số & tồn kho'],
      ['DAI_LY', 'Đại lý', 'Đặt đơn hàng, hủy đơn trước khi giao, tra cứu đơn hàng, tồn kho và công nợ của mình'],
    ];
    const roleIdMap: Record<string, number> = {};
    for (const [code, name, desc] of rolesData) {
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO vai_tro (ma_vai_tro, ten_vai_tro, mo_ta) VALUES (?, ?, ?)`,
        [code, name, desc],
      );
      roleIdMap[code] = res.insertId;
    }

    // 2. KHO (3 warehouses)
    const warehousesData = [
      ['KHO-HN', 'Kho Hà Nội', 'KCN Quang Minh, Mê Linh, Hà Nội', 'Miền Bắc'],
      ['KHO-DN', 'Kho Đà Nẵng', 'KCN Hòa Khánh, Liên Chiểu, Đà Nẵng', 'Miền Trung'],
      ['KHO-HCM', 'Kho TP.HCM', 'KCN Tân Bình, TP. Hồ Chí Minh', 'Miền Nam'],
    ];
    const khoIdMap: Record<string, number> = {};
    for (const [code, name, addr, region] of warehousesData) {
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO kho (ma_kho, ten_kho, dia_chi, khu_vuc) VALUES (?, ?, ?, ?)`,
        [code, name, addr, region],
      );
      khoIdMap[code] = res.insertId;
    }

    // 3. DAI_LY (15 dealers)
    const dealersData: Array<{
      code: string;
      name: string;
      addr: string;
      region: string;
      phone: string;
      email: string;
      contact: string;
      limit: number;
      debt: number;
      pendingDebt: number;
    }> = [
      {
        code: 'DL-042',
        name: 'Đại lý Minh Phát',
        addr: '128 Giải Phóng, Hoàng Mai, Hà Nội',
        region: 'Miền Bắc',
        phone: '0904200042',
        email: 'minhphat.dl042@gmail.com',
        contact: 'Nguyễn Minh Phát',
        limit: 300000000,
        debt: 112000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-098',
        name: 'Đại lý Hoàng Gia',
        addr: '45 Nguyễn Văn Linh, Hải Châu, Đà Nẵng',
        region: 'Miền Trung',
        phone: '0905098098',
        email: 'hoanggia.dl098@gmail.com',
        contact: 'Trần Hoàng Gia',
        limit: 200000000,
        debt: 190000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-179',
        name: 'Đại lý Phú Quý',
        addr: '312 Cộng Hòa, Tân Bình, TP.HCM',
        region: 'Miền Nam',
        phone: '0903179179',
        email: 'phuquy.dl179@gmail.com',
        contact: 'Lê Phú Quý',
        limit: 350000000,
        debt: 95000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-001',
        name: 'NPP An Khang',
        addr: '22 Trần Duy Hưng, Cầu Giấy, Hà Nội',
        region: 'Miền Bắc',
        phone: '0912000001',
        email: 'ankhang.dl001@gmail.com',
        contact: 'Phạm An Khang',
        limit: 400000000,
        debt: 145000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-005',
        name: 'Siêu thị Thành Đạt',
        addr: '89 Lê Lợi, Ngô Quyền, Hải Phòng',
        region: 'Miền Bắc',
        phone: '0912000005',
        email: 'thanhdat.dl005@gmail.com',
        contact: 'Vũ Thành Đạt',
        limit: 250000000,
        debt: 80000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-011',
        name: 'Đại lý Bách Hóa Xanh Miền Bắc',
        addr: '15 Nguyễn Trãi, Thanh Xuân, Hà Nội',
        region: 'Miền Bắc',
        phone: '0912000011',
        email: 'bhxmb.dl011@gmail.com',
        contact: 'Hoàng Thu Trang',
        limit: 500000000,
        debt: 210000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-018',
        name: 'Cửa hàng Tiện Lợi Ánh Dương',
        addr: '64 Hùng Vương, TP. Huế',
        region: 'Miền Trung',
        phone: '0912000018',
        email: 'anhduong.dl018@gmail.com',
        contact: 'Đặng Ánh Dương',
        limit: 180000000,
        debt: 52000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-024',
        name: 'Đại lý Sông Hàn',
        addr: '198 Ngô Quyền, Sơn Trà, Đà Nẵng',
        region: 'Miền Trung',
        phone: '0912000024',
        email: 'songhan.dl024@gmail.com',
        contact: 'Phan Quốc Bảo',
        limit: 220000000,
        debt: 68000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-033',
        name: 'Đại lý Đại Đồng',
        addr: '72 Quang Trung, TP. Quy Nhơn',
        region: 'Miền Trung',
        phone: '0912000033',
        email: 'daidong.dl033@gmail.com',
        contact: 'Ngô Đại Đồng',
        limit: 150000000,
        debt: 35000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-056',
        name: 'NPP Thịnh Vượng',
        addr: '410 Kha Vạn Cân, Thủ Đức, TP.HCM',
        region: 'Miền Nam',
        phone: '0912000056',
        email: 'thinhvuong.dl056@gmail.com',
        contact: 'Bùi Thịnh Vượng',
        limit: 450000000,
        debt: 160000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-067',
        name: 'Đại lý Gia Hưng',
        addr: '19 Cách Mạng Tháng 8, Quận 3, TP.HCM',
        region: 'Miền Nam',
        phone: '0912000067',
        email: 'giahung.dl067@gmail.com',
        contact: 'Tô Gia Hưng',
        limit: 280000000,
        debt: 92000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-074',
        name: 'Chuỗi MiniMart Cửu Long',
        addr: '55 Đường 30/4, Ninh Kiều, Cần Thơ',
        region: 'Miền Nam',
        phone: '0912000074',
        email: 'cuulong.dl074@gmail.com',
        contact: 'Huỳnh Tấn Phát',
        limit: 320000000,
        debt: 74000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-088',
        name: 'Đại lý Hải Đăng',
        addr: '101 Lê Hồng Phong, TP. Nha Trang',
        region: 'Miền Trung',
        phone: '0912000088',
        email: 'haidang.dl088@gmail.com',
        contact: 'Mai Hải Đăng',
        limit: 200000000,
        debt: 48000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-105',
        name: 'Đại lý Kim Long',
        addr: '234 Nguyễn Ái Quốc, Biên Hòa, Đồng Nai',
        region: 'Miền Nam',
        phone: '0912000105',
        email: 'kimlong.dl105@gmail.com',
        contact: 'Lý Kim Long',
        limit: 260000000,
        debt: 61000000,
        pendingDebt: 0,
      },
      {
        code: 'DL-112',
        name: 'NPP Sao Việt',
        addr: '77 Hoàng Quốc Việt, Bắc Từ Liêm, Hà Nội',
        region: 'Miền Bắc',
        phone: '0912000112',
        email: 'saoviet.dl112@gmail.com',
        contact: 'Đinh Sao Việt',
        limit: 300000000,
        debt: 87000000,
        pendingDebt: 0,
      },
    ];

    const dealerIdMap: Record<string, number> = {};
    for (const d of dealersData) {
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO dai_ly (ma_dai_ly, ten_dai_ly, dia_chi, khu_vuc, so_dien_thoai, email, nguoi_lien_he, han_muc, cong_no_hien_tai, cong_no_tam_tinh)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          d.code,
          d.name,
          d.addr,
          d.region,
          d.phone,
          d.email,
          d.contact,
          d.limit,
          d.debt,
          d.pendingDebt,
        ],
      );
      dealerIdMap[d.code] = res.insertId;
    }

    // 4. NGUOI_DUNG (7 demo users, password Kinetic@2026)
    const passwordHash = await bcrypt.hash('Kinetic@2026', 10);
    const usersData: Array<[string, string, string, string | null, string]> = [
      ['Nguyễn Quản Trị', 'admin@kinetic-erp.vn', 'QUAN_TRI', null, '0901000001'],
      ['Trần Thủ Kho', 'thukho@kinetic-erp.vn', 'THU_KHO', null, '0901000002'],
      ['Lê Nhân Viên Kho', 'nvkho@kinetic-erp.vn', 'NHAN_VIEN_KHO', null, '0901000003'],
      ['Phạm Kế Toán', 'ketoan@kinetic-erp.vn', 'KE_TOAN', null, '0901000004'],
      ['Hoàng Trưởng Phòng KD', 'tpkd@kinetic-erp.vn', 'TRUONG_PHONG_KD', null, '0901000005'],
      ['Nguyễn Minh Phát (DL-042)', 'daily.minhphat@kinetic-erp.vn', 'DAI_LY', 'DL-042', '0904200042'],
      ['Trần Hoàng Gia (DL-098)', 'daily.hoanggia@kinetic-erp.vn', 'DAI_LY', 'DL-098', '0905098098'],
    ];

    const userIdMap: Record<string, number> = {};
    for (const [name, email, roleCode, dealerCode, phone] of usersData) {
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO nguoi_dung (ho_ten, email, mat_khau_hash, so_dien_thoai, vai_tro_id, dai_ly_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          name,
          email,
          passwordHash,
          phone,
          roleIdMap[roleCode],
          dealerCode ? dealerIdMap[dealerCode] : null,
        ],
      );
      userIdMap[email] = res.insertId;
    }

    // 5. NHA_CUNG_CAP (8 FMCG suppliers)
    const suppliersData = [
      ['NCC-VNM', 'Công ty CP Sữa Việt Nam (Vinamilk)', '10 Tân Trào, Quận 7, TP.HCM', '02854155555', 'sales@vinamilk.com.vn', 'Trần Thị Lan'],
      ['NCC-MSN', 'Công ty CP Hàng tiêu dùng Masan', '23 Lê Duẩn, Quận 1, TP.HCM', '02862555660', 'b2b@masan.vn', 'Nguyễn Văn Hùng'],
      ['NCC-ACE', 'Công ty CP Acecook Việt Nam', 'Lô II-3 KCN Tân Bình, TP.HCM', '02838154064', 'supply@acecook.vn', 'Lê Minh Tuấn'],
      ['NCC-NES', 'Công ty TNHH Nestlé Việt Nam', 'Số 7 KCN Biên Hòa II, Đồng Nai', '02513836601', 'orders@nestle.vn', 'Phạm Ngọc Anh'],
      ['NCC-ULV', 'Công ty TNHH Quốc tế Unilever VN', '156 Nguyễn Lương Bằng, Q7, TP.HCM', '02854135686', 'dist@unilever.vn', 'Hoàng Đức Thịnh'],
      ['NCC-CCV', 'Công ty TNHH Nước giải khát Coca-Cola VN', '485 Xa Lộ Hà Nội, Thủ Đức, TP.HCM', '02838961000', 'partner@coca-cola.vn', 'Đỗ Quốc Khánh'],
      ['NCC-THM', 'Công ty CP Chuỗi Thực phẩm TH', 'KCN Nghĩa Đàn, Nghệ An', '02383622288', 'b2b@thmilk.vn', 'Vũ Thị Mai'],
      ['NCC-KDC', 'Công ty CP Mondelez Kinh Đô VN', '138-142 Hai Bà Trưng, Q1, TP.HCM', '02838270838', 'trade@kinhdo.vn', 'Bùi Quang Huy'],
    ];
    const supplierIdMap: Record<string, number> = {};
    for (const [code, name, addr, phone, email, contact] of suppliersData) {
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO nha_cung_cap (ma_ncc, ten_ncc, dia_chi, so_dien_thoai, email, nguoi_lien_he)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [code, name, addr, phone, email, contact],
      );
      supplierIdMap[code] = res.insertId;
    }

    // 6. HANG_HOA (40 FMCG SKUs)
    const productsData: Array<[string, string, string, string, number, number, string, number]> = [
      ['SKU-VNM-001', 'Sữa tươi tiệt trùng Vinamilk 100% Có đường (Thùng 48x180ml)', 'Sữa & Đồ uống', 'Thùng', 310000, 355000, 'NCC-VNM', 40],
      ['SKU-VNM-002', 'Sữa tươi tiệt trùng Vinamilk Ít đường (Thùng 48x180ml)', 'Sữa & Đồ uống', 'Thùng', 310000, 355000, 'NCC-VNM', 30],
      ['SKU-VNM-003', 'Sữa đặc Ông Thọ Đỏ hộp 380g (Thùng 48 lon)', 'Sữa & Đồ uống', 'Thùng', 980000, 1120000, 'NCC-VNM', 25],
      ['SKU-VNM-004', 'Sữa chua ăn Vinamilk Có đường (Thùng 48x100g)', 'Sữa & Đồ uống', 'Thùng', 215000, 250000, 'NCC-VNM', 35],
      ['SKU-VNM-005', 'Sữa đậu nành Vinamilk GoldSoy (Thùng 36x200ml)', 'Sữa & Đồ uống', 'Thùng', 195000, 228000, 'NCC-VNM', 30],
      ['SKU-THM-001', 'Sữa tươi sạch TH true MILK 1L (Thùng 12 hộp)', 'Sữa & Đồ uống', 'Thùng', 360000, 415000, 'NCC-THM', 35],
      ['SKU-THM-002', 'Sữa chua uống TH true YOGURT Dâu (Thùng 48x180ml)', 'Sữa & Đồ uống', 'Thùng', 340000, 392000, 'NCC-THM', 25],
      ['SKU-THM-003', 'Nước tinh khiết TH true WATER 500ml (Thùng 24 chai)', 'Sữa & Đồ uống', 'Thùng', 78000, 95000, 'NCC-THM', 60],
      ['SKU-THM-004', 'Trà xanh tự nhiên TH true TEA (Thùng 24x350ml)', 'Sữa & Đồ uống', 'Thùng', 152000, 180000, 'NCC-THM', 40],
      ['SKU-THM-005', 'Sữa hạt TH true NUT Óc chó (Thùng 36x180ml)', 'Sữa & Đồ uống', 'Thùng', 325000, 378000, 'NCC-THM', 25],

      ['SKU-CCV-001', 'Nước ngọt Coca-Cola Lon 320ml (Thùng 24 lon)', 'Sữa & Đồ uống', 'Thùng', 175000, 205000, 'NCC-CCV', 80],
      ['SKU-CCV-002', 'Nước ngọt Sprite Chanh Lon 320ml (Thùng 24 lon)', 'Sữa & Đồ uống', 'Thùng', 168000, 198000, 'NCC-CCV', 50],
      ['SKU-CCV-003', 'Nước ngọt Fanta Cam Lon 320ml (Thùng 24 lon)', 'Sữa & Đồ uống', 'Thùng', 168000, 198000, 'NCC-CCV', 50],
      ['SKU-CCV-004', 'Nước tăng lực Aquarius 390ml (Thùng 24 chai)', 'Sữa & Đồ uống', 'Thùng', 162000, 190000, 'NCC-CCV', 40],
      ['SKU-CCV-005', 'Nước cam ép Minute Maid Teppy (Thùng 24x327ml)', 'Sữa & Đồ uống', 'Thùng', 182000, 212000, 'NCC-CCV', 35],

      ['SKU-ACE-001', 'Mì Hảo Hảo Tôm Chua Cay 75g (Thùng 30 gói)', 'Mì & Thực phẩm khô', 'Thùng', 102000, 122000, 'NCC-ACE', 100],
      ['SKU-ACE-002', 'Mì Hảo Hảo Gà Vàng 75g (Thùng 30 gói)', 'Mì & Thực phẩm khô', 'Thùng', 102000, 122000, 'NCC-ACE', 60],
      ['SKU-ACE-003', 'Phở Đệ Nhất Bò 65g (Thùng 30 gói)', 'Mì & Thực phẩm khô', 'Thùng', 185000, 218000, 'NCC-ACE', 40],
      ['SKU-ACE-004', 'Hủ tiếu Nhịp Sống Nam Vang (Thùng 30 gói)', 'Mì & Thực phẩm khô', 'Thùng', 178000, 210000, 'NCC-ACE', 35],
      ['SKU-ACE-005', 'Mì ly Modern Lẩu Thái Tôm (Thùng 24 ly)', 'Mì & Thực phẩm khô', 'Thùng', 158000, 188000, 'NCC-ACE', 45],

      ['SKU-MSN-001', 'Nước mắm Nam Ngư 750ml (Thùng 18 chai)', 'Gia vị & Dầu ăn', 'Thùng', 690000, 795000, 'NCC-MSN', 40],
      ['SKU-MSN-002', 'Nước tương Tam Thái Tử Nhất Ca 500ml (Thùng 24 chai)', 'Gia vị & Dầu ăn', 'Thùng', 330000, 385000, 'NCC-MSN', 45],
      ['SKU-MSN-003', 'Tương ớt Chinsu 250g (Thùng 24 chai)', 'Gia vị & Dầu ăn', 'Thùng', 255000, 298000, 'NCC-MSN', 50],
      ['SKU-MSN-004', 'Hạt nêm Chinsu Ngọt Tôm Thịt 400g (Thùng 20 gói)', 'Gia vị & Dầu ăn', 'Thùng', 560000, 645000, 'NCC-MSN', 30],
      ['SKU-MSN-005', 'Mì Omachi Xốt Bò Hầm 80g (Thùng 30 gói)', 'Mì & Thực phẩm khô', 'Thùng', 210000, 248000, 'NCC-MSN', 60],

      ['SKU-NES-001', 'Cà phê hòa tan Nescafé 3in1 Đậm Đà (Thùng 24 hộp)', 'Sữa & Đồ uống', 'Thùng', 840000, 960000, 'NCC-NES', 30],
      ['SKU-NES-002', 'Thức uống lúa mạch Milo 180ml (Thùng 48 hộp)', 'Sữa & Đồ uống', 'Thùng', 335000, 388000, 'NCC-NES', 45],
      ['SKU-NES-003', 'Nước tương Maggi Đậu Nành 700ml (Thùng 12 chai)', 'Gia vị & Dầu ăn', 'Thùng', 295000, 342000, 'NCC-NES', 30],
      ['SKU-NES-004', 'Hạt nêm Maggi Nấm Hương 450g (Thùng 20 gói)', 'Gia vị & Dầu ăn', 'Thùng', 610000, 705000, 'NCC-NES', 25],
      ['SKU-NES-005', 'Ngũ cốc ăn sáng Koko Krunch 170g (Thùng 16 hộp)', 'Bánh kẹo & Ngũ cốc', 'Thùng', 520000, 600000, 'NCC-NES', 20],

      ['SKU-KDC-001', 'Bánh Oreo Vani 120g (Thùng 24 gói)', 'Bánh kẹo & Ngũ cốc', 'Thùng', 360000, 420000, 'NCC-KDC', 35],
      ['SKU-KDC-002', 'Bánh quy Cosy Marie 336g (Thùng 12 gói)', 'Bánh kẹo & Ngũ cốc', 'Thùng', 410000, 475000, 'NCC-KDC', 30],
      ['SKU-KDC-003', 'Bánh bông lan Solite Bơ Sữa (Thùng 16 hộp)', 'Bánh kẹo & Ngũ cốc', 'Thùng', 490000, 565000, 'NCC-KDC', 25],
      ['SKU-KDC-004', 'Bánh AFC Dinh dưỡng Lúa mì 200g (Thùng 20 hộp)', 'Bánh kẹo & Ngũ cốc', 'Thùng', 430000, 498000, 'NCC-KDC', 30],
      ['SKU-KDC-005', 'Kẹo Halls Thanh Bạc Hà (Thùng 24 lốc)', 'Bánh kẹo & Ngũ cốc', 'Thùng', 620000, 715000, 'NCC-KDC', 20],

      ['SKU-ULV-001', 'Bột giặt OMO Matic Cửa trên 3.8kg (Thùng 4 túi)', 'Hóa mỹ phẩm', 'Thùng', 680000, 785000, 'NCC-ULV', 35],
      ['SKU-ULV-002', 'Nước xả vải Comfort Một lần xả 3.2L (Thùng 4 can)', 'Hóa mỹ phẩm', 'Thùng', 740000, 850000, 'NCC-ULV', 30],
      ['SKU-ULV-003', 'Nước rửa chén Sunlight Chanh 3.6kg (Thùng 4 can)', 'Hóa mỹ phẩm', 'Thùng', 385000, 445000, 'NCC-ULV', 40],
      ['SKU-ULV-004', 'Dầu gội Clear Bạc Hà 630g (Thùng 12 chai)', 'Hóa mỹ phẩm', 'Thùng', 1560000, 1790000, 'NCC-ULV', 20],
      ['SKU-ULV-005', 'Kem đánh răng P/S Bảo vệ 123 230g (Thùng 36 tuýp)', 'Hóa mỹ phẩm', 'Thùng', 980000, 1125000, 'NCC-ULV', 30],
    ];

    const productIdMap: Record<string, { id: number; gia_nhap: number; don_gia_ban: number }> = {};
    for (const [code, name, cat, unit, cost, price, nccCode, minStock] of productsData) {
      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO hang_hoa (ma_hang, ten_hang, nhom_hang, don_vi_tinh, gia_nhap, don_gia_ban, nha_cung_cap_id, nguong_ton_toi_thieu)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [code, name, cat, unit, cost, price, supplierIdMap[nccCode], minStock],
      );
      productIdMap[code] = { id: res.insertId, gia_nhap: cost, don_gia_ban: price };
    }

    // 7. LO_HANG & TON_KHO (~66 lots across 3 warehouses, including <=12d and <=25d expiry + multi-lot FEFO split SKUs)
    const today = new Date();
    const lotsSpec: Array<{
      maLo: string;
      sku: string;
      daysAgoImport: number;
      daysToExpire: number;
      initialQty: number;
      stockByKho: Array<[string, number, number]>; // [khoCode, khaDung, loi]
    }> = [
      // Multi-lot FEFO split SKUs + near-expiry batches (<=12d and <=25d)
      {
        maLo: 'LOT-VNM001-A',
        sku: 'SKU-VNM-001',
        daysAgoImport: 150,
        daysToExpire: 8, // <= 12d!
        initialQty: 120,
        stockByKho: [
          ['KHO-HN', 25, 2],
          ['KHO-DN', 15, 0],
        ],
      },
      {
        maLo: 'LOT-VNM001-B',
        sku: 'SKU-VNM-001',
        daysAgoImport: 90,
        daysToExpire: 22, // <= 25d!
        initialQty: 200,
        stockByKho: [
          ['KHO-HN', 60, 0],
          ['KHO-HCM', 45, 1],
        ],
      },
      {
        maLo: 'LOT-VNM001-C',
        sku: 'SKU-VNM-001',
        daysAgoImport: 20,
        daysToExpire: 140,
        initialQty: 360,
        stockByKho: [
          ['KHO-HN', 180, 3],
          ['KHO-DN', 90, 0],
          ['KHO-HCM', 90, 0],
        ],
      },
      {
        maLo: 'LOT-VNM004-A',
        sku: 'SKU-VNM-004',
        daysAgoImport: 35,
        daysToExpire: 6, // <= 12d!
        initialQty: 90,
        stockByKho: [
          ['KHO-HN', 30, 3],
          ['KHO-HCM', 18, 0],
        ],
      },
      {
        maLo: 'LOT-VNM004-B',
        sku: 'SKU-VNM-004',
        daysAgoImport: 10,
        daysToExpire: 40,
        initialQty: 200,
        stockByKho: [
          ['KHO-HN', 95, 0],
          ['KHO-DN', 50, 0],
          ['KHO-HCM', 55, 0],
        ],
      },
      {
        maLo: 'LOT-ACE001-A',
        sku: 'SKU-ACE-001',
        daysAgoImport: 165,
        daysToExpire: 11, // <= 12d!
        initialQty: 180,
        stockByKho: [
          ['KHO-HN', 40, 0],
          ['KHO-DN', 25, 1],
        ],
      },
      {
        maLo: 'LOT-ACE001-B',
        sku: 'SKU-ACE-001',
        daysAgoImport: 110,
        daysToExpire: 24, // <= 25d!
        initialQty: 250,
        stockByKho: [
          ['KHO-HN', 75, 0],
          ['KHO-HCM', 80, 0],
        ],
      },
      {
        maLo: 'LOT-ACE001-C',
        sku: 'SKU-ACE-001',
        daysAgoImport: 15,
        daysToExpire: 160,
        initialQty: 450,
        stockByKho: [
          ['KHO-HN', 200, 0],
          ['KHO-DN', 120, 0],
          ['KHO-HCM', 130, 0],
        ],
      },
      {
        maLo: 'LOT-THM001-A',
        sku: 'SKU-THM-001',
        daysAgoImport: 140,
        daysToExpire: 19, // <= 25d!
        initialQty: 140,
        stockByKho: [
          ['KHO-HN', 42, 0],
          ['KHO-DN', 28, 0],
        ],
      },
      {
        maLo: 'LOT-THM001-B',
        sku: 'SKU-THM-001',
        daysAgoImport: 25,
        daysToExpire: 150,
        initialQty: 280,
        stockByKho: [
          ['KHO-HN', 110, 0],
          ['KHO-DN', 70, 0],
          ['KHO-HCM', 100, 0],
        ],
      },
      {
        maLo: 'LOT-CCV001-A',
        sku: 'SKU-CCV-001',
        daysAgoImport: 180,
        daysToExpire: 10, // <= 12d!
        initialQty: 150,
        stockByKho: [
          ['KHO-HCM', 50, 2],
        ],
      },
      {
        maLo: 'LOT-CCV001-B',
        sku: 'SKU-CCV-001',
        daysAgoImport: 30,
        daysToExpire: 220,
        initialQty: 500,
        stockByKho: [
          ['KHO-HN', 180, 0],
          ['KHO-DN', 140, 0],
          ['KHO-HCM', 180, 0],
        ],
      },
      {
        maLo: 'LOT-NES002-A',
        sku: 'SKU-NES-002',
        daysAgoImport: 130,
        daysToExpire: 21, // <= 25d!
        initialQty: 120,
        stockByKho: [
          ['KHO-HN', 35, 0],
          ['KHO-HCM', 40, 0],
        ],
      },
      {
        maLo: 'LOT-NES002-B',
        sku: 'SKU-NES-002',
        daysAgoImport: 18,
        daysToExpire: 190,
        initialQty: 260,
        stockByKho: [
          ['KHO-HN', 100, 0],
          ['KHO-DN', 60, 0],
          ['KHO-HCM', 100, 0],
        ],
      },
      {
        maLo: 'LOT-KDC003-A',
        sku: 'SKU-KDC-003',
        daysAgoImport: 80,
        daysToExpire: 9, // <= 12d!
        initialQty: 90,
        stockByKho: [
          ['KHO-DN', 22, 1],
          ['KHO-HCM', 18, 0],
        ],
      },
      {
        maLo: 'LOT-KDC003-B',
        sku: 'SKU-KDC-003',
        daysAgoImport: 12,
        daysToExpire: 110,
        initialQty: 180,
        stockByKho: [
          ['KHO-HN', 70, 0],
          ['KHO-DN', 50, 0],
          ['KHO-HCM', 60, 0],
        ],
      },
    ];

    // Add 50 more lots covering all remaining SKUs across 3 warehouses (total ~66 lots!)
    const remainingSkus = productsData
      .map((p) => p[0])
      .filter((sku) => !['SKU-VNM-001', 'SKU-VNM-004', 'SKU-ACE-001', 'SKU-THM-001', 'SKU-CCV-001', 'SKU-NES-002', 'SKU-KDC-003'].includes(sku));

    let extraIdx = 1;
    for (const sku of remainingSkus) {
      // Primary lot across 3 warehouses
      lotsSpec.push({
        maLo: `LOT-${sku.replace('SKU-', '')}-01`,
        sku,
        daysAgoImport: 40 + (extraIdx % 30),
        daysToExpire: 120 + (extraIdx * 7) % 180,
        initialQty: 240,
        stockByKho: [
          ['KHO-HN', 90 + (extraIdx % 25), 0],
          ['KHO-DN', 60 + (extraIdx % 15), 0],
          ['KHO-HCM', 85 + (extraIdx % 20), 0],
        ],
      });
      // Secondary lot for ~half the SKUs to reach ~66 lots
      if (extraIdx % 2 === 1) {
        lotsSpec.push({
          maLo: `LOT-${sku.replace('SKU-', '')}-02`,
          sku,
          daysAgoImport: 10 + (extraIdx % 12),
          daysToExpire: 250 + (extraIdx * 5) % 150,
          initialQty: 160,
          stockByKho: [
            ['KHO-HN', 65, 0],
            ['KHO-HCM', 75, 0],
          ],
        });
      }
      extraIdx++;
    }

    const lotIdMap: Record<string, number> = {};
    for (const lot of lotsSpec) {
      const prod = productIdMap[lot.sku];
      const importDate = addDays(today, -lot.daysAgoImport);
      const mfgDate = addDays(importDate, -14);
      const expDate = addDays(today, lot.daysToExpire);

      const [res] = await conn.query<ResultSetHeader>(
        `INSERT INTO lo_hang (ma_lo, hang_hoa_id, ngay_san_xuat, ngay_nhap, han_su_dung, gia_von, so_luong_ban_dau)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          lot.maLo,
          prod.id,
          formatDate(mfgDate),
          formatDate(importDate),
          formatDate(expDate),
          prod.gia_nhap,
          lot.initialQty,
        ],
      );
      lotIdMap[lot.maLo] = res.insertId;

      for (const [khoCode, qtyAvail, qtyErr] of lot.stockByKho) {
        await conn.query(
          `INSERT INTO ton_kho (kho_id, lo_hang_id, so_luong_kha_dung, so_luong_loi)
           VALUES (?, ?, ?, ?)`,
          [khoIdMap[khoCode], res.insertId, qtyAvail, qtyErr],
        );
      }
    }

    const adminId = userIdMap['admin@kinetic-erp.vn'];
    const thukhoId = userIdMap['thukho@kinetic-erp.vn'];
    const nvkhoId = userIdMap['nvkho@kinetic-erp.vn'];
    const ketoanId = userIdMap['ketoan@kinetic-erp.vn'];
    const tpkdId = userIdMap['tpkd@kinetic-erp.vn'];
    const minhphatUserId = userIdMap['daily.minhphat@kinetic-erp.vn'];
    const hoanggiaUserId = userIdMap['daily.hoanggia@kinetic-erp.vn'];

    // 8. PHIEU_NHAP & CT_PHIEU_NHAP
    const [pn1] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_nhap (ma_phieu, kho_id, nha_cung_cap_id, nguoi_tao_id, nguoi_duyet_id, ngay_nhap, ngay_duyet, tong_tien, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DA_DUYET', ?)`,
      [
        'PN-2026-0001',
        khoIdMap['KHO-HN'],
        supplierIdMap['NCC-VNM'],
        nvkhoId,
        thukhoId,
        formatDateTime(addDays(today, -20)),
        formatDateTime(addDays(today, -20)),
        360 * 310000,
        'Nhập định kỳ sữa tươi Vinamilk tháng 12',
      ],
    );
    await conn.query(
      `INSERT INTO ct_phieu_nhap (phieu_nhap_id, hang_hoa_id, ma_lo, ngay_san_xuat, han_su_dung, so_luong, don_gia_nhap, thanh_tien, lo_hang_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pn1.insertId,
        productIdMap['SKU-VNM-001'].id,
        'LOT-VNM001-C',
        formatDate(addDays(today, -34)),
        formatDate(addDays(today, 140)),
        360,
        310000,
        360 * 310000,
        lotIdMap['LOT-VNM001-C'],
      ],
    );

    // Pending inbound for UC12 approval demo
    const [pn2] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_nhap (ma_phieu, kho_id, nha_cung_cap_id, nguoi_tao_id, ngay_nhap, tong_tien, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?, 'CHO_DUYET', ?)`,
      [
        'PN-2026-0002',
        khoIdMap['KHO-HN'],
        supplierIdMap['NCC-ACE'],
        nvkhoId,
        formatDateTime(addDays(today, -1)),
        150 * 102000 + 80 * 185000,
        'Lô mì Hảo Hảo & Phở Đệ Nhất mới về kho Hà Nội',
      ],
    );
    await conn.query(
      `INSERT INTO ct_phieu_nhap (phieu_nhap_id, hang_hoa_id, ma_lo, ngay_san_xuat, han_su_dung, so_luong, don_gia_nhap, thanh_tien)
       VALUES
       (?, ?, ?, ?, ?, ?, ?, ?),
       (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pn2.insertId,
        productIdMap['SKU-ACE-001'].id,
        'LOT-ACE001-NEW1',
        formatDate(addDays(today, -5)),
        formatDate(addDays(today, 210)),
        150,
        102000,
        150 * 102000,
        pn2.insertId,
        productIdMap['SKU-ACE-003'].id,
        'LOT-ACE003-NEW1',
        formatDate(addDays(today, -5)),
        formatDate(addDays(today, 210)),
        80,
        185000,
        80 * 185000,
      ],
    );

    const [pn3] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_nhap (ma_phieu, kho_id, nha_cung_cap_id, nguoi_tao_id, nguoi_duyet_id, ngay_nhap, ngay_duyet, tong_tien, trang_thai, ghi_chu, ly_do_tu_choi)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'TU_CHOI', ?, ?)`,
      [
        'PN-2026-0003',
        khoIdMap['KHO-DN'],
        supplierIdMap['NCC-KDC'],
        nvkhoId,
        thukhoId,
        formatDateTime(addDays(today, -7)),
        formatDateTime(addDays(today, -7)),
        50 * 490000,
        'Nhập bổ sung bánh Solite',
        'Bao bì thùng carton bị ẩm ướt khi kiểm tra đầu vào',
      ],
    );
    await conn.query(
      `INSERT INTO ct_phieu_nhap (phieu_nhap_id, hang_hoa_id, ma_lo, ngay_san_xuat, han_su_dung, so_luong, don_gia_nhap, thanh_tien)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        pn3.insertId,
        productIdMap['SKU-KDC-003'].id,
        'LOT-KDC003-REJ',
        formatDate(addDays(today, -15)),
        formatDate(addDays(today, 120)),
        50,
        490000,
        50 * 490000,
      ],
    );

    // 9. PHIEU_KIEM_KE & CT_KIEM_KE
    const [pkk1] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_kiem_ke (ma_phieu, kho_id, nguoi_tao_id, nguoi_duyet_id, ngay_kiem_ke, ngay_duyet, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?, 'DA_DUYET', ?)`,
      [
        'KK-2026-0001',
        khoIdMap['KHO-HN'],
        nvkhoId,
        thukhoId,
        formatDateTime(addDays(today, -10)),
        formatDateTime(addDays(today, -10)),
        'Kiểm kê định kỳ nhóm sữa đầu tháng',
      ],
    );
    await conn.query(
      `INSERT INTO ct_kiem_ke (phieu_kiem_ke_id, lo_hang_id, so_luong_he_thong, so_luong_thuc_te, chenh_lech, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [pkk1.insertId, lotIdMap['LOT-VNM001-A'], 26, 25, -1, 'Thất thoát 1 thùng rách bao bì'],
    );

    const [pkk2] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_kiem_ke (ma_phieu, kho_id, nguoi_tao_id, ngay_kiem_ke, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, 'CHO_DUYET', ?)`,
      [
        'KK-2026-0002',
        khoIdMap['KHO-HCM'],
        nvkhoId,
        formatDateTime(addDays(today, -1)),
        'Kiểm kê chéo lô nước ngọt & mì tại Kho TP.HCM',
      ],
    );
    await conn.query(
      `INSERT INTO ct_kiem_ke (phieu_kiem_ke_id, lo_hang_id, so_luong_he_thong, so_luong_thuc_te, chenh_lech, ghi_chu)
       VALUES
       (?, ?, ?, ?, ?, ?),
       (?, ?, ?, ?, ?, ?)`,
      [
        pkk2.insertId,
        lotIdMap['LOT-CCV001-A'],
        50,
        48,
        -2,
        '2 thùng lon móp chờ xử lý',
        pkk2.insertId,
        lotIdMap['LOT-ACE001-B'],
        80,
        80,
        0,
        'Khớp tồn hệ thống',
      ],
    );

    // 10. DON_HANG, CT_DON_HANG, PHIEU_XUAT, CT_PHIEU_XUAT, PHIEU_TRA_HANG, CT_TRA_HANG, THANH_TOAN, CONG_NO
    // First: 6 months of historical delivered orders + payments + debt ledger entries.
    // Note: Keep DL-042 cong_no_hien_tai = 112,000,000 (cong_no_tam_tinh = 0)
    // and DL-098 cong_no_hien_tai = 190,000,000 (cong_no_tam_tinh = 0) strictly matching their dai_ly records!

    // Helper to create a delivered order + shipment + debt debit
    async function seedDeliveredOrder(params: {
      maDon: string;
      maPhieuXuat: string;
      maCongNo: string;
      dealerCode: string;
      khoCode: string;
      creatorId: number;
      daysAgo: number;
      items: Array<{ sku: string; maLo: string; qty: number }>;
      runningDebtAfter: number;
    }): Promise<{ donHangId: number; phieuXuatId: number; total: number }> {
      const total = params.items.reduce(
        (sum, it) => sum + it.qty * productIdMap[it.sku].don_gia_ban,
        0,
      );
      const orderDate = formatDateTime(addDays(today, -params.daysAgo));
      const shipDate = formatDateTime(addDays(today, Math.max(0, -params.daysAgo + 1)));
      const deliverDate = formatDateTime(addDays(today, Math.max(0, -params.daysAgo + 2)));

      const [dh] = await conn.query<ResultSetHeader>(
        `INSERT INTO don_hang (ma_don, dai_ly_id, kho_id, nguoi_tao_id, nguoi_duyet_id, ngay_dat, ngay_duyet, tong_tien, trang_thai, ghi_chu)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DA_GIAO', ?)`,
        [
          params.maDon,
          dealerIdMap[params.dealerCode],
          khoIdMap[params.khoCode],
          params.creatorId,
          tpkdId,
          orderDate,
          orderDate,
          total,
          `Đơn hàng định kỳ ${params.dealerCode}`,
        ],
      );

      // Group items by SKU for ct_don_hang
      const skuTotals: Record<string, number> = {};
      for (const it of params.items) {
        skuTotals[it.sku] = (skuTotals[it.sku] || 0) + it.qty;
      }
      for (const [sku, qty] of Object.entries(skuTotals)) {
        const price = productIdMap[sku].don_gia_ban;
        await conn.query(
          `INSERT INTO ct_don_hang (don_hang_id, hang_hoa_id, so_luong, don_gia, thanh_tien)
           VALUES (?, ?, ?, ?, ?)`,
          [dh.insertId, productIdMap[sku].id, qty, price, qty * price],
        );
      }

      const [px] = await conn.query<ResultSetHeader>(
        `INSERT INTO phieu_xuat (ma_phieu, don_hang_id, kho_id, nguoi_tao_id, nguoi_giao_id, ngay_xuat, ngay_giao, trang_thai, ghi_chu)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'DA_GIAO', ?)`,
        [
          params.maPhieuXuat,
          dh.insertId,
          khoIdMap[params.khoCode],
          thukhoId,
          nvkhoId,
          shipDate,
          deliverDate,
          `Xuất FEFO cho ${params.maDon}`,
        ],
      );

      for (const it of params.items) {
        const price = productIdMap[it.sku].don_gia_ban;
        await conn.query(
          `INSERT INTO ct_phieu_xuat (phieu_xuat_id, hang_hoa_id, lo_hang_id, so_luong, don_gia, thanh_tien)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            px.insertId,
            productIdMap[it.sku].id,
            lotIdMap[it.maLo],
            it.qty,
            price,
            it.qty * price,
          ],
        );
      }

      await conn.query(
        `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, don_hang_id, phieu_xuat_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
         VALUES (?, ?, ?, ?, 'GHI_NO', ?, ?, ?, ?, ?)`,
        [
          params.maCongNo,
          dealerIdMap[params.dealerCode],
          dh.insertId,
          px.insertId,
          total,
          params.runningDebtAfter,
          deliverDate,
          `Ghi nhận công nợ khi giao phiếu xuất ${params.maPhieuXuat}`,
          nvkhoId,
        ],
      );

      return { donHangId: dh.insertId, phieuXuatId: px.insertId, total };
    }

    // Seed 6 months of transactions for DL-042 ending at exactly 112,000,000 VND
    // M-5: +100M order, -60M payment -> 40M
    // M-4: +90M order, -70M payment -> 60M
    // M-3: +120M order, -100M payment -> 80M
    // M-2: +80M order, -50M payment -> 110M
    // M-1: +112M order, -110M payment -> 112M
    // Let's seed realistic delivered orders + payments matching exact totals!
    await seedDeliveredOrder({
      maDon: 'DH-2026-0001',
      maPhieuXuat: 'PX-2026-0001',
      maCongNo: 'CN-2026-0001',
      dealerCode: 'DL-042',
      khoCode: 'KHO-HN',
      creatorId: minhphatUserId,
      daysAgo: 155,
      items: [
        { sku: 'SKU-VNM-003', maLo: 'LOT-VNM-003-01', qty: 50 }, // 56,000,000
        { sku: 'SKU-NES-001', maLo: 'LOT-NES-001-01', qty: 40 }, // 38,400,000
      ],
      runningDebtAfter: 94400000,
    });
    const [tt1] = await conn.query<ResultSetHeader>(
      `INSERT INTO thanh_toan (ma_thanh_toan, dai_ly_id, nguoi_tao_id, so_tien, hinh_thuc, so_tham_chieu, ngay_thanh_toan, ghi_chu)
       VALUES (?, ?, ?, ?, 'CHUYEN_KHOAN', ?, ?, ?)`,
      ['TT-2026-0001', dealerIdMap['DL-042'], ketoanId, 70000000, 'VCB-20260715-001', formatDateTime(addDays(today, -140)), 'Thanh toán đợt 1'],
    );
    await conn.query(
      `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, thanh_toan_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
       VALUES (?, ?, ?, 'THANH_TOAN', ?, ?, ?, ?, ?)`,
      ['CN-2026-0002', dealerIdMap['DL-042'], tt1.insertId, 70000000, 24400000, formatDateTime(addDays(today, -140)), 'Thu tiền chuyển khoản TT-2026-0001', ketoanId],
    );

    await seedDeliveredOrder({
      maDon: 'DH-2026-0002',
      maPhieuXuat: 'PX-2026-0002',
      maCongNo: 'CN-2026-0003',
      dealerCode: 'DL-042',
      khoCode: 'KHO-HN',
      creatorId: minhphatUserId,
      daysAgo: 120,
      items: [
        { sku: 'SKU-MSN-001', maLo: 'LOT-MSN-001-01', qty: 60 }, // 47,700,000
        { sku: 'SKU-VNM-001', maLo: 'LOT-VNM001-C', qty: 100 }, // 35,500,000
      ],
      runningDebtAfter: 107600000,
    });
    const [tt2] = await conn.query<ResultSetHeader>(
      `INSERT INTO thanh_toan (ma_thanh_toan, dai_ly_id, nguoi_tao_id, so_tien, hinh_thuc, so_tham_chieu, ngay_thanh_toan, ghi_chu)
       VALUES (?, ?, ?, ?, 'CHUYEN_KHOAN', ?, ?, ?)`,
      ['TT-2026-0002', dealerIdMap['DL-042'], ketoanId, 60000000, 'TCB-20260820-014', formatDateTime(addDays(today, -105)), 'Thanh toán công nợ tháng 8'],
    );
    await conn.query(
      `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, thanh_toan_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
       VALUES (?, ?, ?, 'THANH_TOAN', ?, ?, ?, ?, ?)`,
      ['CN-2026-0004', dealerIdMap['DL-042'], tt2.insertId, 60000000, 47600000, formatDateTime(addDays(today, -105)), 'Thu tiền chuyển khoản TT-2026-0002', ketoanId],
    );

    await seedDeliveredOrder({
      maDon: 'DH-2026-0003',
      maPhieuXuat: 'PX-2026-0003',
      maCongNo: 'CN-2026-0005',
      dealerCode: 'DL-042',
      khoCode: 'KHO-HN',
      creatorId: minhphatUserId,
      daysAgo: 75,
      items: [
        { sku: 'SKU-ULV-004', maLo: 'LOT-ULV-004-01', qty: 30 }, // 53,700,000
        { sku: 'SKU-ACE-001', maLo: 'LOT-ACE001-C', qty: 150 }, // 18,300,000
      ],
      runningDebtAfter: 119600000,
    });
    const [tt3] = await conn.query<ResultSetHeader>(
      `INSERT INTO thanh_toan (ma_thanh_toan, dai_ly_id, nguoi_tao_id, so_tien, hinh_thuc, so_tham_chieu, ngay_thanh_toan, ghi_chu)
       VALUES (?, ?, ?, ?, 'CHUYEN_KHOAN', ?, ?, ?)`,
      ['TT-2026-0003', dealerIdMap['DL-042'], ketoanId, 50000000, 'VCB-20261002-092', formatDateTime(addDays(today, -60)), 'Thanh toán công nợ tháng 10'],
    );
    await conn.query(
      `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, thanh_toan_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
       VALUES (?, ?, ?, 'THANH_TOAN', ?, ?, ?, ?, ?)`,
      ['CN-2026-0006', dealerIdMap['DL-042'], tt3.insertId, 50000000, 69600000, formatDateTime(addDays(today, -60)), 'Thu tiền chuyển khoản TT-2026-0003', ketoanId],
    );

    const dh4 = await seedDeliveredOrder({
      maDon: 'DH-2026-0004',
      maPhieuXuat: 'PX-2026-0004',
      maCongNo: 'CN-2026-0007',
      dealerCode: 'DL-042',
      khoCode: 'KHO-HN',
      creatorId: minhphatUserId,
      daysAgo: 12,
      items: [
        { sku: 'SKU-VNM-001', maLo: 'LOT-VNM001-C', qty: 80 }, // 28,400,000
        { sku: 'SKU-THM-001', maLo: 'LOT-THM001-B', qty: 40 }, // 16,600,000 -> total 45,000,000
      ],
      runningDebtAfter: 114600000,
    });
    const [tt4] = await conn.query<ResultSetHeader>(
      `INSERT INTO thanh_toan (ma_thanh_toan, dai_ly_id, nguoi_tao_id, so_tien, hinh_thuc, so_tham_chieu, ngay_thanh_toan, ghi_chu)
       VALUES (?, ?, ?, ?, 'TIEN_MAT', ?, ?, ?)`,
      ['TT-2026-0004', dealerIdMap['DL-042'], ketoanId, 2600000, 'PT-2026-0118', formatDateTime(addDays(today, -5)), 'Thanh toán bù trừ chênh lệch'],
    );
    await conn.query(
      `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, thanh_toan_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
       VALUES (?, ?, ?, 'THANH_TOAN', ?, ?, ?, ?, ?)`,
      ['CN-2026-0008', dealerIdMap['DL-042'], tt4.insertId, 2600000, 112000000, formatDateTime(addDays(today, -5)), 'Thu tiền mặt TT-2026-0004 -> Số dư 112,000,000', ketoanId],
    );

    // Seed DL-098 (Hoàng Gia) delivered order + payment -> 190,000,000
    const dh5 = await seedDeliveredOrder({
      maDon: 'DH-2026-0005',
      maPhieuXuat: 'PX-2026-0005',
      maCongNo: 'CN-2026-0009',
      dealerCode: 'DL-098',
      khoCode: 'KHO-DN',
      creatorId: hoanggiaUserId,
      daysAgo: 45,
      items: [
        { sku: 'SKU-VNM-003', maLo: 'LOT-VNM-003-01', qty: 100 }, // 112,000,000
        { sku: 'SKU-ULV-004', maLo: 'LOT-ULV-004-01', qty: 50 }, // 89,500,000
        { sku: 'SKU-CCV-001', maLo: 'LOT-CCV001-B', qty: 100 }, // 20,500,000 -> total 222,000,000
      ],
      runningDebtAfter: 222000000,
    });
    const [tt5] = await conn.query<ResultSetHeader>(
      `INSERT INTO thanh_toan (ma_thanh_toan, dai_ly_id, nguoi_tao_id, so_tien, hinh_thuc, so_tham_chieu, ngay_thanh_toan, ghi_chu)
       VALUES (?, ?, ?, ?, 'CHUYEN_KHOAN', ?, ?, ?)`,
      ['TT-2026-0005', dealerIdMap['DL-098'], ketoanId, 32000000, 'BIDV-20261110-031', formatDateTime(addDays(today, -20)), 'Thanh toán một phần công nợ tháng 11'],
    );
    await conn.query(
      `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, thanh_toan_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
       VALUES (?, ?, ?, 'THANH_TOAN', ?, ?, ?, ?, ?)`,
      ['CN-2026-0010', dealerIdMap['DL-098'], tt5.insertId, 32000000, 190000000, formatDateTime(addDays(today, -20)), 'Thu tiền chuyển khoản TT-2026-0005 -> Số dư 190,000,000', ketoanId],
    );

    // Seed delivered order for DL-179 (Phú Quý) + monthly payments over 6 months
    const dh6 = await seedDeliveredOrder({
      maDon: 'DH-2026-0006',
      maPhieuXuat: 'PX-2026-0006',
      maCongNo: 'CN-2026-0011',
      dealerCode: 'DL-179',
      khoCode: 'KHO-HCM',
      creatorId: tpkdId,
      daysAgo: 30,
      items: [
        { sku: 'SKU-VNM-003', maLo: 'LOT-VNM-003-01', qty: 60 }, // 67,200,000
        { sku: 'SKU-MSN-001', maLo: 'LOT-MSN-001-01', qty: 50 }, // 39,750,000
      ],
      runningDebtAfter: 106950000,
    });
    const [tt6] = await conn.query<ResultSetHeader>(
      `INSERT INTO thanh_toan (ma_thanh_toan, dai_ly_id, nguoi_tao_id, so_tien, hinh_thuc, so_tham_chieu, ngay_thanh_toan, ghi_chu)
       VALUES (?, ?, ?, ?, 'CHUYEN_KHOAN', ?, ?, ?)`,
      ['TT-2026-0006', dealerIdMap['DL-179'], ketoanId, 11950000, 'ACB-20261125-077', formatDateTime(addDays(today, -15)), 'Thanh toán đợt 1'],
    );
    await conn.query(
      `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, thanh_toan_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
       VALUES (?, ?, ?, 'THANH_TOAN', ?, ?, ?, ?, ?)`,
      ['CN-2026-0012', dealerIdMap['DL-179'], tt6.insertId, 11950000, 95000000, formatDateTime(addDays(today, -15)), 'Thu tiền chuyển khoản TT-2026-0006', ketoanId],
    );

    // Additional monthly payments for 6-month chart richness across other dealers
    const extraPayments: Array<[string, string, number, number, string]> = [
      ['TT-2026-0007', 'DL-001', 85000000, -150, 'Thanh toán công nợ tháng 7 DL-001'],
      ['TT-2026-0008', 'DL-011', 120000000, -125, 'Thanh toán công nợ tháng 8 DL-011'],
      ['TT-2026-0009', 'DL-056', 95000000, -95, 'Thanh toán công nợ tháng 9 DL-056'],
      ['TT-2026-0010', 'DL-067', 64000000, -65, 'Thanh toán công nợ tháng 10 DL-067'],
      ['TT-2026-0011', 'DL-074', 72000000, -35, 'Thanh toán công nợ tháng 11 DL-074'],
      ['TT-2026-0012', 'DL-112', 48000000, -8, 'Thanh toán công nợ tháng 12 DL-112'],
    ];
    let cnIdx = 13;
    for (const [ttCode, dlCode, amt, dAgo, note] of extraPayments) {
      const [ttRes] = await conn.query<ResultSetHeader>(
        `INSERT INTO thanh_toan (ma_thanh_toan, dai_ly_id, nguoi_tao_id, so_tien, hinh_thuc, so_tham_chieu, ngay_thanh_toan, ghi_chu)
         VALUES (?, ?, ?, ?, 'CHUYEN_KHOAN', ?, ?, ?)`,
        [ttCode, dealerIdMap[dlCode], ketoanId, amt, `REF-${ttCode}`, formatDateTime(addDays(today, dAgo)), note],
      );
      const currentDebt = dealersData.find((d) => d.code === dlCode)?.debt ?? amt;
      await conn.query(
        `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, thanh_toan_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
         VALUES (?, ?, ?, 'THANH_TOAN', ?, ?, ?, ?, ?)`,
        [`CN-2026-${String(cnIdx++).padStart(4, '0')}`, dealerIdMap[dlCode], ttRes.insertId, amt, currentDebt, formatDateTime(addDays(today, dAgo)), note, ketoanId],
      );
    }

    // Seed active orders in CHO_DUYET, DA_DUYET, DA_XUAT_KHO for other dealers (updating their cong_no_tam_tinh cleanly)
    // Order 7: CHO_DUYET (DL-179)
    const dh7Total = 40 * productIdMap['SKU-VNM-001'].don_gia_ban + 50 * productIdMap['SKU-ACE-001'].don_gia_ban;
    const [dh7] = await conn.query<ResultSetHeader>(
      `INSERT INTO don_hang (ma_don, dai_ly_id, kho_id, nguoi_tao_id, ngay_dat, tong_tien, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?, 'CHO_DUYET', ?)`,
      ['DH-2026-0007', dealerIdMap['DL-179'], khoIdMap['KHO-HCM'], tpkdId, formatDateTime(addDays(today, -1)), dh7Total, 'Đơn chờ TPKD duyệt (UC18)'],
    );
    await conn.query(
      `INSERT INTO ct_don_hang (don_hang_id, hang_hoa_id, so_luong, don_gia, thanh_tien) VALUES
       (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)`,
      [
        dh7.insertId, productIdMap['SKU-VNM-001'].id, 40, productIdMap['SKU-VNM-001'].don_gia_ban, 40 * productIdMap['SKU-VNM-001'].don_gia_ban,
        dh7.insertId, productIdMap['SKU-ACE-001'].id, 50, productIdMap['SKU-ACE-001'].don_gia_ban, 50 * productIdMap['SKU-ACE-001'].don_gia_ban,
      ],
    );
    await conn.query(`UPDATE dai_ly SET cong_no_tam_tinh = cong_no_tam_tinh + ? WHERE id = ?`, [dh7Total, dealerIdMap['DL-179']]);

    // Order 8: DA_DUYET (DL-001) - ready for FEFO split shipment in UC21!
    // Request 45 cartons of SKU-VNM-001 from KHO-HN: LOT-VNM001-A has 25 (exp +8d) + LOT-VNM001-B has 60 (exp +22d) -> FEFO splits 25 + 20!
    const dh8Total = 45 * productIdMap['SKU-VNM-001'].don_gia_ban + 60 * productIdMap['SKU-ACE-001'].don_gia_ban;
    const [dh8] = await conn.query<ResultSetHeader>(
      `INSERT INTO don_hang (ma_don, dai_ly_id, kho_id, nguoi_tao_id, nguoi_duyet_id, ngay_dat, ngay_duyet, tong_tien, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DA_DUYET', ?)`,
      ['DH-2026-0008', dealerIdMap['DL-001'], khoIdMap['KHO-HN'], tpkdId, tpkdId, formatDateTime(addDays(today, -2)), formatDateTime(addDays(today, -1)), dh8Total, 'Đơn đã duyệt sẵn sàng xuất kho FEFO (UC21)'],
    );
    await conn.query(
      `INSERT INTO ct_don_hang (don_hang_id, hang_hoa_id, so_luong, don_gia, thanh_tien) VALUES
       (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)`,
      [
        dh8.insertId, productIdMap['SKU-VNM-001'].id, 45, productIdMap['SKU-VNM-001'].don_gia_ban, 45 * productIdMap['SKU-VNM-001'].don_gia_ban,
        dh8.insertId, productIdMap['SKU-ACE-001'].id, 60, productIdMap['SKU-ACE-001'].don_gia_ban, 60 * productIdMap['SKU-ACE-001'].don_gia_ban,
      ],
    );
    await conn.query(`UPDATE dai_ly SET cong_no_tam_tinh = cong_no_tam_tinh + ? WHERE id = ?`, [dh8Total, dealerIdMap['DL-001']]);

    // Order 9: DA_XUAT_KHO (DL-005) with phieu_xuat CHO_GIAO - ready for UC22+UC23 delivery confirmation!
    const dh9Total = 30 * productIdMap['SKU-THM-001'].don_gia_ban + 20 * productIdMap['SKU-CCV-001'].don_gia_ban;
    const [dh9] = await conn.query<ResultSetHeader>(
      `INSERT INTO don_hang (ma_don, dai_ly_id, kho_id, nguoi_tao_id, nguoi_duyet_id, ngay_dat, ngay_duyet, tong_tien, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DA_XUAT_KHO', ?)`,
      ['DH-2026-0009', dealerIdMap['DL-005'], khoIdMap['KHO-HN'], tpkdId, tpkdId, formatDateTime(addDays(today, -3)), formatDateTime(addDays(today, -2)), dh9Total, 'Đơn đã xuất kho chờ xác nhận giao hàng (UC22)'],
    );
    await conn.query(
      `INSERT INTO ct_don_hang (don_hang_id, hang_hoa_id, so_luong, don_gia, thanh_tien) VALUES
       (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)`,
      [
        dh9.insertId, productIdMap['SKU-THM-001'].id, 30, productIdMap['SKU-THM-001'].don_gia_ban, 30 * productIdMap['SKU-THM-001'].don_gia_ban,
        dh9.insertId, productIdMap['SKU-CCV-001'].id, 20, productIdMap['SKU-CCV-001'].don_gia_ban, 20 * productIdMap['SKU-CCV-001'].don_gia_ban,
      ],
    );
    await conn.query(`UPDATE dai_ly SET cong_no_tam_tinh = cong_no_tam_tinh + ? WHERE id = ?`, [dh9Total, dealerIdMap['DL-005']]);

    const [px9] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_xuat (ma_phieu, don_hang_id, kho_id, nguoi_tao_id, ngay_xuat, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, 'CHO_GIAO', ?)`,
      ['PX-2026-0007', dh9.insertId, khoIdMap['KHO-HN'], thukhoId, formatDateTime(addDays(today, -1)), 'Đang vận chuyển giao cho Siêu thị Thành Đạt'],
    );
    await conn.query(
      `INSERT INTO ct_phieu_xuat (phieu_xuat_id, hang_hoa_id, lo_hang_id, so_luong, don_gia, thanh_tien) VALUES
       (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)`,
      [
        px9.insertId, productIdMap['SKU-THM-001'].id, lotIdMap['LOT-THM001-A'], 30, productIdMap['SKU-THM-001'].don_gia_ban, 30 * productIdMap['SKU-THM-001'].don_gia_ban,
        px9.insertId, productIdMap['SKU-CCV-001'].id, lotIdMap['LOT-CCV001-B'], 20, productIdMap['SKU-CCV-001'].don_gia_ban, 20 * productIdMap['SKU-CCV-001'].don_gia_ban,
      ],
    );

    // 11. PHIEU_TRA_HANG & CT_TRA_HANG (CHO_XAC_NHAN_CONG_NO from DH-2026-0004 / PX-2026-0004 for UC26)
    const returnAmt = 3 * productIdMap['SKU-VNM-001'].don_gia_ban; // 3 * 355,000 = 1,065,000
    const [pth1] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_tra_hang (ma_phieu, don_hang_id, phieu_xuat_id, dai_ly_id, kho_id, nguoi_tao_id, ngay_tra, tong_tien_tra, trang_thai, ly_do)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CHO_XAC_NHAN_CONG_NO', ?)`,
      [
        'PTH-2026-0001',
        dh4.donHangId,
        dh4.phieuXuatId,
        dealerIdMap['DL-042'],
        khoIdMap['KHO-HN'],
        nvkhoId,
        formatDateTime(addDays(today, -1)),
        returnAmt,
        '3 thùng sữa bị bẹp góc trong quá trình vận chuyển',
      ],
    );
    await conn.query(
      `INSERT INTO ct_tra_hang (phieu_tra_hang_id, hang_hoa_id, lo_hang_id, so_luong, don_gia, thanh_tien, tinh_trang)
       VALUES (?, ?, ?, ?, ?, ?, 'HANG_LOI')`,
      [
        pth1.insertId,
        productIdMap['SKU-VNM-001'].id,
        lotIdMap['LOT-VNM001-C'],
        3,
        productIdMap['SKU-VNM-001'].don_gia_ban,
        returnAmt,
      ],
    );

    // Also 1 historical return already confirmed (DA_DIEU_CHINH_CONG_NO) on DH-2026-0006
    const returnAmt2 = 2 * productIdMap['SKU-MSN-001'].don_gia_ban;
    const [pth2] = await conn.query<ResultSetHeader>(
      `INSERT INTO phieu_tra_hang (ma_phieu, don_hang_id, phieu_xuat_id, dai_ly_id, kho_id, nguoi_tao_id, nguoi_xac_nhan_id, ngay_tra, ngay_xac_nhan, tong_tien_tra, trang_thai, ly_do)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DA_DIEU_CHINH_CONG_NO', ?)`,
      [
        'PTH-2026-0002',
        dh6.donHangId,
        dh6.phieuXuatId,
        dealerIdMap['DL-179'],
        khoIdMap['KHO-HCM'],
        nvkhoId,
        ketoanId,
        formatDateTime(addDays(today, -18)),
        formatDateTime(addDays(today, -17)),
        returnAmt2,
        '2 thùng nước mắm rò nắp chai',
      ],
    );
    await conn.query(
      `INSERT INTO ct_tra_hang (phieu_tra_hang_id, hang_hoa_id, lo_hang_id, so_luong, don_gia, thanh_tien, tinh_trang)
       VALUES (?, ?, ?, ?, ?, ?, 'HANG_LOI')`,
      [
        pth2.insertId,
        productIdMap['SKU-MSN-001'].id,
        lotIdMap['LOT-MSN-001-01'],
        2,
        productIdMap['SKU-MSN-001'].don_gia_ban,
        returnAmt2,
      ],
    );
    await conn.query(
      `INSERT INTO cong_no (ma_giao_dich, dai_ly_id, don_hang_id, phieu_tra_hang_id, loai, so_tien, so_du_sau, ngay_phat_sinh, ghi_chu, nguoi_tao_id)
       VALUES (?, ?, ?, ?, 'DIEU_CHINH_TRA_HANG', ?, ?, ?, ?, ?)`,
      [
        `CN-2026-${String(cnIdx++).padStart(4, '0')}`,
        dealerIdMap['DL-179'],
        dh6.donHangId,
        pth2.insertId,
        returnAmt2,
        95000000,
        formatDateTime(addDays(today, -17)),
        'Giảm trừ công nợ theo phiếu trả PTH-2026-0002',
        ketoanId,
      ],
    );

    // 12. NHAT_KY (Audit logs)
    const auditSeed: Array<[number, string, string, string, string, Record<string, unknown>, number]> = [
      [adminId, 'SYSTEM_INIT', 'HE_THONG', '1', 'INIT-2026', { message: 'Khởi tạo dữ liệu hệ thống KINETIC ERP' }, -20],
      [thukhoId, 'APPROVE_INBOUND', 'PHIEU_NHAP', String(pn1.insertId), 'PN-2026-0001', { kho: 'KHO-HN', tong_tien: 360 * 310000 }, -20],
      [tpkdId, 'APPROVE_ORDER', 'DON_HANG', String(dh8.insertId), 'DH-2026-0008', { dai_ly: 'DL-001', trang_thai: 'DA_DUYET' }, -1],
      [thukhoId, 'CREATE_FEFO_SHIPMENT', 'PHIEU_XUAT', String(px9.insertId), 'PX-2026-0007', { don_hang: 'DH-2026-0009', kho: 'KHO-HN' }, -1],
      [nvkhoId, 'CREATE_RETURN', 'PHIEU_TRA_HANG', String(pth1.insertId), 'PTH-2026-0001', { dai_ly: 'DL-042', tong_tien_tra: returnAmt }, -1],
      [ketoanId, 'RECORD_PAYMENT', 'THANH_TOAN', String(tt4.insertId), 'TT-2026-0004', { dai_ly: 'DL-042', so_tien: 2600000 }, -5],
      [ketoanId, 'CONFIRM_RETURN_DEBT', 'PHIEU_TRA_HANG', String(pth2.insertId), 'PTH-2026-0002', { dai_ly: 'DL-179', giam_no: returnAmt2 }, -17],
    ];
    for (const [uid, action, entity, entityId, docCode, detail, dAgo] of auditSeed) {
      await conn.query(
        `INSERT INTO nhat_ky (nguoi_dung_id, hanh_dong, doi_tuong, doi_tuong_id, ma_chung_tu, chi_tiet, ip_address, thoi_gian)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [uid, action, entity, entityId, docCode, JSON.stringify(detail), '127.0.0.1', formatDateTime(addDays(today, dAgo))],
      );
    }

    await conn.commit();
    console.log('Seed completed successfully.');
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    await conn.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
