import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ToastBanner } from '../components/KineticUI';

export const PasswordPage: React.FC<{ initialTab?: 'change' | 'forgot' }> = ({
  initialTab = 'change',
}) => {
  const { user, updateToken } = useAuth();
  const [tab, setTab] = useState<'change' | 'forgot'>(user ? initialTab : 'forgot');

  // UC02 Change Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changeBusy, setChangeBusy] = useState(false);

  // UC03 Forgot Password
  const [forgotEmail, setForgotEmail] = useState('thukho@kinetic-erp.vn');
  const [otpCode, setOtpCode] = useState('');
  const [demoOtpBanner, setDemoOtpBanner] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [step, setStep] = useState<'request' | 'reset'>('request');

  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(
    null
  );

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (newPassword !== confirmPassword) {
      setNotice({ type: 'error', message: 'Mật khẩu mới và xác nhận mật khẩu không khớp.' });
      return;
    }
    if (newPassword.length < 6) {
      setNotice({ type: 'error', message: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
      return;
    }
    setChangeBusy(true);
    try {
      const res = await api.post<any>('/api/auth/change-password', {
        mat_khau_cu: currentPassword,
        mat_khau_moi: newPassword,
      });
      const data = res?.data || res;
      if (data?.token) {
        updateToken(data.token);
      }
      setNotice({
        type: 'success',
        message: data?.message || 'Đổi mật khẩu thành công (UC02). Token phiên mới đã được cập nhật.',
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể đổi mật khẩu.' });
    } finally {
      setChangeBusy(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setDemoOtpBanner(null);
    setForgotBusy(true);
    try {
      const res = await api.post<any>('/api/auth/forgot-password/request', {
        email: forgotEmail.trim(),
      });
      const data = res?.data || res;
      const extractedOtp = data?.demo_otp || res?.demo_otp;
      if (extractedOtp) {
        setDemoOtpBanner(String(extractedOtp));
        setOtpCode(String(extractedOtp));
      }
      setStep('reset');
      setNotice({
        type: 'success',
        message: data?.message || 'Đã tạo mã OTP 6 chữ số. Vui lòng nhập OTP để đặt lại mật khẩu.',
      });
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể gửi yêu cầu OTP.' });
    } finally {
      setForgotBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (otpCode.trim().length !== 6) {
      setNotice({ type: 'error', message: 'Mã OTP phải gồm đúng 6 chữ số.' });
      return;
    }
    setForgotBusy(true);
    try {
      const res = await api.post<any>('/api/auth/forgot-password/reset', {
        email: forgotEmail.trim(),
        otp_code: otpCode.trim(),
        mat_khau_moi: resetPassword,
      });
      const data = res?.data || res;
      setNotice({
        type: 'success',
        message: data?.message || 'Đặt lại mật khẩu thành công (UC03). Bạn có thể đăng nhập ngay.',
      });
      setResetPassword('');
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.' });
    } finally {
      setForgotBusy(false);
    }
  };

  const content = (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('change');
              setNotice(null);
            }}
            className={`kinetic-pill px-3.5 py-1.5 cursor-pointer ${
              tab === 'change' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
            }`}
          >
            Đổi mật khẩu (UC02)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('forgot');
              setNotice(null);
            }}
            className={`kinetic-pill px-3.5 py-1.5 cursor-pointer ${
              tab === 'forgot' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
            }`}
          >
            Quên mật khẩu · OTP 6 số (UC03)
          </button>
        </div>

        <Link to="/login" className="kinetic-btn-secondary py-1.5 px-3 text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          Về Đăng nhập
        </Link>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {tab === 'change' ? (
        <div className="kinetic-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display font-extrabold text-lg">Đổi mật khẩu tài khoản</h2>
              <p className="text-xs text-[#475569]">
                {user
                  ? `Đang đăng nhập: ${user.ho_ten} (${user.email})`
                  : 'Bạn cần đăng nhập trước khi sử dụng chức năng Đổi mật khẩu.'}
              </p>
            </div>
            <span className="kinetic-pill bg-[#BEF264] text-[#0F172A] font-mono">UC02</span>
          </div>

          {!user ? (
            <div className="p-4 bg-[#FEF3C7] border-2 border-[#0F172A] rounded-xl text-sm">
              Vui lòng{' '}
              <Link to="/login" className="font-bold underline text-[#1D4ED8]">
                đăng nhập
              </Link>{' '}
              để đổi mật khẩu hiện tại, hoặc chuyển sang tab <b>Quên mật khẩu · OTP</b>.
            </div>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase mb-1">Mật khẩu hiện tại</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="kinetic-input"
                  placeholder="Nhập mật khẩu đang dùng"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Mật khẩu mới</label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="kinetic-input"
                    placeholder="Tối thiểu 6 ký tự"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Xác nhận mật khẩu mới</label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="kinetic-input"
                    placeholder="Nhập lại mật khẩu mới"
                  />
                </div>
              </div>
              <button type="submit" disabled={changeBusy} className="kinetic-btn-primary">
                <ShieldCheck className="w-4 h-4" />
                <span>{changeBusy ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}</span>
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="kinetic-card p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display font-extrabold text-lg">Khôi phục mật khẩu qua OTP 6 chữ số</h2>
              <p className="text-xs text-[#475569]">
                Nhập email tài khoản để nhận mã OTP xác thực 6 chữ số (Demo hiển thị trực tiếp OTP).
              </p>
            </div>
            <span className="kinetic-pill bg-[#DBEAFE] text-[#1D4ED8] font-mono">UC03</span>
          </div>

          {demoOtpBanner && (
            <div className="p-4 bg-[#BEF264] border-2 border-[#0F172A] rounded-xl shadow-[3px_3px_0_#0F172A] flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
                  Hộp thư OTP Demo (Giả lập Email)
                </div>
                <div className="text-xs text-[#0F172A] mt-0.5">
                  Mã OTP 6 chữ số cho <b>{forgotEmail}</b>:
                </div>
              </div>
              <div className="font-mono text-2xl font-extrabold tracking-widest bg-white px-4 py-1.5 border-2 border-[#0F172A] rounded-lg">
                {demoOtpBanner}
              </div>
            </div>
          )}

          <form onSubmit={handleRequestOtp} className="flex flex-col sm:flex-row gap-3 items-end">
            <div className="flex-1 w-full">
              <label className="block text-xs font-bold uppercase mb-1">Email tài khoản</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="kinetic-input pl-9"
                  placeholder="thukho@kinetic-erp.vn"
                />
              </div>
            </div>
            <button type="submit" disabled={forgotBusy} className="kinetic-btn-lime whitespace-nowrap">
              <KeyRound className="w-4 h-4" />
              <span>{forgotBusy ? 'Đang gửi...' : 'Gửi mã OTP 6 số'}</span>
            </button>
          </form>

          {step === 'reset' && (
            <form onSubmit={handleResetPassword} className="pt-4 border-t-2 border-[#E2E8F0] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Mã OTP (6 chữ số)</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    className="kinetic-input font-mono text-lg tracking-widest"
                    placeholder="123456"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Mật khẩu mới</label>
                  <input
                    type="password"
                    required
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    className="kinetic-input"
                    placeholder="Nhập mật khẩu mới"
                  />
                </div>
              </div>
              <button type="submit" disabled={forgotBusy} className="kinetic-btn-primary">
                <CheckCircle2 className="w-4 h-4" />
                <span>{forgotBusy ? 'Đang xác nhận...' : 'Xác nhận OTP & Đặt lại mật khẩu'}</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );

  if (user) {
    return content;
  }

  return <div className="min-h-screen bg-[#F1F5FD] py-10 px-4">{content}</div>;
};
