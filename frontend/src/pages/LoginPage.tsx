import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, KeyRound, Lock, Mail, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEMO_ACCOUNTS, ROLE_META } from '../types';
import { ToastBanner } from '../components/KineticUI';

export const LoginPage: React.FC = () => {
  const { login, switchDemoAccount, user } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('thukho@kinetic-erp.vn');
  const [password, setPassword] = useState('Kinetic@2026');
  const [submitting, setSubmitting] = useState(false);
  const [busyChip, setBusyChip] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const loggedUser = await login(email.trim(), password);
      const target = ROLE_META[loggedUser.vai_tro]?.defaultPath || '/orders';
      navigate(target);
    } catch (err: any) {
      setError(err?.message || 'Đăng nhập thất bại. Vui lòng kiểm tra email và mật khẩu.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoClick = async (demoEmail: string) => {
    setError(null);
    setBusyChip(demoEmail);
    setEmail(demoEmail);
    setPassword('Kinetic@2026');
    try {
      const loggedUser = await switchDemoAccount(demoEmail);
      const target = ROLE_META[loggedUser.vai_tro]?.defaultPath || '/orders';
      navigate(target);
    } catch (err: any) {
      setError(err?.message || 'Không thể đăng nhập tài khoản demo.');
    } finally {
      setBusyChip(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F5FD] flex flex-col justify-center py-10 px-4">
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Hero / Login Form */}
        <div className="lg:col-span-5 kinetic-card p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-6">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-[#1D4ED8] border-2 border-[#0F172A] rounded-xl shadow-[3px_3px_0_#0F172A] flex items-center justify-center">
                  <Zap className="w-6 h-6 text-[#BEF264] fill-[#BEF264]" />
                </div>
                <div>
                  <div className="font-display font-extrabold text-xl tracking-tight text-[#0F172A]">
                    KINETIC <span className="text-[#1D4ED8]">ERP</span>
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-[#475569]">
                    WAREHOUSE &amp; DISTRIBUTION · 3 KHO
                  </div>
                </div>
              </div>
              <span className="kinetic-pill bg-[#BEF264] text-[#0F172A] font-mono">UC01</span>
            </div>

            <h1 className="font-display font-extrabold text-2xl text-[#0F172A] leading-tight">
              Đăng nhập Hệ thống
            </h1>
            <p className="text-sm text-[#475569] mt-1">
              Quản lý Kho 3 miền (HN · ĐN · HCM), xuất FEFO &amp; kiểm soát hạn mức tín dụng.
            </p>

            {error && (
              <div className="mt-4">
                <ToastBanner type="error" message={error} onClose={() => setError(null)} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0F172A] mb-1.5">
                  Email đăng nhập
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@kinetic-erp.vn"
                    className="kinetic-input pl-9"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0F172A] mb-1.5">
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="kinetic-input pl-9"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !!busyChip}
                className="kinetic-btn-primary w-full py-2.5 text-sm"
              >
                <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập vào KINETIC ERP'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="mt-6 pt-4 border-t-2 border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
            <Link
              to="/forgot-password"
              className="inline-flex items-center gap-1.5 font-bold text-[#1D4ED8] hover:underline"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Quên mật khẩu / OTP (UC03)
            </Link>
            {user ? (
              <Link
                to={ROLE_META[user.vai_tro]?.defaultPath || '/orders'}
                className="font-bold text-[#065F46] hover:underline"
              >
                Tiếp tục phiên ({user.ho_ten}) →
              </Link>
            ) : (
              <Link to="/password" className="font-semibold text-[#475569] hover:text-[#0F172A]">
                Đổi mật khẩu (UC02)
              </Link>
            )}
          </div>
        </div>

        {/* Right 1-Click Demo Role Switcher */}
        <div className="lg:col-span-7 kinetic-card-cobalt p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#BEF264] text-[#0F172A] border-2 border-[#0F172A] rounded-full text-xs font-extrabold shadow-[2px_2px_0_#0F172A]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>DEMO 1-CLICK · 6 VAI TRÒ &amp; ĐẠI LÝ TEST</span>
              </div>
              <span className="font-mono text-xs bg-[#0F172A] text-[#BEF264] px-2.5 py-1 rounded-md border border-white/20">
                PW: Kinetic@2026
              </span>
            </div>

            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-white mt-4">
              Chọn nhanh Vai trò Demo
            </h2>
            <p className="text-sm text-[#DBEAFE] mt-1">
              Nhấn vào bất kỳ thẻ vai trò nào bên dưới để đăng nhập trực tiếp với JWT thật từ máy chủ.
            </p>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DEMO_ACCOUNTS.map((acc) => {
                const isBusy = busyChip === acc.email;
                const cardStyle =
                  acc.highlight === 'warn'
                    ? 'bg-[#FEF3C7] text-[#0F172A]'
                    : acc.highlight === 'lime'
                    ? 'bg-[#BEF264] text-[#0F172A]'
                    : acc.highlight === 'cobalt'
                    ? 'bg-[#DBEAFE] text-[#0F172A]'
                    : 'bg-white text-[#0F172A]';

                return (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={!!busyChip || submitting}
                    onClick={() => handleDemoClick(acc.email)}
                    className={`text-left p-3.5 border-2 border-[#0F172A] rounded-xl shadow-[3px_3px_0_#0F172A] transition-all hover:-translate-y-0.5 active:translate-x-[2px] active:translate-y-[2px] ${cardStyle}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-sm">{acc.label}</span>
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 bg-white border border-[#0F172A] rounded">
                        {isBusy ? 'Đang vào...' : acc.roleCode}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-[#475569] mt-1">{acc.sublabel}</div>
                    <div className="font-mono text-[11px] font-semibold text-[#1D4ED8] mt-1.5">
                      {acc.email}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-white/20 flex flex-wrap items-center justify-between gap-3 text-xs text-[#DBEAFE]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#BEF264]" />
              <span>
                Kịch bản kiểm thử UC17: Chọn Hoàng Gia DL-098 (Sát trần 190M/200M) để test chặn tín dụng.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
