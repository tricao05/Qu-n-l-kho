-- KINETIC ERP Database Schema (21 InnoDB Tables, utf8mb4_unicode_ci)
-- MySQL 8.4+

SET NAMES utf8mb4;

DROP TABLE IF EXISTS nhat_ky;
DROP TABLE IF EXISTS cong_no;
DROP TABLE IF EXISTS thanh_toan;
DROP TABLE IF EXISTS ct_tra_hang;
DROP TABLE IF EXISTS phieu_tra_hang;
DROP TABLE IF EXISTS ct_phieu_xuat;
DROP TABLE IF EXISTS phieu_xuat;
DROP TABLE IF EXISTS ct_don_hang;
DROP TABLE IF EXISTS don_hang;
DROP TABLE IF EXISTS ct_kiem_ke;
DROP TABLE IF EXISTS phieu_kiem_ke;
DROP TABLE IF EXISTS ct_phieu_nhap;
DROP TABLE IF EXISTS phieu_nhap;
DROP TABLE IF EXISTS ton_kho;
DROP TABLE IF EXISTS lo_hang;
DROP TABLE IF EXISTS hang_hoa;
DROP TABLE IF EXISTS kho;
DROP TABLE IF EXISTS nha_cung_cap;
DROP TABLE IF EXISTS nguoi_dung;
DROP TABLE IF EXISTS dai_ly;
DROP TABLE IF EXISTS vai_tro;

-- 1. VAI_TRO
CREATE TABLE vai_tro (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_vai_tro VARCHAR(50) NOT NULL UNIQUE,
  ten_vai_tro VARCHAR(100) NOT NULL,
  mo_ta TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. DAI_LY
CREATE TABLE dai_ly (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_dai_ly VARCHAR(50) NOT NULL UNIQUE,
  ten_dai_ly VARCHAR(200) NOT NULL,
  dia_chi VARCHAR(300) NOT NULL,
  khu_vuc VARCHAR(100) NULL,
  so_dien_thoai VARCHAR(30) NULL,
  email VARCHAR(150) NULL,
  nguoi_lien_he VARCHAR(150) NULL,
  han_muc DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  cong_no_hien_tai DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  cong_no_tam_tinh DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  trang_thai ENUM('HOAT_DONG','KHOA') NOT NULL DEFAULT 'HOAT_DONG',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_dai_ly_han_muc CHECK (han_muc >= 0),
  CONSTRAINT chk_dai_ly_cong_no_hien_tai CHECK (cong_no_hien_tai >= 0),
  CONSTRAINT chk_dai_ly_cong_no_tam_tinh CHECK (cong_no_tam_tinh >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. NGUOI_DUNG
CREATE TABLE nguoi_dung (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ho_ten VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mat_khau_hash VARCHAR(255) NOT NULL,
  so_dien_thoai VARCHAR(30) NULL,
  vai_tro_id INT NOT NULL,
  dai_ly_id INT NULL,
  trang_thai ENUM('HOAT_DONG','KHOA') NOT NULL DEFAULT 'HOAT_DONG',
  token_version INT NOT NULL DEFAULT 1,
  otp_code VARCHAR(10) NULL,
  otp_expires_at DATETIME NULL,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_nguoi_dung_vai_tro FOREIGN KEY (vai_tro_id) REFERENCES vai_tro(id),
  CONSTRAINT fk_nguoi_dung_dai_ly FOREIGN KEY (dai_ly_id) REFERENCES dai_ly(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. NHA_CUNG_CAP
CREATE TABLE nha_cung_cap (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_ncc VARCHAR(50) NOT NULL UNIQUE,
  ten_ncc VARCHAR(200) NOT NULL,
  dia_chi VARCHAR(300) NULL,
  so_dien_thoai VARCHAR(30) NULL,
  email VARCHAR(150) NULL,
  nguoi_lien_he VARCHAR(150) NULL,
  trang_thai ENUM('HOAT_DONG','NGUNG_HOP_TAC') NOT NULL DEFAULT 'HOAT_DONG',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. KHO
CREATE TABLE kho (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_kho VARCHAR(50) NOT NULL UNIQUE,
  ten_kho VARCHAR(150) NOT NULL,
  dia_chi VARCHAR(300) NOT NULL,
  khu_vuc VARCHAR(100) NOT NULL,
  trang_thai ENUM('HOAT_DONG','BAO_TRI') NOT NULL DEFAULT 'HOAT_DONG',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. HANG_HOA
CREATE TABLE hang_hoa (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_hang VARCHAR(50) NOT NULL UNIQUE,
  ten_hang VARCHAR(200) NOT NULL,
  nhom_hang VARCHAR(100) NULL,
  don_vi_tinh VARCHAR(50) NOT NULL,
  gia_nhap DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  don_gia_ban DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  nha_cung_cap_id INT NOT NULL,
  nguong_ton_toi_thieu INT NOT NULL DEFAULT 50,
  mo_ta TEXT NULL,
  trang_thai ENUM('DANG_BAN','NGUNG_BAN') NOT NULL DEFAULT 'DANG_BAN',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_hang_hoa_gia_nhap CHECK (gia_nhap >= 0),
  CONSTRAINT chk_hang_hoa_don_gia_ban CHECK (don_gia_ban >= 0),
  CONSTRAINT chk_hang_hoa_nguong CHECK (nguong_ton_toi_thieu >= 0),
  CONSTRAINT fk_hang_hoa_ncc FOREIGN KEY (nha_cung_cap_id) REFERENCES nha_cung_cap(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. LO_HANG
CREATE TABLE lo_hang (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_lo VARCHAR(60) NOT NULL UNIQUE,
  hang_hoa_id INT NOT NULL,
  ngay_san_xuat DATE NULL,
  ngay_nhap DATE NOT NULL,
  han_su_dung DATE NOT NULL,
  gia_von DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  so_luong_ban_dau INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_fefo (hang_hoa_id, han_su_dung, ngay_nhap),
  CONSTRAINT chk_lo_hang_hsd CHECK (han_su_dung >= ngay_nhap),
  CONSTRAINT chk_lo_hang_sl CHECK (so_luong_ban_dau >= 0),
  CONSTRAINT chk_lo_hang_gia_von CHECK (gia_von >= 0),
  CONSTRAINT fk_lo_hang_hang_hoa FOREIGN KEY (hang_hoa_id) REFERENCES hang_hoa(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. TON_KHO
CREATE TABLE ton_kho (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kho_id INT NOT NULL,
  lo_hang_id INT NOT NULL,
  so_luong_kha_dung INT NOT NULL DEFAULT 0,
  so_luong_loi INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ton_kho_kho_lo (kho_id, lo_hang_id),
  CONSTRAINT chk_ton_kho_kha_dung CHECK (so_luong_kha_dung >= 0),
  CONSTRAINT chk_ton_kho_loi CHECK (so_luong_loi >= 0),
  CONSTRAINT fk_ton_kho_kho FOREIGN KEY (kho_id) REFERENCES kho(id),
  CONSTRAINT fk_ton_kho_lo_hang FOREIGN KEY (lo_hang_id) REFERENCES lo_hang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. PHIEU_NHAP
CREATE TABLE phieu_nhap (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_phieu VARCHAR(50) NOT NULL UNIQUE,
  kho_id INT NOT NULL,
  nha_cung_cap_id INT NOT NULL,
  nguoi_tao_id INT NOT NULL,
  nguoi_duyet_id INT NULL,
  ngay_nhap DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ngay_duyet DATETIME NULL,
  tong_tien DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  trang_thai ENUM('CHO_DUYET','DA_DUYET','TU_CHOI') NOT NULL DEFAULT 'CHO_DUYET',
  ghi_chu TEXT NULL,
  ly_do_tu_choi TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_phieu_nhap_tong_tien CHECK (tong_tien >= 0),
  CONSTRAINT fk_phieu_nhap_kho FOREIGN KEY (kho_id) REFERENCES kho(id),
  CONSTRAINT fk_phieu_nhap_ncc FOREIGN KEY (nha_cung_cap_id) REFERENCES nha_cung_cap(id),
  CONSTRAINT fk_phieu_nhap_nguoi_tao FOREIGN KEY (nguoi_tao_id) REFERENCES nguoi_dung(id),
  CONSTRAINT fk_phieu_nhap_nguoi_duyet FOREIGN KEY (nguoi_duyet_id) REFERENCES nguoi_dung(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. CT_PHIEU_NHAP
CREATE TABLE ct_phieu_nhap (
  id INT AUTO_INCREMENT PRIMARY KEY,
  phieu_nhap_id INT NOT NULL,
  hang_hoa_id INT NOT NULL,
  ma_lo VARCHAR(60) NOT NULL,
  ngay_san_xuat DATE NULL,
  han_su_dung DATE NOT NULL,
  so_luong INT NOT NULL,
  don_gia_nhap DECIMAL(15,2) NOT NULL,
  thanh_tien DECIMAL(15,2) NOT NULL,
  lo_hang_id INT NULL,
  CONSTRAINT chk_ct_phieu_nhap_sl CHECK (so_luong > 0),
  CONSTRAINT chk_ct_phieu_nhap_gia CHECK (don_gia_nhap >= 0),
  CONSTRAINT chk_ct_phieu_nhap_tt CHECK (thanh_tien >= 0),
  CONSTRAINT fk_ct_phieu_nhap_pn FOREIGN KEY (phieu_nhap_id) REFERENCES phieu_nhap(id) ON DELETE CASCADE,
  CONSTRAINT fk_ct_phieu_nhap_hh FOREIGN KEY (hang_hoa_id) REFERENCES hang_hoa(id),
  CONSTRAINT fk_ct_phieu_nhap_lo FOREIGN KEY (lo_hang_id) REFERENCES lo_hang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. PHIEU_KIEM_KE
CREATE TABLE phieu_kiem_ke (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_phieu VARCHAR(50) NOT NULL UNIQUE,
  kho_id INT NOT NULL,
  nguoi_tao_id INT NOT NULL,
  nguoi_duyet_id INT NULL,
  ngay_kiem_ke DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ngay_duyet DATETIME NULL,
  trang_thai ENUM('CHO_DUYET','DA_DUYET','TU_CHOI') NOT NULL DEFAULT 'CHO_DUYET',
  ghi_chu TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_phieu_kiem_ke_kho FOREIGN KEY (kho_id) REFERENCES kho(id),
  CONSTRAINT fk_phieu_kiem_ke_tao FOREIGN KEY (nguoi_tao_id) REFERENCES nguoi_dung(id),
  CONSTRAINT fk_phieu_kiem_ke_duyet FOREIGN KEY (nguoi_duyet_id) REFERENCES nguoi_dung(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. CT_KIEM_KE
CREATE TABLE ct_kiem_ke (
  id INT AUTO_INCREMENT PRIMARY KEY,
  phieu_kiem_ke_id INT NOT NULL,
  lo_hang_id INT NOT NULL,
  so_luong_he_thong INT NOT NULL,
  so_luong_thuc_te INT NOT NULL,
  chenh_lech INT NOT NULL,
  ghi_chu VARCHAR(255) NULL,
  UNIQUE KEY uq_ct_kiem_ke (phieu_kiem_ke_id, lo_hang_id),
  CONSTRAINT chk_ct_kiem_ke_ht CHECK (so_luong_he_thong >= 0),
  CONSTRAINT chk_ct_kiem_ke_tt CHECK (so_luong_thuc_te >= 0),
  CONSTRAINT fk_ct_kiem_ke_pkk FOREIGN KEY (phieu_kiem_ke_id) REFERENCES phieu_kiem_ke(id) ON DELETE CASCADE,
  CONSTRAINT fk_ct_kiem_ke_lo FOREIGN KEY (lo_hang_id) REFERENCES lo_hang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. DON_HANG
CREATE TABLE don_hang (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_don VARCHAR(50) NOT NULL UNIQUE,
  dai_ly_id INT NOT NULL,
  kho_id INT NULL,
  nguoi_tao_id INT NOT NULL,
  nguoi_duyet_id INT NULL,
  ngay_dat DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ngay_duyet DATETIME NULL,
  tong_tien DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  trang_thai ENUM('CHO_DUYET','DA_DUYET','TU_CHOI','DA_XUAT_KHO','DA_GIAO','HUY') NOT NULL DEFAULT 'CHO_DUYET',
  ghi_chu TEXT NULL,
  ly_do_tu_choi TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_don_hang_dai_ly_tt (dai_ly_id, trang_thai),
  CONSTRAINT chk_don_hang_tong_tien CHECK (tong_tien >= 0),
  CONSTRAINT fk_don_hang_dai_ly FOREIGN KEY (dai_ly_id) REFERENCES dai_ly(id),
  CONSTRAINT fk_don_hang_kho FOREIGN KEY (kho_id) REFERENCES kho(id),
  CONSTRAINT fk_don_hang_tao FOREIGN KEY (nguoi_tao_id) REFERENCES nguoi_dung(id),
  CONSTRAINT fk_don_hang_duyet FOREIGN KEY (nguoi_duyet_id) REFERENCES nguoi_dung(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. CT_DON_HANG
CREATE TABLE ct_don_hang (
  id INT AUTO_INCREMENT PRIMARY KEY,
  don_hang_id INT NOT NULL,
  hang_hoa_id INT NOT NULL,
  so_luong INT NOT NULL,
  don_gia DECIMAL(15,2) NOT NULL,
  thanh_tien DECIMAL(15,2) NOT NULL,
  UNIQUE KEY uq_ct_don_hang (don_hang_id, hang_hoa_id),
  CONSTRAINT chk_ct_don_hang_sl CHECK (so_luong > 0),
  CONSTRAINT chk_ct_don_hang_gia CHECK (don_gia >= 0),
  CONSTRAINT chk_ct_don_hang_tt CHECK (thanh_tien >= 0),
  CONSTRAINT fk_ct_don_hang_dh FOREIGN KEY (don_hang_id) REFERENCES don_hang(id) ON DELETE CASCADE,
  CONSTRAINT fk_ct_don_hang_hh FOREIGN KEY (hang_hoa_id) REFERENCES hang_hoa(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. PHIEU_XUAT
CREATE TABLE phieu_xuat (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_phieu VARCHAR(50) NOT NULL UNIQUE,
  don_hang_id INT NOT NULL,
  kho_id INT NOT NULL,
  nguoi_tao_id INT NOT NULL,
  nguoi_giao_id INT NULL,
  ngay_xuat DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ngay_giao DATETIME NULL,
  trang_thai ENUM('CHO_GIAO','DA_GIAO') NOT NULL DEFAULT 'CHO_GIAO',
  ghi_chu TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_phieu_xuat_don_hang (don_hang_id),
  CONSTRAINT fk_phieu_xuat_dh FOREIGN KEY (don_hang_id) REFERENCES don_hang(id),
  CONSTRAINT fk_phieu_xuat_kho FOREIGN KEY (kho_id) REFERENCES kho(id),
  CONSTRAINT fk_phieu_xuat_tao FOREIGN KEY (nguoi_tao_id) REFERENCES nguoi_dung(id),
  CONSTRAINT fk_phieu_xuat_giao FOREIGN KEY (nguoi_giao_id) REFERENCES nguoi_dung(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. CT_PHIEU_XUAT
CREATE TABLE ct_phieu_xuat (
  id INT AUTO_INCREMENT PRIMARY KEY,
  phieu_xuat_id INT NOT NULL,
  hang_hoa_id INT NOT NULL,
  lo_hang_id INT NOT NULL,
  so_luong INT NOT NULL,
  don_gia DECIMAL(15,2) NOT NULL,
  thanh_tien DECIMAL(15,2) NOT NULL,
  UNIQUE KEY uq_ct_phieu_xuat_lo (phieu_xuat_id, lo_hang_id),
  CONSTRAINT chk_ct_phieu_xuat_sl CHECK (so_luong > 0),
  CONSTRAINT chk_ct_phieu_xuat_gia CHECK (don_gia >= 0),
  CONSTRAINT chk_ct_phieu_xuat_tt CHECK (thanh_tien >= 0),
  CONSTRAINT fk_ct_phieu_xuat_px FOREIGN KEY (phieu_xuat_id) REFERENCES phieu_xuat(id) ON DELETE CASCADE,
  CONSTRAINT fk_ct_phieu_xuat_hh FOREIGN KEY (hang_hoa_id) REFERENCES hang_hoa(id),
  CONSTRAINT fk_ct_phieu_xuat_lo FOREIGN KEY (lo_hang_id) REFERENCES lo_hang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 17. PHIEU_TRA_HANG
CREATE TABLE phieu_tra_hang (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_phieu VARCHAR(50) NOT NULL UNIQUE,
  don_hang_id INT NOT NULL,
  phieu_xuat_id INT NOT NULL,
  dai_ly_id INT NOT NULL,
  kho_id INT NOT NULL,
  nguoi_tao_id INT NOT NULL,
  nguoi_xac_nhan_id INT NULL,
  ngay_tra DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ngay_xac_nhan DATETIME NULL,
  tong_tien_tra DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  trang_thai ENUM('CHO_XAC_NHAN_CONG_NO','DA_DIEU_CHINH_CONG_NO','TU_CHOI_DIEU_CHINH') NOT NULL DEFAULT 'CHO_XAC_NHAN_CONG_NO',
  ly_do TEXT NOT NULL,
  ly_do_tu_choi TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_phieu_tra_hang_tong CHECK (tong_tien_tra >= 0),
  CONSTRAINT fk_phieu_tra_dh FOREIGN KEY (don_hang_id) REFERENCES don_hang(id),
  CONSTRAINT fk_phieu_tra_px FOREIGN KEY (phieu_xuat_id) REFERENCES phieu_xuat(id),
  CONSTRAINT fk_phieu_tra_dl FOREIGN KEY (dai_ly_id) REFERENCES dai_ly(id),
  CONSTRAINT fk_phieu_tra_kho FOREIGN KEY (kho_id) REFERENCES kho(id),
  CONSTRAINT fk_phieu_tra_tao FOREIGN KEY (nguoi_tao_id) REFERENCES nguoi_dung(id),
  CONSTRAINT fk_phieu_tra_xac_nhan FOREIGN KEY (nguoi_xac_nhan_id) REFERENCES nguoi_dung(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 18. CT_TRA_HANG
CREATE TABLE ct_tra_hang (
  id INT AUTO_INCREMENT PRIMARY KEY,
  phieu_tra_hang_id INT NOT NULL,
  hang_hoa_id INT NOT NULL,
  lo_hang_id INT NOT NULL,
  so_luong INT NOT NULL,
  don_gia DECIMAL(15,2) NOT NULL,
  thanh_tien DECIMAL(15,2) NOT NULL,
  tinh_trang ENUM('HANG_LOI','BAN_DUOC') NOT NULL DEFAULT 'HANG_LOI',
  UNIQUE KEY uq_ct_tra_hang (phieu_tra_hang_id, hang_hoa_id, lo_hang_id),
  CONSTRAINT chk_ct_tra_hang_sl CHECK (so_luong > 0),
  CONSTRAINT chk_ct_tra_hang_gia CHECK (don_gia >= 0),
  CONSTRAINT chk_ct_tra_hang_tt CHECK (thanh_tien >= 0),
  CONSTRAINT fk_ct_tra_hang_pth FOREIGN KEY (phieu_tra_hang_id) REFERENCES phieu_tra_hang(id) ON DELETE CASCADE,
  CONSTRAINT fk_ct_tra_hang_hh FOREIGN KEY (hang_hoa_id) REFERENCES hang_hoa(id),
  CONSTRAINT fk_ct_tra_hang_lo FOREIGN KEY (lo_hang_id) REFERENCES lo_hang(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 19. THANH_TOAN
CREATE TABLE thanh_toan (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_thanh_toan VARCHAR(50) NOT NULL UNIQUE,
  dai_ly_id INT NOT NULL,
  nguoi_tao_id INT NOT NULL,
  so_tien DECIMAL(15,2) NOT NULL,
  hinh_thuc ENUM('CHUYEN_KHOAN','TIEN_MAT','BU_TRU') NOT NULL DEFAULT 'CHUYEN_KHOAN',
  so_tham_chieu VARCHAR(100) NULL,
  ngay_thanh_toan DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ghi_chu TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_thanh_toan_so_tien CHECK (so_tien > 0),
  CONSTRAINT fk_thanh_toan_dl FOREIGN KEY (dai_ly_id) REFERENCES dai_ly(id),
  CONSTRAINT fk_thanh_toan_tao FOREIGN KEY (nguoi_tao_id) REFERENCES nguoi_dung(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 20. CONG_NO
CREATE TABLE cong_no (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ma_giao_dich VARCHAR(50) NOT NULL UNIQUE,
  dai_ly_id INT NOT NULL,
  don_hang_id INT NULL,
  phieu_xuat_id INT NULL,
  phieu_tra_hang_id INT NULL,
  thanh_toan_id INT NULL,
  loai ENUM('GHI_NO','THANH_TOAN','DIEU_CHINH_TRA_HANG') NOT NULL,
  so_tien DECIMAL(15,2) NOT NULL,
  so_du_sau DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  ngay_phat_sinh DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ghi_chu TEXT NULL,
  nguoi_tao_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cong_no_phieu_xuat_loai (phieu_xuat_id, loai),
  UNIQUE KEY uq_cong_no_phieu_tra_loai (phieu_tra_hang_id, loai),
  INDEX idx_cong_no_dai_ly_ngay (dai_ly_id, ngay_phat_sinh),
  CONSTRAINT chk_cong_no_so_tien CHECK (so_tien > 0),
  CONSTRAINT chk_cong_no_so_du_sau CHECK (so_du_sau >= 0),
  CONSTRAINT fk_cong_no_dl FOREIGN KEY (dai_ly_id) REFERENCES dai_ly(id),
  CONSTRAINT fk_cong_no_dh FOREIGN KEY (don_hang_id) REFERENCES don_hang(id),
  CONSTRAINT fk_cong_no_px FOREIGN KEY (phieu_xuat_id) REFERENCES phieu_xuat(id),
  CONSTRAINT fk_cong_no_pth FOREIGN KEY (phieu_tra_hang_id) REFERENCES phieu_tra_hang(id),
  CONSTRAINT fk_cong_no_tt FOREIGN KEY (thanh_toan_id) REFERENCES thanh_toan(id),
  CONSTRAINT fk_cong_no_tao FOREIGN KEY (nguoi_tao_id) REFERENCES nguoi_dung(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 21. NHAT_KY
CREATE TABLE nhat_ky (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nguoi_dung_id INT NULL,
  hanh_dong VARCHAR(100) NOT NULL,
  doi_tuong VARCHAR(100) NOT NULL,
  doi_tuong_id VARCHAR(100) NULL,
  ma_chung_tu VARCHAR(100) NULL,
  chi_tiet JSON NULL,
  ip_address VARCHAR(64) NULL,
  thoi_gian DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_nhat_ky_thoi_gian (thoi_gian),
  INDEX idx_nhat_ky_doi_tuong (doi_tuong, doi_tuong_id),
  CONSTRAINT fk_nhat_ky_nguoi_dung FOREIGN KEY (nguoi_dung_id) REFERENCES nguoi_dung(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
