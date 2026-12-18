import React from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';

export type StatusTone = 'safe' | 'warn' | 'error' | 'cobalt' | 'lime' | 'neutral';

const TONE_MAP: Record<StatusTone, string> = {
  safe: 'bg-[#ECFDF5] text-[#065F46]',
  warn: 'bg-[#FEF3C7] text-[#92400E]',
  error: 'bg-[#FFE4E6] text-[#BE123C]',
  cobalt: 'bg-[#DBEAFE] text-[#1D4ED8]',
  lime: 'bg-[#BEF264] text-[#0F172A]',
  neutral: 'bg-[#E8EEFC] text-[#0F172A]',
};

const STATUS_LABEL_MAP: Record<string, { label: string; tone: StatusTone }> = {
  CHO_DUYET: { label: 'Chờ duyệt', tone: 'warn' },
  DA_DUYET: { label: 'Đã duyệt', tone: 'cobalt' },
  TU_CHOI: { label: 'Từ chối', tone: 'error' },
  DA_XUAT_KHO: { label: 'Đã xuất kho', tone: 'lime' },
  CHO_GIAO: { label: 'Chờ giao', tone: 'warn' },
  DA_GIAO: { label: 'Đã giao', tone: 'safe' },
  HUY: { label: 'Đã hủy', tone: 'error' },
  CHO_XAC_NHAN_CONG_NO: { label: 'Chờ XN công nợ', tone: 'warn' },
  DA_DIEU_CHINH_CONG_NO: { label: 'Đã giảm công nợ', tone: 'safe' },
  TU_CHOI_DIEU_CHINH: { label: 'Từ chối giảm nợ', tone: 'error' },
  DANG_KIEM_KE: { label: 'Đang kiểm kê', tone: 'warn' },
  HOAN_THANH: { label: 'Hoàn thành', tone: 'safe' },
  HOAT_DONG: { label: 'Hoạt động', tone: 'safe' },
  KHOA: { label: 'Đã khóa', tone: 'error' },
};

export const StatusPill: React.FC<{
  status?: string;
  tone?: StatusTone;
  label?: string;
  className?: string;
}> = ({ status, tone, label, className = '' }) => {
  const mapped = status ? STATUS_LABEL_MAP[status] : undefined;
  const finalTone = tone || mapped?.tone || 'neutral';
  const finalLabel = label || mapped?.label || status || '—';
  return <span className={`kinetic-pill ${TONE_MAP[finalTone]} ${className}`}>{finalLabel}</span>;
};

export const ToastBanner: React.FC<{
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
  onClose?: () => void;
}> = ({ type, message, onClose }) => {
  const styles = {
    success: 'bg-[#ECFDF5] text-[#065F46] border-[#0F172A]',
    error: 'bg-[#FFE4E6] text-[#BE123C] border-[#0F172A]',
    warning: 'bg-[#FEF3C7] text-[#92400E] border-[#0F172A]',
    info: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#0F172A]',
  }[type];

  const Icon = {
    success: CheckCircle2,
    error: XCircle,
    warning: AlertTriangle,
    info: Info,
  }[type];

  return (
    <div
      className={`flex items-start justify-between gap-3 px-4 py-3 border-2 rounded-xl shadow-[3px_3px_0_#0F172A] ${styles}`}
    >
      <div className="flex items-start gap-2.5 text-sm font-medium">
        <Icon className="w-5 h-5 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 rounded hover:bg-black/10"
          aria-label="Đóng thông báo"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-xl', children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/60 backdrop-blur-[1px]">
      <div
        className={`w-full ${maxWidth} bg-white border-2 border-[#0F172A] rounded-2xl shadow-[6px_6px_0_#0F172A] max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 bg-[#E8EEFC] border-b-2 border-[#0F172A]">
          <div>
            <h3 className="text-lg font-extrabold font-display text-[#0F172A]">{title}</h3>
            {subtitle && <p className="text-xs text-[#475569] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 bg-white border-2 border-[#0F172A] rounded-lg shadow-[2px_2px_0_#0F172A] hover:bg-[#FFE4E6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const LoadingBox: React.FC<{ label?: string }> = ({ label = 'Đang tải dữ liệu...' }) => (
  <div className="kinetic-card p-10 flex flex-col items-center justify-center gap-3 text-[#475569]">
    <Loader2 className="w-7 h-7 animate-spin text-[#1D4ED8]" />
    <span className="text-sm font-semibold">{label}</span>
  </div>
);

export const EmptyBox: React.FC<{ title: string; subtitle?: string; action?: React.ReactNode }> = ({
  title,
  subtitle,
  action,
}) => (
  <div className="kinetic-card p-10 text-center flex flex-col items-center justify-center gap-2">
    <p className="text-base font-bold font-display text-[#0F172A]">{title}</p>
    {subtitle && <p className="text-sm text-[#475569] max-w-md">{subtitle}</p>}
    {action && <div className="mt-3">{action}</div>}
  </div>
);

export const KpiCard: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'white' | 'cobalt' | 'lime' | 'warn' | 'error';
  icon?: React.ReactNode;
}> = ({ label, value, hint, tone = 'white', icon }) => {
  const bg = {
    white: 'bg-white text-[#0F172A]',
    cobalt: 'bg-[#1D4ED8] text-white',
    lime: 'bg-[#BEF264] text-[#0F172A]',
    warn: 'bg-[#FEF3C7] text-[#0F172A]',
    error: 'bg-[#FFE4E6] text-[#BE123C]',
  }[tone];

  const hintColor = tone === 'cobalt' ? 'text-[#DBEAFE]' : 'text-[#475569]';

  return (
    <div className={`border-2 border-[#0F172A] rounded-xl shadow-[4px_4px_0_#0F172A] p-4 ${bg}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider opacity-80">{label}</span>
        {icon && <div className="shrink-0">{icon}</div>}
      </div>
      <div className="mt-2 text-2xl font-extrabold font-display tracking-tight">{value}</div>
      {hint && <div className={`mt-1 text-xs font-medium ${hintColor}`}>{hint}</div>}
    </div>
  );
};
