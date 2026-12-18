export type RoleCode =
  | 'QUAN_TRI'
  | 'THU_KHO'
  | 'NHAN_VIEN_KHO'
  | 'KE_TOAN'
  | 'TRUONG_PHONG_KD'
  | 'DAI_LY';

export interface AuthUser {
  id: number;
  ho_ten: string;
  email: string;
  vai_tro_id?: number;
  vai_tro: RoleCode;
  ten_vai_tro: string;
  dai_ly_id: number | null;
  ma_dai_ly?: string | null;
  ten_dai_ly?: string | null;
  token_version?: number;
  trang_thai?: string;
}

export interface DemoAccount {
  label: string;
  sublabel: string;
  email: string;
  roleCode: RoleCode;
  highlight?: 'warn' | 'lime' | 'cobalt';
}

export const ROLE_META: Record<RoleCode, { name: string; short: string; badgeClass: string; defaultPath: string }> = {
  QUAN_TRI: {
    name: 'Quản trị hệ thống',
    short: 'Quản trị HT',
    badgeClass: 'bg-[#DBEAFE] text-[#1D4ED8]',
    defaultPath: '/admin',
  },
  THU_KHO: {
    name: 'Thủ kho',
    short: 'Thủ kho',
    badgeClass: 'bg-[#BEF264] text-[#0F172A]',
    defaultPath: '/inventory',
  },
  NHAN_VIEN_KHO: {
    name: 'Nhân viên kho',
    short: 'NV Kho',
    badgeClass: 'bg-[#ECFDF5] text-[#065F46]',
    defaultPath: '/delivery',
  },
  KE_TOAN: {
    name: 'Kế toán công nợ',
    short: 'Kế toán',
    badgeClass: 'bg-[#FEF3C7] text-[#92400E]',
    defaultPath: '/debt',
  },
  TRUONG_PHONG_KD: {
    name: 'Trưởng phòng KD',
    short: 'TP Kinh doanh',
    badgeClass: 'bg-[#E8EEFC] text-[#1D4ED8]',
    defaultPath: '/orders',
  },
  DAI_LY: {
    name: 'Đại lý phân phối',
    short: 'Đại lý',
    badgeClass: 'bg-[#FFE4E6] text-[#BE123C]',
    defaultPath: '/orders/new',
  },
};

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    label: 'Thủ kho',
    sublabel: 'Duyệt nhập, tồn kho & xuất FEFO',
    email: 'thukho@kinetic-erp.vn',
    roleCode: 'THU_KHO',
    highlight: 'lime',
  },
  {
    label: 'Đại lý Minh Phát DL-042',
    sublabel: 'Hạn mức 300M · Nợ 112M',
    email: 'daily.minhphat@kinetic-erp.vn',
    roleCode: 'DAI_LY',
    highlight: 'cobalt',
  },
  {
    label: 'Đại lý Hoàng Gia DL-098 (Sát trần)',
    sublabel: 'Hạn mức 200M · Nợ 190M',
    email: 'daily.hoanggia@kinetic-erp.vn',
    roleCode: 'DAI_LY',
    highlight: 'warn',
  },
  {
    label: 'Nhân viên kho',
    sublabel: 'Tạo nhập, kiểm kê, giao hàng & trả hàng',
    email: 'nvkho@kinetic-erp.vn',
    roleCode: 'NHAN_VIEN_KHO',
  },
  {
    label: 'Kế toán công nợ',
    sublabel: 'Thu tiền, xác nhận trả hàng & đại lý',
    email: 'ketoan@kinetic-erp.vn',
    roleCode: 'KE_TOAN',
  },
  {
    label: 'Trưởng phòng KD',
    sublabel: 'Duyệt đơn, hạn mức & báo cáo',
    email: 'tpkd@kinetic-erp.vn',
    roleCode: 'TRUONG_PHONG_KD',
  },
  {
    label: 'Quản trị HT',
    sublabel: 'Người dùng, nhật ký & sao lưu SQL',
    email: 'admin@kinetic-erp.vn',
    roleCode: 'QUAN_TRI',
  },
];
