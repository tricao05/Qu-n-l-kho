import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ChevronDown,
  ClipboardList,
  Database,
  KeyRound,
  Lock,
  LogOut,
  PackageCheck,
  PackagePlus,
  RotateCcw,
  Truck,
  Wallet,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEMO_ACCOUNTS, ROLE_META, RoleCode } from '../types';
import { Modal, ToastBanner } from './KineticUI';

interface NavItemConfig {
  id: string;
  label: string;
  path: string;
  matchPrefixes: string[];
  roles: RoleCode[];
  icon: React.ComponentType<{ className?: string }>;
  ucTag: string;
  getPathForRole?: (role: RoleCode) => string;
}

const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'inventory',
    label: 'Kho & Kiểm kê',
    path: '/inventory',
    matchPrefixes: ['/inventory'],
    roles: ['QUAN_TRI', 'THU_KHO', 'NHAN_VIEN_KHO', 'TRUONG_PHONG_KD', 'DAI_LY'],
    icon: Boxes,
    ucTag: 'UC13–15',
  },
  {
    id: 'inbound',
    label: 'Nhập kho',
    path: '/inbound',
    matchPrefixes: ['/inbound'],
    roles: ['QUAN_TRI', 'THU_KHO', 'NHAN_VIEN_KHO'],
    icon: PackagePlus,
    ucTag: 'UC10–12',
  },
  {
    id: 'orders',
    label: 'Đơn hàng & Đặt',
    path: '/orders',
    matchPrefixes: ['/orders'],
    roles: ['QUAN_TRI', 'DAI_LY', 'TRUONG_PHONG_KD', 'NHAN_VIEN_KHO', 'THU_KHO', 'KE_TOAN'],
    icon: ClipboardList,
    ucTag: 'UC16–20',
    getPathForRole: (role) => (role === 'DAI_LY' ? '/orders/new' : '/orders'),
  },
  {
    id: 'delivery',
    label: 'Xuất FEFO & Giao',
    path: '/delivery',
    matchPrefixes: ['/delivery'],
    roles: ['QUAN_TRI', 'NHAN_VIEN_KHO', 'THU_KHO'],
    icon: Truck,
    ucTag: 'UC21–23',
  },
  {
    id: 'returns',
    label: 'Trả hàng',
    path: '/returns',
    matchPrefixes: ['/returns'],
    roles: ['QUAN_TRI', 'NHAN_VIEN_KHO', 'KE_TOAN', 'THU_KHO', 'DAI_LY'],
    icon: RotateCcw,
    ucTag: 'UC25–26',
  },
  {
    id: 'debt',
    label: 'Công nợ',
    path: '/debt',
    matchPrefixes: ['/debt'],
    roles: ['QUAN_TRI', 'KE_TOAN', 'TRUONG_PHONG_KD', 'DAI_LY'],
    icon: Wallet,
    ucTag: 'UC27–28',
  },
  {
    id: 'reports',
    label: 'Báo cáo',
    path: '/reports',
    matchPrefixes: ['/reports'],
    roles: ['QUAN_TRI', 'TRUONG_PHONG_KD', 'KE_TOAN', 'THU_KHO'],
    icon: BarChart3,
    ucTag: 'UC29–31',
  },
  {
    id: 'master',
    label: 'Danh mục & QT',
    path: '/catalog',
    matchPrefixes: ['/catalog', '/dealers', '/admin'],
    roles: ['QUAN_TRI', 'THU_KHO', 'TRUONG_PHONG_KD', 'KE_TOAN', 'NHAN_VIEN_KHO'],
    icon: Database,
    ucTag: 'UC04–09·24',
    getPathForRole: (role) => {
      if (role === 'QUAN_TRI') return '/admin';
      if (role === 'TRUONG_PHONG_KD' || role === 'KE_TOAN') return '/dealers';
      return '/catalog';
    },
  },
];

interface PageMeta {
  title: string;
  ucBadge: string;
  subtitle: string;
}

const ROUTE_META: Array<{ match: (p: string) => boolean; meta: PageMeta }> = [
  {
    match: (p) => p === '/admin',
    meta: {
      title: 'Quản trị Hệ thống',
      ucBadge: 'UC04 · UC05 · UC06',
      subtitle: 'Tài khoản, phân quyền RBAC, nhật ký hệ thống & sao lưu SQL',
    },
  },
  {
    match: (p) => p === '/catalog',
    meta: {
      title: 'Danh mục Hàng hóa & NCC',
      ucBadge: 'UC07 · UC08',
      subtitle: 'Quản lý SKU FMCG, đơn giá, quy cách & nhà cung cấp',
    },
  },
  {
    match: (p) => p === '/dealers',
    meta: {
      title: 'Đại lý & Hạn mức Tín dụng',
      ucBadge: 'UC09 · UC24',
      subtitle: 'Hồ sơ đại lý 3 miền & cấu hình trần hạn mức công nợ',
    },
  },
  {
    match: (p) => p === '/inbound',
    meta: {
      title: 'Quản lý Nhập kho',
      ucBadge: 'UC10 · UC11 · UC12',
      subtitle: 'Lập phiếu nhập gắn Số lô + HSD bắt buộc & hàng đợi Thủ kho duyệt',
    },
  },
  {
    match: (p) => p === '/inventory',
    meta: {
      title: 'Tồn kho 3 Kho & Kiểm kê',
      ucBadge: 'UC13 · UC14 · UC15',
      subtitle: 'Theo dõi tồn theo lô, cảnh báo cận hạn ≤15d/≤30d & kiểm kê chênh lệch',
    },
  },
  {
    match: (p) => p === '/orders/new',
    meta: {
      title: 'Tạo Đơn hàng & Kiểm tra Hạn mức',
      ucBadge: 'UC16 · UC17',
      subtitle: 'Đặt hàng kèm kiểm soát hạn mức tín dụng thời gian thực',
    },
  },
  {
    match: (p) => p === '/orders',
    meta: {
      title: 'Quản lý Đơn hàng',
      ucBadge: 'UC18 · UC19 · UC20',
      subtitle: 'Vòng đời đơn hàng, hủy đơn trước giao & TPKD phê duyệt',
    },
  },
  {
    match: (p) => p === '/delivery',
    meta: {
      title: 'Xuất kho FEFO & Giao hàng',
      ucBadge: 'UC21 · UC22 · UC23',
      subtitle: 'Phân bổ lô ưu tiên hết hạn trước, khóa giao dịch & ghi sổ công nợ',
    },
  },
  {
    match: (p) => p === '/returns',
    meta: {
      title: 'Trả hàng & Điều chỉnh Công nợ',
      ucBadge: 'UC25 · UC26',
      subtitle: 'Phiếu trả từ phiếu xuất đã giao & Kế toán xác nhận giảm nợ',
    },
  },
  {
    match: (p) => p === '/debt',
    meta: {
      title: 'Công nợ & Thanh toán',
      ucBadge: 'UC27 · UC28',
      subtitle: 'Theo dõi công nợ 6 tháng, sổ cái đại lý & ghi nhận thu tiền mở khóa hạn mức',
    },
  },
  {
    match: (p) => p === '/reports',
    meta: {
      title: 'Báo cáo & Thống kê Điều hành',
      ucBadge: 'UC29 · UC30 · UC31',
      subtitle: 'Doanh thu kho/SKU, rủi ro tồn kho, công nợ quá hạn & xuất Excel/PDF',
    },
  },
  {
    match: (p) => p === '/password',
    meta: {
      title: 'Bảo mật & Đổi mật khẩu',
      ucBadge: 'UC02 · UC03',
      subtitle: 'Cập nhật mật khẩu tài khoản KINETIC ERP',
    },
  },
];

export const KineticShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, switchDemoAccount, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [switchingEmail, setSwitchingEmail] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  if (!user) return null;

  const roleCode = user.vai_tro;
  const roleInfo = ROLE_META[roleCode] || {
    name: user.ten_vai_tro || roleCode,
    short: roleCode,
    badgeClass: 'bg-[#DBEAFE] text-[#1D4ED8]',
    defaultPath: '/orders',
  };

  const pageMeta =
    ROUTE_META.find((r) => r.match(location.pathname))?.meta || {
      title: 'KINETIC ERP',
      ucBadge: 'ERP',
      subtitle: 'Hệ thống Quản lý Kho & Phân phối FMCG',
    };

  const handleQuickSwitch = async (email: string, targetRole: RoleCode) => {
    setSwitchingEmail(email);
    setSwitchError(null);
    try {
      const nextUser = await switchDemoAccount(email);
      setRoleModalOpen(false);
      const nextMeta = ROLE_META[nextUser.vai_tro || targetRole];
      navigate(nextMeta?.defaultPath || '/orders');
    } catch (err: any) {
      setSwitchError(err?.message || 'Không thể chuyển vai trò');
    } finally {
      setSwitchingEmail(null);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-[#F1F5FD] text-[#0F172A]">
      {/* Fixed 236px Left Sidebar */}
      <aside className="w-[236px] shrink-0 bg-white border-r-2 border-[#0F172A] flex flex-col justify-between sticky top-0 h-screen select-none">
        <div>
          <div className="p-4 border-b-2 border-[#0F172A] bg-[#E8EEFC]">
            <button
              type="button"
              onClick={() => setRoleModalOpen(true)}
              className="w-full flex items-center gap-2.5 text-left group"
              title="Đổi vai trò nhanh hoặc về màn hình đăng nhập"
            >
              <div className="w-9 h-9 bg-[#1D4ED8] border-2 border-[#0F172A] rounded-lg shadow-[2px_2px_0_#0F172A] flex items-center justify-center group-hover:bg-[#1E40AF]">
                <Zap className="w-5 h-5 text-[#BEF264] fill-[#BEF264]" />
              </div>
              <div className="min-w-0">
                <div className="font-display font-extrabold text-base tracking-tight text-[#0F172A] leading-none">
                  KINETIC <span className="text-[#1D4ED8]">ERP</span>
                </div>
                <div className="font-mono text-[10px] font-semibold text-[#475569] mt-1">
                  STYLE 05 · v2.6
                </div>
              </div>
            </button>
          </div>

          {/* 8 Free-Roam Navigation Items */}
          <nav className="p-3 space-y-1.5 overflow-y-auto max-h-[calc(100vh-165px)]">
            <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-[#475569]">
              Phân hệ nghiệp vụ
            </div>
            {NAV_ITEMS.map((item) => {
              const allowed = item.roles.includes(roleCode);
              const isActive = item.matchPrefixes.some((prefix) =>
                location.pathname.startsWith(prefix)
              );
              const Icon = item.icon;
              const targetPath = item.getPathForRole ? item.getPathForRole(roleCode) : item.path;

              if (!allowed) {
                return (
                  <div
                    key={item.id}
                    title={`Vai trò ${roleInfo.short} không có quyền truy cập ${item.label}`}
                    className="flex items-center justify-between px-3 py-2.5 rounded-lg border-2 border-transparent text-[#94A3B8] opacity-60 cursor-not-allowed"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="text-xs font-semibold truncate">{item.label}</span>
                    </div>
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  </div>
                );
              }

              return (
                <NavLink
                  key={item.id}
                  to={targetPath}
                  className={() =>
                    `flex items-center justify-between px-3 py-2.5 rounded-lg border-2 transition-all ${
                      isActive
                        ? 'bg-[#1D4ED8] text-white border-[#0F172A] shadow-[3px_3px_0_#0F172A]'
                        : 'bg-white text-[#0F172A] border-transparent hover:border-[#0F172A] hover:bg-[#F1F5FD]'
                    }`
                  }
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-[13px] font-bold truncate">{item.label}</span>
                  </div>
                  {isActive ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#BEF264] border border-[#0F172A] shrink-0" />
                  ) : (
                    <span className="font-mono text-[10px] text-[#475569]">{item.ucTag}</span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* 3-Warehouse Footer */}
        <div className="p-3 border-t-2 border-[#0F172A] bg-[#F1F5FD]">
          <div className="flex items-center justify-between px-2 py-1.5 bg-white border-2 border-[#0F172A] rounded-lg shadow-[2px_2px_0_#0F172A]">
            <div className="flex items-center gap-1.5">
              <PackageCheck className="w-3.5 h-3.5 text-[#1D4ED8]" />
              <span className="font-mono text-[11px] font-bold text-[#0F172A]">HN · ĐN · HCM</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#065F46]">
              <span className="w-2 h-2 rounded-full bg-[#10B981]" />
              3 KHO
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between px-1">
            <Link to="/login" className="text-[11px] font-semibold text-[#1D4ED8] hover:underline">
              ← Màn hình Đăng nhập
            </Link>
            <Link
              to="/password"
              className="text-[11px] font-semibold text-[#475569] hover:text-[#0F172A]"
              title="Đổi mật khẩu (UC02)"
            >
              Mật khẩu
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b-2 border-[#0F172A] px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-extrabold font-display text-[#0F172A] tracking-tight">
                {pageMeta.title}
              </h1>
              <span className="kinetic-pill bg-[#E8EEFC] text-[#1D4ED8] font-mono">
                {pageMeta.ucBadge}
              </span>
            </div>
            <p className="text-xs text-[#475569] mt-0.5 truncate">{pageMeta.subtitle}</p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="hidden sm:flex flex-col items-end mr-1">
              <span className="text-xs font-bold text-[#0F172A]">{user.ho_ten}</span>
              <span className="font-mono text-[11px] text-[#475569]">
                {user.ma_dai_ly ? `${user.ma_dai_ly} · ` : ''}
                {user.email}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setRoleModalOpen(true)}
              className={`kinetic-pill ${roleInfo.badgeClass} py-1.5 px-3 cursor-pointer hover:brightness-95`}
              title="Nhấn để chuyển nhanh giữa 6 vai trò & tài khoản demo"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>{roleInfo.short}</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            <Link
              to="/password"
              className="kinetic-btn-secondary py-1.5 px-2.5 text-xs"
              title="Đổi mật khẩu (UC02)"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Đổi MK</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="kinetic-btn-danger py-1.5 px-3 text-xs"
              title="Đăng xuất khỏi phiên làm việc"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </header>

        {/* Sub-navigation bars for grouped modules */}
        {(location.pathname.startsWith('/catalog') ||
          location.pathname.startsWith('/dealers') ||
          location.pathname.startsWith('/admin')) && (
          <div className="bg-[#E8EEFC] border-b-2 border-[#0F172A] px-6 py-2 flex flex-wrap items-center gap-2 no-print">
            <NavLink
              to="/catalog"
              className={({ isActive }) =>
                `kinetic-pill px-3 py-1 ${
                  isActive ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
                }`
              }
            >
              Hàng hóa &amp; NCC (UC07–08)
            </NavLink>
            {(roleCode === 'QUAN_TRI' ||
              roleCode === 'TRUONG_PHONG_KD' ||
              roleCode === 'KE_TOAN' ||
              roleCode === 'THU_KHO' ||
              roleCode === 'NHAN_VIEN_KHO') && (
              <NavLink
                to="/dealers"
                className={({ isActive }) =>
                  `kinetic-pill px-3 py-1 ${
                    isActive ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
                  }`
                }
              >
                Đại lý &amp; Hạn mức (UC09 · UC24)
              </NavLink>
            )}
            {roleCode === 'QUAN_TRI' && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `kinetic-pill px-3 py-1 ${
                    isActive ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
                  }`
                }
              >
                Quản trị HT (UC04–06)
              </NavLink>
            )}
          </div>
        )}

        {location.pathname.startsWith('/orders') && (
          <div className="bg-[#E8EEFC] border-b-2 border-[#0F172A] px-6 py-2 flex flex-wrap items-center gap-2 no-print">
            <NavLink
              to="/orders"
              end
              className={({ isActive }) =>
                `kinetic-pill px-3 py-1 ${
                  isActive ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
                }`
              }
            >
              Danh sách Đơn hàng (UC18–20)
            </NavLink>
            {(roleCode === 'DAI_LY' || roleCode === 'TRUONG_PHONG_KD' || roleCode === 'QUAN_TRI') && (
              <NavLink
                to="/orders/new"
                className={({ isActive }) =>
                  `kinetic-pill px-3 py-1 ${
                    isActive ? 'bg-[#BEF264] text-[#0F172A]' : 'bg-white text-[#0F172A]'
                  }`
                }
              >
                + Tạo đơn &amp; Kiểm tra Tín dụng (UC16–17)
              </NavLink>
            )}
          </div>
        )}

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Role Quick-Switch Modal */}
      <Modal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title="Chuyển nhanh Vai trò & Tài khoản Demo"
        subtitle="Sử dụng mật khẩu mặc định Kinetic@2026 để trải nghiệm ngay 6 vai trò RBAC"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {switchError && <ToastBanner type="error" message={switchError} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {DEMO_ACCOUNTS.map((acc) => {
              const isCurrent = user.email === acc.email;
              const isBusy = switchingEmail === acc.email;
              return (
                <button
                  key={acc.email}
                  type="button"
                  disabled={!!switchingEmail}
                  onClick={() => handleQuickSwitch(acc.email, acc.roleCode)}
                  className={`text-left p-3.5 border-2 border-[#0F172A] rounded-xl shadow-[3px_3px_0_#0F172A] transition-all hover:-translate-y-0.5 ${
                    isCurrent
                      ? 'bg-[#DBEAFE]'
                      : acc.highlight === 'warn'
                      ? 'bg-[#FEF3C7]'
                      : acc.highlight === 'lime'
                      ? 'bg-[#ECFDF5]'
                      : 'bg-white hover:bg-[#F1F5FD]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-[#0F172A]">{acc.label}</span>
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 bg-white border border-[#0F172A] rounded">
                      {isBusy ? 'Đang vào...' : isCurrent ? 'Đang chọn' : acc.roleCode}
                    </span>
                  </div>
                  <div className="text-xs text-[#475569] mt-1">{acc.sublabel}</div>
                  <div className="font-mono text-[11px] text-[#1D4ED8] mt-1.5">{acc.email}</div>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0]">
            <Link
              to="/login"
              onClick={() => setRoleModalOpen(false)}
              className="text-xs font-bold text-[#1D4ED8] hover:underline"
            >
              Mở trang Đăng nhập đầy đủ (/login)
            </Link>
            <button
              type="button"
              onClick={() => setRoleModalOpen(false)}
              className="kinetic-btn-secondary py-1.5 px-3 text-xs"
            >
              Đóng
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
