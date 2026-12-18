# KINETIC ERP — REST API Contract

**Base URL:** `http://localhost:4000/api` (Frontend Vite proxy: `/api` -> `http://localhost:4000`)  
**Content-Type:** `application/json; charset=utf-8` (except binary Excel download on `/api/reports/export/excel`)

---

## 1. Conventions, Auth Header, Roles & Error Envelope

### 1.1 Authentication Header
All protected endpoints require:
```http
Authorization: Bearer <jwt_token>
```
JWT payload contains `{ sub, email, vai_tro, dai_ly_id, token_version }`. Server verifies signature AND `nguoi_dung.token_version` + `nguoi_dung.trang_thai = 'HOAT_DONG'` on every request.

### 1.2 Role Codes (`vai_tro.ma_vai_tro`)
| Code | Vietnamese Name | Primary Scope |
|---|---|---|
| `QUAN_TRI` | Quản trị hệ thống | Users, roles, audit logs, SQL backup/restore |
| `THU_KHO` | Thủ kho | Products, suppliers, inbound approval, stock lookup, stocktakes, near-expiry, FEFO shipment |
| `NHAN_VIEN_KHO` | Nhân viên kho | Create inbound, create stocktakes, confirm delivery, receive returned goods |
| `KE_TOAN` | Kế toán công nợ | Dealers CRUD, debt summary/ledger, confirm/reject return debt adjustment, record payments, debt reports |
| `TRUONG_PHONG_KD` | Trưởng phòng kinh doanh | Approve/reject/cancel orders, set dealer credit limit, stock lookup, sales & inventory reports |
| `DAI_LY` | Đại lý | Place orders, cancel own pending/approved orders before shipment, view own orders/stock/debt (strictly scoped to `req.user.dai_ly_id`) |

### 1.3 Standard Response Envelope
**Success:**
```json
{
  "success": true,
  "data": {}
}
```
When pagination or summary metadata is included:
```json
{
  "success": true,
  "data": [],
  "meta": {
    "total": 40,
    "page": 1,
    "limit": 50
  }
}
```

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Mô tả lỗi chi tiết bằng tiếng Việt",
    "details": {}
  }
}
```

### 1.4 Standard Error Codes
| HTTP | `error.code` | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid request body/query (Zod validation details in `details`) |
| 400 | `INVALID_STATE_TRANSITION` | Document status does not allow this action |
| 400 | `CREDIT_LIMIT_EXCEEDED` | Dealer order exceeds `han_muc` (`details`: `{ han_muc, cong_no_hien_tai, cong_no_tam_tinh, don_hang_moi, thieu_han_muc, han_muc_con_lai }`) |
| 400 | `INSUFFICIENT_STOCK` | Warehouse stock insufficient for FEFO allocation |
| 400 | `RETURN_QUANTITY_EXCEEDED` | Return quantity exceeds delivered minus already-returned quantity |
| 400 | `INVALID_LOT` | Lot/SKU does not belong to original shipment |
| 401 | `UNAUTHORIZED` / `INVALID_TOKEN` / `TOKEN_REVOKED` | Missing/invalid/revoked Bearer token |
| 403 | `FORBIDDEN` / `ACCOUNT_LOCKED` | Role lacks permission or account is locked |
| 404 | `NOT_FOUND` | Resource or endpoint does not exist |
| 409 | `DUPLICATE_ENTRY` / `ALREADY_PROCESSED` | Unique constraint conflict or idempotency guard (e.g., duplicate shipment/debt debit/return adjustment) |
| 500 | `INTERNAL_SERVER_ERROR` | Unexpected server error |

---

## 2. Health Check

### `GET /api/health` (Public)
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "service": "kinetic-erp-backend",
    "status": "ok",
    "timestamp": "2026-12-18T15:55:00.000Z"
  }
}
```

---

## 3. Auth Module (`/api/auth`)

### `POST /api/auth/login` (Public, UC01)
**Request:**
```json
{
  "email": "daily.minhphat@kinetic-erp.vn",
  "mat_khau": "Kinetic@2026"
}
```
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "token": "<jwt>",
    "user": {
      "id": 6,
      "ho_ten": "Nguyễn Minh Phát (DL-042)",
      "email": "daily.minhphat@kinetic-erp.vn",
      "vai_tro_id": 6,
      "vai_tro": "DAI_LY",
      "ten_vai_tro": "Đại lý",
      "dai_ly_id": 1,
      "ma_dai_ly": "DL-042",
      "ten_dai_ly": "Đại lý Minh Phát"
    }
  }
}
```

### `GET /api/auth/me` (Authenticated)
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "id": 6,
    "ho_ten": "Nguyễn Minh Phát (DL-042)",
    "email": "daily.minhphat@kinetic-erp.vn",
    "vai_tro_id": 6,
    "vai_tro": "DAI_LY",
    "ten_vai_tro": "Đại lý",
    "dai_ly_id": 1,
    "ma_dai_ly": "DL-042",
    "ten_dai_ly": "Đại lý Minh Phát",
    "token_version": 1
  }
}
```

### `POST /api/auth/change-password` (Authenticated, UC02)
Increments `token_version = token_version + 1` and returns a fresh JWT so the current session stays valid while old tokens are revoked.
**Request:**
```json
{
  "mat_khau_cu": "Kinetic@2026",
  "mat_khau_moi": "NewPass@2026"
}
```
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "message": "Đổi mật khẩu thành công.",
    "token": "<new_jwt>"
  }
}
```

### `POST /api/auth/forgot-password/request` (Public, UC03)
Generates a 6-digit OTP (`otp_code`, `otp_expires_at` = +15 min). For demo UI, returns `demo_otp` in response when `NODE_ENV !== 'production'`.
**Request:**
```json
{
  "email": "thukho@kinetic-erp.vn"
}
```
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "message": "Mã OTP 6 chữ số đã được tạo (hiệu lực 15 phút).",
    "email": "thukho@kinetic-erp.vn",
    "demo_otp": "482910",
    "expires_at": "2026-12-18T16:10:00.000Z"
  }
}
```

### `POST /api/auth/forgot-password/reset` (Public, UC03)
Verifies `otp_code` & `otp_expires_at`, updates `mat_khau_hash`, clears OTP, increments `token_version`.
**Request:**
```json
{
  "email": "thukho@kinetic-erp.vn",
  "otp_code": "482910",
  "mat_khau_moi": "ResetPass@2026"
}
```
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "message": "Đặt lại mật khẩu thành công."
  }
}
```

---

## 4. Admin Module (`/api/admin`) — Role: `QUAN_TRI`

### `GET /api/admin/roles` (UC04)
**Response `200`:**
```json
{
  "success": true,
  "data": [
    { "id": 1, "ma_vai_tro": "QUAN_TRI", "ten_vai_tro": "Quản trị hệ thống", "mo_ta": "..." }
  ]
}
```

### `GET /api/admin/users` (UC04)
Query: `?search=&vai_tro=&trang_thai=`
**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "ho_ten": "Nguyễn Quản Trị",
      "email": "admin@kinetic-erp.vn",
      "so_dien_thoai": "0901000001",
      "vai_tro_id": 1,
      "ma_vai_tro": "QUAN_TRI",
      "ten_vai_tro": "Quản trị hệ thống",
      "dai_ly_id": null,
      "ma_dai_ly": null,
      "ten_dai_ly": null,
      "trang_thai": "HOAT_DONG",
      "last_login_at": null,
      "created_at": "2026-12-18 15:00:00"
    }
  ]
}
```

### `POST /api/admin/users` (UC04)
**Request:**
```json
{
  "ho_ten": "Nguyễn Văn A",
  "email": "nva@kinetic-erp.vn",
  "mat_khau": "Kinetic@2026",
  "so_dien_thoai": "0909123456",
  "vai_tro_id": 3,
  "dai_ly_id": null
}
```
**Response `201`:** Created user object (without `mat_khau_hash`).

### `PATCH /api/admin/users/:id` (UC04)
Updates `ho_ten`, `so_dien_thoai`, `vai_tro_id`, `dai_ly_id`, `trang_thai` (`HOAT_DONG` | `KHOA`), or `mat_khau` (optional reset). Increments `token_version` when role changes or account is locked.
**Request:**
```json
{
  "vai_tro_id": 2,
  "trang_thai": "HOAT_DONG"
}
```
**Response `200`:** Updated user object.

### `GET /api/admin/audit-logs` (UC05)
Query: `?hanh_dong=&doi_tuong=&nguoi_dung_id=&from=&to=&limit=100`
**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "nguoi_dung_id": 1,
      "ho_ten": "Nguyễn Quản Trị",
      "email": "admin@kinetic-erp.vn",
      "hanh_dong": "APPROVE_ORDER",
      "doi_tuong": "DON_HANG",
      "doi_tuong_id": "8",
      "ma_chung_tu": "DH-2026-0008",
      "chi_tiet": { "dai_ly": "DL-001", "trang_thai": "DA_DUYET" },
      "ip_address": "127.0.0.1",
      "thoi_gian": "2026-12-17 10:00:00"
    }
  ]
}
```

### `GET /api/admin/backups` (UC06)
**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "filename": "kinetic_erp_20261218_155000.sql",
      "size_bytes": 48120,
      "created_at": "2026-12-18T15:50:00.000Z"
    }
  ]
}
```

### `POST /api/admin/backups` (UC06)
Executes `mysqldump` to `./backups/kinetic_erp_<timestamp>.sql`, logs audit `CREATE_BACKUP`.
**Response `201`:**
```json
{
  "success": true,
  "data": {
    "filename": "kinetic_erp_20261218_160500.sql",
    "size_bytes": 49200,
    "created_at": "2026-12-18T16:05:00.000Z"
  }
}
```

### `POST /api/admin/backups/:filename/restore` (UC06)
Validates filename (`^[a-zA-Z0-9_.-]+\.sql$` inside `BACKUP_DIR`), restores via `mysql` CLI, logs audit `RESTORE_BACKUP`.
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "message": "Phục hồi cơ sở dữ liệu thành công.",
    "filename": "kinetic_erp_20261218_160500.sql"
  }
}
```

---

## 5. Catalog Module (`/api/catalog`)

### `GET /api/catalog/warehouses` (All authenticated roles)
**Response `200`:**
```json
{
  "success": true,
  "data": [
    { "id": 1, "ma_kho": "KHO-HN", "ten_kho": "Kho Hà Nội", "dia_chi": "KCN Quang Minh, Mê Linh, Hà Nội", "khu_vuc": "Miền Bắc", "trang_thai": "HOAT_DONG" }
  ]
}
```

### `GET /api/catalog/products` (All authenticated roles, UC07/UC13/UC16)
Query: `?search=&nhom_hang=&nha_cung_cap_id=&trang_thai=`
**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "ma_hang": "SKU-VNM-001",
      "ten_hang": "Sữa tươi tiệt trùng Vinamilk 100% Có đường (Thùng 48x180ml)",
      "nhom_hang": "Sữa & Đồ uống",
      "don_vi_tinh": "Thùng",
      "gia_nhap": 310000,
      "don_gia_ban": 355000,
      "nha_cung_cap_id": 1,
      "ten_ncc": "Công ty CP Sữa Việt Nam (Vinamilk)",
      "nguong_ton_toi_thieu": 40,
      "trang_thai": "DANG_BAN",
      "tong_ton_kha_dung": 490
    }
  ]
}
```

### `POST /api/catalog/products` (`THU_KHO`, `QUAN_TRI`, UC07)
**Request:**
```json
{
  "ma_hang": "SKU-NEW-001",
  "ten_hang": "Sản phẩm mới",
  "nhom_hang": "Sữa & Đồ uống",
  "don_vi_tinh": "Thùng",
  "gia_nhap": 100000,
  "don_gia_ban": 120000,
  "nha_cung_cap_id": 1,
  "nguong_ton_toi_thieu": 30,
  "mo_ta": "..."
}
```
**Response `201`:** Created product object.

### `PUT /api/catalog/products/:id` (`THU_KHO`, `QUAN_TRI`, UC07)
**Request:** Any updatable product fields (`ten_hang`, `nhom_hang`, `don_vi_tinh`, `gia_nhap`, `don_gia_ban`, `nha_cung_cap_id`, `nguong_ton_toi_thieu`, `mo_ta`, `trang_thai`).
**Response `200`:** Updated product object.

### `GET /api/catalog/suppliers` (All authenticated roles, UC08)
**Response `200`:** Array of `nha_cung_cap` rows.

### `POST /api/catalog/suppliers` (`THU_KHO`, `QUAN_TRI`, UC08)
**Request:** `{ ma_ncc, ten_ncc, dia_chi, so_dien_thoai, email, nguoi_lien_he }`
**Response `201`:** Created supplier object.

### `PUT /api/catalog/suppliers/:id` (`THU_KHO`, `QUAN_TRI`, UC08)
**Request:** Updatable supplier fields + `trang_thai` (`HOAT_DONG` | `NGUNG_HOP_TAC`).
**Response `200`:** Updated supplier object.

### `GET /api/catalog/dealers` (`KE_TOAN`, `TRUONG_PHONG_KD`, `THU_KHO`, `NHAN_VIEN_KHO`, `QUAN_TRI`, `DAI_LY` scoped to own `dai_ly_id`, UC09/UC24)
Query: `?search=&khu_vuc=&trang_thai=`
**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "ma_dai_ly": "DL-042",
      "ten_dai_ly": "Đại lý Minh Phát",
      "dia_chi": "128 Giải Phóng, Hoàng Mai, Hà Nội",
      "khu_vuc": "Miền Bắc",
      "so_dien_thoai": "0904200042",
      "email": "minhphat.dl042@gmail.com",
      "nguoi_lien_he": "Nguyễn Minh Phát",
      "han_muc": 300000000,
      "cong_no_hien_tai": 112000000,
      "cong_no_tam_tinh": 0,
      "han_muc_con_lai": 188000000,
      "trang_thai": "HOAT_DONG"
    }
  ]
}
```

### `POST /api/catalog/dealers` (`KE_TOAN`, `QUAN_TRI`, UC09)
**Request:** `{ ma_dai_ly, ten_dai_ly, dia_chi, khu_vuc, so_dien_thoai, email, nguoi_lien_he, han_muc }`
**Response `201`:** Created dealer object.

### `PUT /api/catalog/dealers/:id` (`KE_TOAN`, `QUAN_TRI`, UC09)
**Request:** Updatable dealer profile fields + `trang_thai` (`HOAT_DONG` | `KHOA`). Does not modify `cong_no_hien_tai` / `cong_no_tam_tinh`.
**Response `200`:** Updated dealer object.

### `PATCH /api/catalog/dealers/:id/credit-limit` (`TRUONG_PHONG_KD`, `QUAN_TRI`, UC24)
**Request:**
```json
{
  "han_muc": 350000000,
  "ghi_chu": "Tăng hạn mức quý 1/2027"
}
```
**Response `200`:** Updated dealer object + audit log `UPDATE_CREDIT_LIMIT`.

---

## 6. Inbound Module (`/api/inbound`)

### `GET /api/inbound` (`NHAN_VIEN_KHO`, `THU_KHO`, `QUAN_TRI`)
Query: `?kho_id=&trang_thai=&search=`
**Response `200`:** Array of `phieu_nhap` summaries with `ten_kho`, `ma_kho`, `ten_ncc`, `nguoi_tao_ten`, `nguoi_duyet_ten`, `so_dong`.

### `POST /api/inbound` (`NHAN_VIEN_KHO`, `THU_KHO`, `QUAN_TRI`, UC10 + UC11)
Validates every item has `ma_lo`, `han_su_dung > today`, `so_luong > 0`, `don_gia_nhap >= 0`. Creates `phieu_nhap` in `CHO_DUYET` + `ct_phieu_nhap` rows inside a transaction.
**Request:**
```json
{
  "kho_id": 1,
  "nha_cung_cap_id": 3,
  "ghi_chu": "Nhập lô mì tháng 12",
  "items": [
    {
      "hang_hoa_id": 16,
      "ma_lo": "LOT-ACE001-202612",
      "ngay_san_xuat": "2026-12-01",
      "han_su_dung": "2027-06-01",
      "so_luong": 100,
      "don_gia_nhap": 102000
    }
  ]
}
```
**Response `201`:** Created receipt with `items`.

### `GET /api/inbound/:id` (`NHAN_VIEN_KHO`, `THU_KHO`, `QUAN_TRI`)
**Response `200`:** Full receipt header + `items` array with SKU info.

### `POST /api/inbound/:id/approve` (`THU_KHO`, `QUAN_TRI`, UC12)
Inside `withTransaction`: locks `phieu_nhap` (`FOR UPDATE`), verifies `trang_thai === 'CHO_DUYET'`, inserts `lo_hang` (or links if same `ma_lo`), upserts `ton_kho.so_luong_kha_dung += so_luong`, updates `ct_phieu_nhap.lo_hang_id`, marks `phieu_nhap.trang_thai = 'DA_DUYET'`, writes `nhat_ky`.
**Response `200`:** Approved `phieu_nhap` with created/updated lots.

### `POST /api/inbound/:id/reject` (`THU_KHO`, `QUAN_TRI`, UC12)
**Request:** `{ "ly_do_tu_choi": "Hàng móp méo, sai quy cách" }`
**Response `200`:** Updated `phieu_nhap` with `trang_thai = 'TU_CHOI'`.

---

## 7. Inventory Module (`/api/inventory`)

### `GET /api/inventory/stock` (All authenticated roles, UC13)
Query: `?kho_id=&hang_hoa_id=&search=&only_available=true|false`
**Response `200`:**
```json
{
  "success": true,
  "data": [
    {
      "ton_kho_id": 1,
      "kho_id": 1,
      "ma_kho": "KHO-HN",
      "ten_kho": "Kho Hà Nội",
      "hang_hoa_id": 1,
      "ma_hang": "SKU-VNM-001",
      "ten_hang": "Sữa tươi tiệt trùng Vinamilk 100% Có đường (Thùng 48x180ml)",
      "don_vi_tinh": "Thùng",
      "don_gia_ban": 355000,
      "lo_hang_id": 1,
      "ma_lo": "LOT-VNM001-A",
      "ngay_nhap": "2026-07-21",
      "han_su_dung": "2026-12-26",
      "days_to_expiry": 8,
      "so_luong_kha_dung": 25,
      "so_luong_loi": 2
    }
  ]
}
```

### `GET /api/inventory/near-expiry` (`THU_KHO`, `NHAN_VIEN_KHO`, `TRUONG_PHONG_KD`, `QUAN_TRI`, UC15)
Query: `?days=30&kho_id=` (default `days=30`; UI highlights `<= 15` days as critical/Error and `16..30` days as Warn)
**Response `200`:** Same row shape as `/api/inventory/stock`, sorted by `han_su_dung ASC`, filtered to `so_luong_kha_dung > 0 AND han_su_dung <= DATE_ADD(CURDATE(), INTERVAL ? DAY)`.

### `GET /api/inventory/stocktakes` (`THU_KHO`, `NHAN_VIEN_KHO`, `QUAN_TRI`, UC14)
Query: `?kho_id=&trang_thai=`
**Response `200`:** Array of `phieu_kiem_ke` with nested `items` (or summary + `items` array).

### `POST /api/inventory/stocktakes` (`THU_KHO`, `NHAN_VIEN_KHO`, `QUAN_TRI`, UC14)
**Request:**
```json
{
  "kho_id": 1,
  "ghi_chu": "Kiểm kê cuối tháng",
  "items": [
    {
      "lo_hang_id": 1,
      "so_luong_thuc_te": 24,
      "ghi_chu": "Thiếu 1 thùng"
    }
  ]
}
```
Server reads `ton_kho.so_luong_kha_dung` as `so_luong_he_thong`, computes `chenh_lech = so_luong_thuc_te - so_luong_he_thong`, creates `phieu_kiem_ke` (`CHO_DUYET`).
**Response `201`:** Created stocktake with `items`.

### `POST /api/inventory/stocktakes/:id/approve` (`THU_KHO`, `QUAN_TRI`, UC14)
Inside `withTransaction`: locks `phieu_kiem_ke` and `ton_kho` rows, sets `ton_kho.so_luong_kha_dung = ct_kiem_ke.so_luong_thuc_te` (rejects if `< 0`), marks `DA_DUYET`, writes `nhat_ky`.
**Response `200`:** Approved stocktake object.

---

## 8. Orders & FEFO Delivery Module (`/api/orders`)

### `POST /api/orders/check-credit` (`DAI_LY`, `TRUONG_PHONG_KD`, `KE_TOAN`, `QUAN_TRI`, UC17)
If caller is `DAI_LY`, `dai_ly_id` is forced from `req.user.dai_ly_id`.
**Request:**
```json
{
  "dai_ly_id": 2,
  "items": [
    { "hang_hoa_id": 1, "so_luong": 30 }
  ]
}
```
Server computes `don_hang_moi` from DB `hang_hoa.don_gia_ban` (authoritative server pricing).
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "accepted": false,
    "dai_ly_id": 2,
    "ma_dai_ly": "DL-098",
    "ten_dai_ly": "Đại lý Hoàng Gia",
    "han_muc": 200000000,
    "cong_no_hien_tai": 190000000,
    "cong_no_tam_tinh": 0,
    "han_muc_con_lai": 10000000,
    "don_hang_moi": 10650000,
    "tong_du_no_du_kien": 200650000,
    "thieu_han_muc": 650000
  }
}
```

### `GET /api/orders` (All authenticated roles, UC20)
`DAI_LY` is automatically filtered to `dai_ly_id = req.user.dai_ly_id`.  
Query: `?trang_thai=&dai_ly_id=&kho_id=&search=`
**Response `200`:** Array of orders with `ma_dai_ly`, `ten_dai_ly`, `ma_kho`, `ten_kho`, `phieu_xuat_id`, `ma_phieu_xuat`, `so_mat_hang`.

### `POST /api/orders` (`DAI_LY`, `TRUONG_PHONG_KD`, `QUAN_TRI`, UC16 + UC17)
Inside `withTransaction`:
1. Locks `dai_ly` row (`SELECT ... FOR UPDATE`).
2. Validates `hang_hoa` active & total available stock across `kho_id` (if provided) or system-wide.
3. Checks `cong_no_hien_tai + cong_no_tam_tinh + tong_tien <= han_muc`. If exceeded -> rolls back and returns `400 CREDIT_LIMIT_EXCEEDED`.
4. Inserts `don_hang` (`CHO_DUYET`) + `ct_don_hang`, increments `dai_ly.cong_no_tam_tinh += tong_tien`, writes `nhat_ky`.
**Request:**
```json
{
  "dai_ly_id": 1,
  "kho_id": 1,
  "ghi_chu": "Giao trong tuần",
  "items": [
    { "hang_hoa_id": 1, "so_luong": 20 }
  ]
}
```
**Response `201`:** Created order with `items` and updated dealer credit snapshot.

### `GET /api/orders/:id` (All authenticated roles; `DAI_LY` only own orders)
**Response `200`:** Order header + `items` (`ct_don_hang` joined with `hang_hoa`) + `phieu_xuat` (if created, with `ct_phieu_xuat`).

### `POST /api/orders/:id/approve` (`TRUONG_PHONG_KD`, `QUAN_TRI`, UC18)
Optional body `{ "kho_id": 1 }` to assign warehouse if order had `kho_id = null`. Transitions `CHO_DUYET` -> `DA_DUYET` (`cong_no_tam_tinh` unchanged), logs `APPROVE_ORDER`.
**Response `200`:** Updated order object.

### `POST /api/orders/:id/reject` (`TRUONG_PHONG_KD`, `QUAN_TRI`, UC18)
Inside `withTransaction`: locks `don_hang` + `dai_ly`, verifies `CHO_DUYET`, transitions -> `TU_CHOI`, releases `dai_ly.cong_no_tam_tinh = GREATEST(0, cong_no_tam_tinh - don_hang.tong_tien)`, logs `REJECT_ORDER`.
**Request:** `{ "ly_do_tu_choi": "Tồn kho khu vực đang điều phối" }`
**Response `200`:** Updated order object.

### `POST /api/orders/:id/cancel` (`DAI_LY` own order, `TRUONG_PHONG_KD`, `QUAN_TRI`, UC19)
Allowed ONLY when `trang_thai IN ('CHO_DUYET', 'DA_DUYET')` (before shipment). Transitions -> `HUY` and releases `cong_no_tam_tinh`.
**Request:** `{ "ly_do": "Đại lý thay đổi kế hoạch nhập" }`
**Response `200`:** Updated order object.

### `GET /api/orders/:id/fefo-preview` (`THU_KHO`, `QUAN_TRI`, UC21 Step 1)
Query: `?kho_id=` (uses `don_hang.kho_id` if omitted).  
Reads `ton_kho` (`so_luong_kha_dung > 0` and `han_su_dung >= CURDATE()`), sorted by `han_su_dung ASC, ngay_nhap ASC` (`idx_fefo`), and computes exact FEFO lot split per SKU without mutating DB.
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "don_hang_id": 8,
    "ma_don": "DH-2026-0008",
    "kho_id": 1,
    "ma_kho": "KHO-HN",
    "can_fulfill": true,
    "allocations": [
      {
        "hang_hoa_id": 1,
        "ma_hang": "SKU-VNM-001",
        "ten_hang": "Sữa tươi tiệt trùng Vinamilk 100% Có đường (Thùng 48x180ml)",
        "so_luong_dat": 45,
        "so_luong_du_kien_xuat": 45,
        "thieu": 0,
        "lots": [
          {
            "lo_hang_id": 1,
            "ma_lo": "LOT-VNM001-A",
            "han_su_dung": "2026-12-26",
            "ngay_nhap": "2026-07-21",
            "ton_kha_dung": 25,
            "so_luong_xuat": 25
          },
          {
            "lo_hang_id": 2,
            "ma_lo": "LOT-VNM001-B",
            "han_su_dung": "2027-01-09",
            "ngay_nhap": "2026-09-19",
            "ton_kha_dung": 60,
            "so_luong_xuat": 20
          }
        ]
      }
    ]
  }
}
```

### `POST /api/orders/:id/ship` (`THU_KHO`, `QUAN_TRI`, UC21 Step 2 — Transaction Lock 2nd-check)
**Request:** `{ "kho_id": 1, "ghi_chu": "Xuất kho FEFO" }` (`kho_id` optional if set on order).  
Inside `withTransaction`:
1. Locks `don_hang` (`FOR UPDATE`), verifies `trang_thai === 'DA_DUYET'` and no existing `phieu_xuat` (`UNIQUE(don_hang_id)`).
2. Locks `ton_kho` rows (`FOR UPDATE`) sorted by `han_su_dung ASC, ngay_nhap ASC`, re-checks full order availability (all-or-nothing, no partial shipment). If short -> `ROLLBACK` + `400 INSUFFICIENT_STOCK`.
3. Deducts `ton_kho.so_luong_kha_dung`, creates `phieu_xuat` (`CHO_GIAO`) + `ct_phieu_xuat`, updates `don_hang.trang_thai = 'DA_XUAT_KHO'`, logs `CREATE_FEFO_SHIPMENT`.
**Response `201`:** Created `phieu_xuat` with `items` (`ct_phieu_xuat`).

### `GET /api/orders/shipments` (`THU_KHO`, `NHAN_VIEN_KHO`, `TRUONG_PHONG_KD`, `KE_TOAN`, `QUAN_TRI`, `DAI_LY` scoped, UC22/UC25)
Query: `?trang_thai=CHO_GIAO|DA_GIAO&kho_id=&dai_ly_id=`
**Response `200`:** Array of `phieu_xuat` joined with `don_hang`, `dai_ly`, `kho`, and `items` (`ct_phieu_xuat` + `lo_hang` + `hang_hoa`).

### `POST /api/orders/shipments/:id/deliver` (`NHAN_VIEN_KHO`, `QUAN_TRI`, UC22 + UC23)
Inside `withTransaction`:
1. Locks `phieu_xuat`, `don_hang`, and `dai_ly` (`FOR UPDATE`).
2. Verifies `phieu_xuat.trang_thai === 'CHO_GIAO'`; checks `cong_no` has no row for `(phieu_xuat_id, 'GHI_NO')` (also guarded by `UNIQUE(phieu_xuat_id, loai)`).
3. Updates `phieu_xuat.trang_thai = 'DA_GIAO'`, `ngay_giao = NOW()`, `nguoi_giao_id = req.user.id`; updates `don_hang.trang_thai = 'DA_GIAO'`.
4. Moves `dai_ly.cong_no_tam_tinh = GREATEST(0, cong_no_tam_tinh - don_hang.tong_tien)` and `dai_ly.cong_no_hien_tai += don_hang.tong_tien`.
5. Inserts `cong_no` (`loai = 'GHI_NO'`, `so_tien = don_hang.tong_tien`, `so_du_sau = new cong_no_hien_tai`), logs `CONFIRM_DELIVERY`.
**Response `200`:** Updated `phieu_xuat` + created `cong_no` entry.

---

## 9. Returns Module (`/api/returns`)

### `GET /api/returns` (`NHAN_VIEN_KHO`, `KE_TOAN`, `THU_KHO`, `QUAN_TRI`, `DAI_LY` scoped)
Query: `?trang_thai=&dai_ly_id=`
**Response `200`:** Array of `phieu_tra_hang` joined with `don_hang`, `phieu_xuat`, `dai_ly`, `kho`, and `items` (`ct_tra_hang`).

### `POST /api/returns` (`NHAN_VIEN_KHO`, `QUAN_TRI`, UC25)
**Request:**
```json
{
  "phieu_xuat_id": 4,
  "ly_do": "Hàng móp méo khi giao",
  "items": [
    {
      "hang_hoa_id": 1,
      "lo_hang_id": 3,
      "so_luong": 2,
      "tinh_trang": "HANG_LOI"
    }
  ]
}
```
Inside `withTransaction`:
1. Verifies `phieu_xuat.trang_thai === 'DA_GIAO'`.
2. For each item, verifies `(hang_hoa_id, lo_hang_id)` exists in `ct_phieu_xuat` and `so_luong <= delivered_qty - already_returned_qty` (excluding rejected returns).
3. Creates `phieu_tra_hang` (`CHO_XAC_NHAN_CONG_NO`) + `ct_tra_hang` using unit price from `ct_phieu_xuat.don_gia`.
4. Increments `ton_kho.so_luong_loi += so_luong` (if `tinh_trang === 'HANG_LOI'`) or `ton_kho.so_luong_kha_dung += so_luong` (if `tinh_trang === 'BAN_DUOC'`).
5. Logs `CREATE_RETURN`.
**Response `201`:** Created `phieu_tra_hang` with `items`.

### `POST /api/returns/:id/confirm-debt` (`KE_TOAN`, `QUAN_TRI`, UC26)
Inside `withTransaction`:
1. Locks `phieu_tra_hang` + `dai_ly` (`FOR UPDATE`). Verifies `trang_thai === 'CHO_XAC_NHAN_CONG_NO'`.
2. Inserts `cong_no` (`loai = 'DIEU_CHINH_TRA_HANG'`, guarded by `UNIQUE(phieu_tra_hang_id, loai)`).
3. Reduces `dai_ly.cong_no_hien_tai = GREATEST(0, cong_no_hien_tai - phieu_tra_hang.tong_tien_tra)`.
4. Updates `phieu_tra_hang.trang_thai = 'DA_DIEU_CHINH_CONG_NO'`, `nguoi_xac_nhan_id = req.user.id`, `ngay_xac_nhan = NOW()`, logs `CONFIRM_RETURN_DEBT`.
**Response `200`:** Updated `phieu_tra_hang` + `cong_no` entry + updated dealer debt.

### `POST /api/returns/:id/reject-debt` (`KE_TOAN`, `QUAN_TRI`, UC26)
**Request:** `{ "ly_do_tu_choi": "Chứng từ đối chiếu chưa khớp biên bản giao nhận" }`
Updates `phieu_tra_hang.trang_thai = 'TU_CHOI_DIEU_CHINH'`, logs `REJECT_RETURN_DEBT`.
**Response `200`:** Updated `phieu_tra_hang`.

---

## 10. Debt & Payments Module (`/api/debt`)

### `GET /api/debt/summary` (`KE_TOAN`, `TRUONG_PHONG_KD`, `QUAN_TRI`, `DAI_LY` scoped to own `dai_ly_id`, UC28)
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "totals": {
      "tong_han_muc": 4290000000,
      "tong_cong_no_hien_tai": 1502000000,
      "tong_cong_no_tam_tinh": 43830000,
      "tong_han_muc_kha_dung": 2744170000
    },
    "monthly_chart": [
      { "month": "2026-07", "ghi_no": 94400000, "thanh_toan": 155000000, "tra_hang": 0 }
    ],
    "dealers": [
      {
        "id": 1,
        "ma_dai_ly": "DL-042",
        "ten_dai_ly": "Đại lý Minh Phát",
        "khu_vuc": "Miền Bắc",
        "han_muc": 300000000,
        "cong_no_hien_tai": 112000000,
        "cong_no_tam_tinh": 0,
        "han_muc_con_lai": 188000000,
        "ty_le_su_dung": 37.33
      }
    ]
  }
}
```

### `GET /api/debt/ledger/:dealerId` (`KE_TOAN`, `TRUONG_PHONG_KD`, `QUAN_TRI`, `DAI_LY` own `dai_ly_id`, UC28)
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "dealer": {
      "id": 1,
      "ma_dai_ly": "DL-042",
      "ten_dai_ly": "Đại lý Minh Phát",
      "han_muc": 300000000,
      "cong_no_hien_tai": 112000000,
      "cong_no_tam_tinh": 0,
      "han_muc_con_lai": 188000000
    },
    "entries": [
      {
        "id": 8,
        "ma_giao_dich": "CN-2026-0008",
        "loai": "THANH_TOAN",
        "so_tien": 2600000,
        "so_du_sau": 112000000,
        "ngay_phat_sinh": "2026-12-13 10:00:00",
        "ma_don": null,
        "ma_phieu_xuat": null,
        "ma_phieu_tra": null,
        "ma_thanh_toan": "TT-2026-0004",
        "ghi_chu": "Thu tiền mặt TT-2026-0004"
      }
    ]
  }
}
```

### `POST /api/debt/payments` (`KE_TOAN`, `QUAN_TRI`, UC27)
**Request:**
```json
{
  "dai_ly_id": 2,
  "so_tien": 50000000,
  "hinh_thuc": "CHUYEN_KHOAN",
  "so_tham_chieu": "VCB-20261218-888",
  "ghi_chu": "Đại lý Hoàng Gia thanh toán công nợ"
}
```
Inside `withTransaction`: locks `dai_ly`, verifies `so_tien > 0`, inserts `thanh_toan`, reduces `dai_ly.cong_no_hien_tai = GREATEST(0, cong_no_hien_tai - so_tien)` (cannot pay beyond `cong_no_hien_tai` -> if `so_tien > cong_no_hien_tai`, return `400 VALIDATION_ERROR`), inserts `cong_no` (`loai = 'THANH_TOAN'`), logs `RECORD_PAYMENT`.
**Response `201`:** Created `thanh_toan` + `cong_no` + updated `dealer` credit snapshot.

---

## 11. Reports Module (`/api/reports`)

### `GET /api/reports/sales` (`TRUONG_PHONG_KD`, `KE_TOAN`, `QUAN_TRI`, UC29)
Query: `?from=&to=&kho_id=`
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "summary": {
      "tong_doanh_thu": 766050000,
      "tong_don_da_giao": 6,
      "gia_tri_trung_binh": 127675000
    },
    "by_warehouse": [
      { "kho_id": 1, "ma_kho": "KHO-HN", "ten_kho": "Kho Hà Nội", "doanh_thu": 294700000, "so_don": 4 }
    ],
    "top_products": [
      { "hang_hoa_id": 3, "ma_hang": "SKU-VNM-003", "ten_hang": "Sữa đặc Ông Thọ Đỏ", "so_luong": 210, "doanh_thu": 235200000 }
    ]
  }
}
```

### `GET /api/reports/inventory` (`TRUONG_PHONG_KD`, `THU_KHO`, `QUAN_TRI`, UC30)
Query: `?kho_id=`
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "summary": {
      "tong_ton_kha_dung": 8500,
      "tong_hang_loi": 9,
      "gia_tri_ton_kho": 2850000000,
      "so_lo_can_han_15d": 5,
      "so_lo_can_han_30d": 9
    },
    "by_warehouse": [
      { "kho_id": 1, "ma_kho": "KHO-HN", "ten_kho": "Kho Hà Nội", "ton_kha_dung": 3100, "ton_loi": 5, "gia_tri": 1100000000 }
    ],
    "low_stock": [
      { "hang_hoa_id": 4, "ma_hang": "SKU-VNM-004", "ten_hang": "...", "tong_ton": 180, "nguong_ton_toi_thieu": 35 }
    ]
  }
}
```

### `GET /api/reports/debt` (`KE_TOAN`, `TRUONG_PHONG_KD`, `QUAN_TRI`, UC31)
**Response `200`:**
```json
{
  "success": true,
  "data": {
    "summary": {
      "tong_han_muc": 4290000000,
      "tong_cong_no_hien_tai": 1502000000,
      "tong_cong_no_tam_tinh": 43830000,
      "so_dai_ly_canh_bao_80pct": 1
    },
    "dealers": [
      {
        "id": 2,
        "ma_dai_ly": "DL-098",
        "ten_dai_ly": "Đại lý Hoàng Gia",
        "khu_vuc": "Miền Trung",
        "han_muc": 200000000,
        "cong_no_hien_tai": 190000000,
        "cong_no_tam_tinh": 0,
        "han_muc_con_lai": 10000000,
        "ty_le_su_dung": 95.0,
        "risk_level": "HIGH"
      }
    ]
  }
}
```

### `GET /api/reports/export/excel` (`TRUONG_PHONG_KD`, `KE_TOAN`, `THU_KHO`, `QUAN_TRI`, UC29/UC30/UC31)
Query: `?type=sales|inventory|debt&from=&to=&kho_id=`  
Returns `.xlsx` binary stream (`Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="kinetic-erp-report-<type>.xlsx"`).
