# Quản lý kho – KINETIC ERP (31 Use Cases)

Hệ thống Quản lý Kho & Phân phối Hàng tiêu dùng (Modular Monolith) xây dựng với **React + Vite + TailwindCSS**, **Node.js + Express + TypeScript** và **MySQL 8.0 InnoDB**.

## Tính năng cốt lõi (31 Use Cases · 6 Vai trò)
- **Tài khoản & Bảo mật (`UC01`–`UC06`):** Đăng nhập JWT + `token_version`, Đổi mật khẩu, Quên mật khẩu OTP, Quản lý tài khoản RBAC 6 vai trò, Nhật ký hệ thống (`nhat_ky`), Sao lưu & Phục hồi SQL (`mysqldump` / `mysql`).
- **Danh mục & Hạn mức (`UC07`–`UC09`, `UC24`):** Quản lý Hàng hóa, Nhà cung cấp, Đại lý và Thiết lập hạn mức công nợ.
- **Nhập kho, Tồn kho & Kiểm kê (`UC10`–`UC15`):** Tạo phiếu nhập bắt buộc ghi Lô & Hạn sử dụng (`UC11`), Duyệt phiếu nhập (`UC12`), Tra cứu tồn 3 kho (`KHO-HN`, `KHO-DN`, `KHO-HCM`), Cảnh báo cận hạn (`UC15`), Kiểm kê đối soát (`UC14`).
- **Đặt hàng, Duyệt, Xuất FEFO & Giao (`UC16`–`UC23`):** Kiểm tra hạn mức bằng khóa dòng `FOR UPDATE` (`UC17`), Duyệt/Từ chối/Hủy giải phóng công nợ tạm tính (`UC18`–`UC19`), Xuất kho FEFO kiểm tra tồn 2 lần toàn đơn (`UC21`), Xác nhận giao hàng & chuyển nợ chính thức idempotent (`UC22`–`UC23`).
- **Trả hàng, Công nợ & Báo cáo (`UC25`–`UC31`):** Tiếp nhận hàng trả khớp lô (`UC25`), Kế toán xác nhận/từ chối giảm nợ (`UC26`), Ghi nhận thanh toán sau (`UC27`), Tra cứu sổ cái công nợ (`UC28`), Báo cáo Doanh số / Tồn kho / Công nợ + Xuất Excel `.xlsx` (`UC29`–`UC31`).

## Cài đặt & Chạy nhanh

1. Tạo file cấu hình `backend/.env` từ `backend/.env.example` và điền thông tin MySQL 8 local (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME=kinetic_erp`).
2. Cài đặt gói và khởi tạo CSDL mẫu:
   ```bash
   npm install
   cd backend && npm install && cd ../frontend && npm install && cd ..
   npm run db:setup
   ```
3. Chạy đồng thời Backend (`:4000`) & Frontend (`:5173`):
   ```bash
   npm run dev
   ```
4. Chạy bộ kiểm thử tự động tích hợp & tranh chấp đồng thời:
   ```bash
   cd backend && npm test
   ```

## Tài khoản Demo (Mật khẩu chung: `Kinetic@2026`)
- `admin@kinetic-erp.vn` — Quản trị hệ thống (`QUAN_TRI`)
- `thukho@kinetic-erp.vn` — Thủ kho (`THU_KHO`)
- `nvkho@kinetic-erp.vn` — Nhân viên kho (`NHAN_VIEN_KHO`)
- `ketoan@kinetic-erp.vn` — Kế toán công nợ (`KE_TOAN`)
- `tpkd@kinetic-erp.vn` — Trưởng phòng kinh doanh (`TRUONG_PHONG_KD`)
- `daily.minhphat@kinetic-erp.vn` — Đại lý Minh Phát (`DL-042`, đủ hạn mức)
- `daily.hoanggia@kinetic-erp.vn` — Đại lý Hoàng Gia (`DL-098`, sát trần hạn mức)
