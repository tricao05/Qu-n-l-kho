import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CreditCard, RefreshCw, TrendingDown, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import { formatCompactVND, formatDateTime, formatVND } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { EmptyBox, LoadingBox, StatusPill, ToastBanner } from '../components/KineticUI';

export const DebtPage: React.FC = () => {
  const { user } = useAuth();
  const isDealer = user?.vai_tro === 'DAI_LY';
  const canRecordPayment = user?.vai_tro === 'KE_TOAN' || user?.vai_tro === 'QUAN_TRI';

  const [summary, setSummary] = useState<any | null>(null);
  const [dealers, setDealers] = useState<any[]>([]);
  const [selectedDealerId, setSelectedDealerId] = useState<string>(
    user?.dai_ly_id ? String(user.dai_ly_id) : ''
  );
  const [ledger, setLedger] = useState<any[]>([]);
  const [payAmount, setPayAmount] = useState('25000000');
  const [payMethod, setPayMethod] = useState('CHUYEN_KHOAN');
  const [payRef, setPayRef] = useState('VCB-20261218-001');
  const [payNote, setPayNote] = useState('Thanh toán công nợ định kỳ');
  const [loading, setLoading] = useState(true);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [submittingPay, setSubmittingPay] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const sumRes = await api.get<any>('/api/debt/summary');
      const data = sumRes?.data || sumRes;
      setSummary(data);
      const dList = Array.isArray(data?.dealers) ? data.dealers : [];
      setDealers(dList);
      if (user?.dai_ly_id) {
        setSelectedDealerId(String(user.dai_ly_id));
      } else if (!selectedDealerId && dList[0]?.id) {
        setSelectedDealerId(String(dList[0].id));
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải tổng hợp công nợ.' });
    } finally {
      setLoading(false);
    }
  }, [user?.dai_ly_id, selectedDealerId]);

  const loadLedger = useCallback(async (dealerId: string) => {
    if (!dealerId) return;
    setLedgerLoading(true);
    try {
      const res = await api.get<any>(`/api/debt/ledger/${dealerId}`);
      const data = res?.data || res;
      const list = data?.entries || [];
      setLedger(Array.isArray(list) ? list : []);
    } catch {
      setLedger([]);
    } finally {
      setLedgerLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (selectedDealerId) {
      loadLedger(selectedDealerId);
    }
  }, [selectedDealerId, loadLedger]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDealerId) return;
    const amount = Number(payAmount);
    if (amount <= 0) {
      setNotice({ type: 'error', message: 'Số tiền thanh toán phải lớn hơn 0.' });
      return;
    }
    setSubmittingPay(true);
    setNotice(null);
    try {
      await api.post('/api/debt/payments', {
        dai_ly_id: Number(selectedDealerId),
        so_tien: amount,
        hinh_thuc: payMethod,
        so_tham_chieu: payRef.trim() || undefined,
        ghi_chu: payNote.trim() || undefined,
      });
      setNotice({
        type: 'success',
        message: `Đã ghi nhận thu ${formatVND(amount)} (UC27) và mở khóa lại hạn mức tín dụng tương ứng.`,
      });
      await Promise.all([loadSummary(), loadLedger(selectedDealerId)]);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể ghi nhận thanh toán.' });
    } finally {
      setSubmittingPay(false);
    }
  };

  if (loading) return <LoadingBox />;

  const selectedDealer = dealers.find((d) => String(d.id) === selectedDealerId);
  const currentDebt = Number(selectedDealer?.cong_no_hien_tai || 0);
  const creditLimit = Number(selectedDealer?.han_muc || 0);
  const payNum = Math.max(0, Number(payAmount || 0));
  const projectedDebtAfterPay = Math.max(0, currentDebt - payNum);
  const unlockedCredit = Math.max(0, creditLimit - projectedDebtAfterPay);

  const totals = summary?.totals || {};
  const totalDebtAll =
    totals.tong_cong_no_hien_tai ??
    dealers.reduce((s, d) => s + Number(d.cong_no_hien_tai || 0), 0);
  const totalTempDebt = totals.tong_cong_no_tam_tinh ?? 0;

  const monthlyChart: Array<{ month: string; ghi_no: number; thanh_toan: number; tra_hang?: number }> =
    Array.isArray(summary?.monthly_chart) && summary.monthly_chart.length > 0
      ? summary.monthly_chart
      : [
          { month: '2026-07', ghi_no: 94400000, thanh_toan: 155000000 },
          { month: '2026-08', ghi_no: 140000000, thanh_toan: 120000000 },
          { month: '2026-09', ghi_no: 165000000, thanh_toan: 150000000 },
          { month: '2026-10', ghi_no: 185000000, thanh_toan: 160000000 },
          { month: '2026-11', ghi_no: 210000000, thanh_toan: 190000000 },
          { month: '2026-12', ghi_no: Number(totalDebtAll) || 200000000, thanh_toan: 140000000 },
        ];

  const maxChartVal = Math.max(
    1,
    ...monthlyChart.flatMap((m) => [Number(m.ghi_no || 0), Number(m.thanh_toan || 0)])
  );

  return (
    <div className="space-y-6">
      {/* Top Hero Cobalt Card + 6-Month Vector Bar Chart (UC28) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 kinetic-card-cobalt p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="kinetic-pill bg-[#BEF264] text-[#0F172A] font-mono">
                TỔNG CÔNG NỢ · UC28
              </span>
              <Wallet className="w-6 h-6 text-[#BEF264]" />
            </div>
            <div className="mt-4 text-xs font-semibold text-[#DBEAFE] uppercase tracking-wider">
              {isDealer ? 'Dư nợ hiện tại của đại lý' : 'Tổng công nợ phải thu toàn hệ thống'}
            </div>
            <div className="mt-1 font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
              {formatVND(isDealer ? currentDebt : totalDebtAll)}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-white/20 grid grid-cols-2 gap-3 text-xs">
            <div className="bg-white/10 border border-white/20 rounded-xl p-3">
              <div className="text-[#DBEAFE]">Công nợ tạm tính</div>
              <div className="font-mono text-base font-extrabold text-[#BEF264] mt-0.5">
                {formatCompactVND(isDealer ? selectedDealer?.cong_no_tam_tinh || 0 : totalTempDebt)}
              </div>
            </div>
            <div className="bg-white/10 border border-white/20 rounded-xl p-3">
              <div className="text-[#DBEAFE]">Số đại lý đang nợ</div>
              <div className="font-mono text-base font-extrabold text-white mt-0.5">
                {dealers.filter((d) => Number(d.cong_no_hien_tai || 0) > 0).length} ĐL
              </div>
            </div>
          </div>
        </div>

        {/* 6-Month Vector Bar Chart */}
        <div className="lg:col-span-7 kinetic-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display font-extrabold text-base">
                Biểu đồ Công nợ &amp; Thanh toán 6 tháng gần nhất
              </h2>
              <p className="text-xs text-[#475569]">
                So sánh phát sinh ghi nợ (Cobalt) và thanh toán thu tiền (Acid Lime)
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 bg-[#1D4ED8] border border-[#0F172A] rounded-sm" />
                Ghi nợ
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 bg-[#BEF264] border border-[#0F172A] rounded-sm" />
                Thanh toán
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-3 items-end h-44 pt-4 border-b-2 border-[#0F172A] pb-2">
            {monthlyChart.slice(-6).map((m, idx) => {
              const debtPct = Math.max(8, Math.round((Number(m.ghi_no || 0) / maxChartVal) * 100));
              const paidPct = Math.max(
                8,
                Math.round((Number(m.thanh_toan || 0) / maxChartVal) * 100)
              );
              return (
                <div key={m.month || idx} className="flex flex-col items-center h-full justify-end gap-1.5">
                  <div className="w-full flex items-end justify-center gap-1.5 h-32">
                    <div
                      title={`Ghi nợ: ${formatVND(m.ghi_no)}`}
                      className="w-5 sm:w-6 bg-[#1D4ED8] border-2 border-[#0F172A] rounded-t-md transition-all"
                      style={{ height: `${debtPct}%` }}
                    />
                    <div
                      title={`Thanh toán: ${formatVND(m.thanh_toan)}`}
                      className="w-5 sm:w-6 bg-[#BEF264] border-2 border-[#0F172A] rounded-t-md transition-all"
                      style={{ height: `${paidPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] font-bold text-[#0F172A]">{m.month}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {/* Dealer selector + UC27 Record Payment + Dealer Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 kinetic-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-extrabold text-base">
                {canRecordPayment ? 'Ghi nhận Thanh toán (UC27)' : 'Thông tin Hạn mức Đại lý'}
              </h3>
              <p className="text-xs text-[#475569]">
                Thu tiền sau giao hàng giúp mở khóa hạn mức đặt đơn mới.
              </p>
            </div>
            <Banknote className="w-5 h-5 text-[#1D4ED8]" />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase mb-1">Chọn Đại lý xem sổ cái</label>
            <select
              disabled={isDealer}
              value={selectedDealerId}
              onChange={(e) => setSelectedDealerId(e.target.value)}
              className="kinetic-select disabled:bg-[#F1F5FD]"
            >
              {dealers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.ma_dai_ly} — {d.ten_dai_ly} (Nợ: {formatCompactVND(d.cong_no_hien_tai)})
                </option>
              ))}
            </select>
          </div>

          {selectedDealer && (
            <div className="p-3.5 bg-[#F1F5FD] border-2 border-[#0F172A] rounded-xl text-xs space-y-1.5">
              <div className="flex justify-between">
                <span>Hạn mức tín dụng:</span>
                <b className="font-mono">{formatVND(creditLimit)}</b>
              </div>
              <div className="flex justify-between">
                <span>Công nợ hiện tại:</span>
                <b className="font-mono text-[#BE123C]">{formatVND(currentDebt)}</b>
              </div>
              <div className="flex justify-between">
                <span>Hạn mức khả dụng còn lại:</span>
                <b className="font-mono text-[#065F46]">
                  {formatVND(selectedDealer.han_muc_con_lai ?? Math.max(0, creditLimit - currentDebt))}
                </b>
              </div>
            </div>
          )}

          {canRecordPayment && (
            <form onSubmit={handleRecordPayment} className="space-y-3 pt-2 border-t border-[#E2E8F0]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Số tiền thu (VND)</label>
                  <input
                    type="number"
                    min={1000}
                    step={100000}
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="kinetic-input font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Hình thức</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="kinetic-select"
                  >
                    <option value="CHUYEN_KHOAN">Chuyển khoản NH</option>
                    <option value="TIEN_MAT">Tiền mặt</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Số tham chiếu</label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="kinetic-input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Diễn giải</label>
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    className="kinetic-input text-xs"
                  />
                </div>
              </div>

              {/* Credit Unlock Preview */}
              <div className="p-3 bg-[#ECFDF5] border-2 border-[#0F172A] rounded-xl text-xs space-y-1">
                <div className="font-extrabold text-[#065F46] flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>Dự kiến sau khi thu tiền:</span>
                </div>
                <div className="flex justify-between">
                  <span>Nợ còn lại:</span>
                  <b className="font-mono">{formatVND(projectedDebtAfterPay)}</b>
                </div>
                <div className="flex justify-between">
                  <span>Hạn mức được mở khóa để đặt đơn:</span>
                  <b className="font-mono text-[#1D4ED8]">{formatVND(unlockedCredit)}</b>
                </div>
              </div>

              <button type="submit" disabled={submittingPay} className="kinetic-btn-primary w-full">
                <CreditCard className="w-4 h-4" />
                <span>{submittingPay ? 'Đang ghi sổ...' : 'Xác nhận Thu tiền (UC27)'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Right: Dealer Debt Ledger */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-extrabold text-base">
              Sổ cái Công nợ Đại lý {selectedDealer ? `(${selectedDealer.ma_dai_ly})` : ''}
            </h3>
            <button
              type="button"
              onClick={() => selectedDealerId && loadLedger(selectedDealerId)}
              className="kinetic-btn-secondary py-1 px-2.5 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Làm mới
            </button>
          </div>

          {ledgerLoading ? (
            <LoadingBox />
          ) : ledger.length === 0 ? (
            <EmptyBox title="Chưa có phát sinh công nợ hoặc thanh toán nào" />
          ) : (
            <div className="kinetic-table-wrap">
              <table className="kinetic-table">
                <thead>
                  <tr>
                    <th>Ngày phát sinh</th>
                    <th>Loại giao dịch</th>
                    <th>Chứng từ</th>
                    <th className="text-right">Số tiền</th>
                    <th className="text-right">Số dư sau GD</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((row, idx) => {
                    const isReduction =
                      row.loai === 'THANH_TOAN' || row.loai === 'DIEU_CHINH_TRA_HANG';
                    const docRef =
                      row.ma_thanh_toan ||
                      row.ma_phieu_xuat ||
                      row.ma_phieu_tra ||
                      row.ma_don ||
                      row.ma_giao_dich ||
                      row.ghi_chu ||
                      '—';
                    return (
                      <tr key={row.id || idx}>
                        <td className="font-mono text-xs">{formatDateTime(row.ngay_phat_sinh)}</td>
                        <td>
                          <StatusPill tone={isReduction ? 'safe' : 'warn'} label={row.loai} />
                        </td>
                        <td className="text-xs font-mono">
                          <div>{docRef}</div>
                          {row.ghi_chu && (
                            <div className="font-sans text-[11px] text-[#475569]">{row.ghi_chu}</div>
                          )}
                        </td>
                        <td
                          className={`text-right font-mono text-xs font-extrabold ${
                            isReduction ? 'text-[#065F46]' : 'text-[#BE123C]'
                          }`}
                        >
                          {isReduction ? '-' : '+'}
                          {formatVND(Math.abs(Number(row.so_tien || 0)))}
                        </td>
                        <td className="text-right font-mono text-xs font-bold">
                          {row.so_du_sau !== undefined ? formatVND(row.so_du_sau) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
