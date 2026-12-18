import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Plus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatVND } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { LoadingBox, StatusPill, ToastBanner } from '../components/KineticUI';

interface CartRow {
  hang_hoa_id: string;
  so_luong: number;
  don_gia: number;
}

export const CreateOrderPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isDealerUser = user?.vai_tro === 'DAI_LY';

  const [dealers, setDealers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [selectedDealerId, setSelectedDealerId] = useState<string>(
    user?.dai_ly_id ? String(user.dai_ly_id) : ''
  );
  const [selectedKhoId, setSelectedKhoId] = useState<string>('');
  const [ghiChu, setGhiChu] = useState('');
  const [cart, setCart] = useState<CartRow[]>([]);
  const [creditStatus, setCreditStatus] = useState<any | null>(null);
  const [checkingCredit, setCheckingCredit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadMaster = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, wRes, pRes] = await Promise.all([
        api.get<any>('/api/catalog/dealers'),
        api.get<any>('/api/catalog/warehouses'),
        api.get<any>('/api/catalog/products'),
      ]);
      const dList = Array.isArray(dRes?.data || dRes) ? (dRes?.data || dRes) : [];
      const wList = Array.isArray(wRes?.data || wRes) ? (wRes?.data || wRes) : [];
      const pList = Array.isArray(pRes?.data || pRes) ? (pRes?.data || pRes) : [];

      setDealers(dList);
      setWarehouses(wList);
      setProducts(pList);

      if (user?.dai_ly_id) {
        setSelectedDealerId(String(user.dai_ly_id));
      } else if (dList[0]?.id) {
        setSelectedDealerId(String(dList[0].id));
      }

      if (wList[0]?.id) {
        setSelectedKhoId(String(wList[0].id));
      }

      if (pList[0]?.id) {
        setCart([
          {
            hang_hoa_id: String(pList[0].id),
            so_luong: 20,
            don_gia: Number(pList[0].don_gia_ban ?? pList[0].gia_ban ?? 0),
          },
        ]);
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải dữ liệu đặt hàng.' });
    } finally {
      setLoading(false);
    }
  }, [user?.dai_ly_id]);

  useEffect(() => {
    loadMaster();
  }, [loadMaster]);

  const localTotal = useMemo(
    () => cart.reduce((s, r) => s + Number(r.so_luong || 0) * Number(r.don_gia || 0), 0),
    [cart]
  );

  // Live POST /api/orders/check-credit (UC17)
  useEffect(() => {
    const validItems = cart.filter((c) => c.hang_hoa_id && Number(c.so_luong) > 0);
    if (!selectedDealerId || validItems.length === 0) {
      setCreditStatus(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setCheckingCredit(true);
      try {
        const res = await api.post<any>('/api/orders/check-credit', {
          dai_ly_id: Number(selectedDealerId),
          items: validItems.map((c) => ({
            hang_hoa_id: Number(c.hang_hoa_id),
            so_luong: Number(c.so_luong),
          })),
        });
        if (!cancelled) {
          setCreditStatus(res?.data || res);
        }
      } catch (err: any) {
        if (!cancelled) {
          setCreditStatus({
            accepted: false,
            reason: err?.message || 'Vượt hạn mức tín dụng',
          });
        }
      } finally {
        if (!cancelled) setCheckingCredit(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedDealerId, cart]);

  const addCartRow = () => {
    const nextProd = products[cart.length % Math.max(1, products.length)] || products[0];
    if (!nextProd) return;
    setCart((prev) => [
      ...prev,
      {
        hang_hoa_id: String(nextProd.id),
        so_luong: 10,
        don_gia: Number(nextProd.don_gia_ban ?? nextProd.gia_ban ?? 0),
      },
    ]);
  };

  const updateCartRow = (idx: number, patch: Partial<CartRow>) => {
    setCart((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.hang_hoa_id) {
          const found = products.find((p) => String(p.id) === patch.hang_hoa_id);
          if (found) next.don_gia = Number(found.don_gia_ban ?? found.gia_ban ?? 0);
        }
        return next;
      })
    );
  };

  const selectedDealer = dealers.find((d) => String(d.id) === selectedDealerId);
  const hanMuc = Number(creditStatus?.han_muc ?? selectedDealer?.han_muc ?? 0);
  const congNoHienTai = Number(
    creditStatus?.cong_no_hien_tai ?? selectedDealer?.cong_no_hien_tai ?? 0
  );
  const congNoTamTinh = Number(
    creditStatus?.cong_no_tam_tinh ?? selectedDealer?.cong_no_tam_tinh ?? 0
  );
  const orderTotal = Number(creditStatus?.don_hang_moi ?? localTotal);
  const projectedTotal = Number(
    creditStatus?.tong_du_no_du_kien ?? congNoHienTai + congNoTamTinh + orderTotal
  );
  const deficit = Math.max(0, Number(creditStatus?.thieu_han_muc ?? projectedTotal - hanMuc));
  const isAccepted =
    creditStatus !== null ? Boolean(creditStatus.accepted ?? deficit <= 0) : projectedTotal <= hanMuc;

  const usagePercent = hanMuc > 0 ? Math.min(100, Math.round((projectedTotal / hanMuc) * 100)) : 100;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!selectedDealerId || !selectedKhoId || cart.length === 0) {
      setNotice({ type: 'error', message: 'Vui lòng chọn đại lý, kho xuất và ít nhất 1 sản phẩm.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<any>('/api/orders', {
        dai_ly_id: Number(selectedDealerId),
        kho_id: Number(selectedKhoId),
        ghi_chu: ghiChu.trim(),
        items: cart.map((c) => ({
          hang_hoa_id: Number(c.hang_hoa_id),
          so_luong: Number(c.so_luong),
        })),
      });
      const data = res?.data || res;
      setNotice({
        type: 'success',
        message: `Đã đặt đơn hàng ${data?.ma_don || ''} thành công (UC16)! Đơn đang chờ TP Kinh doanh duyệt.`,
      });
      setTimeout(() => navigate('/orders'), 900);
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || 'Đơn hàng bị từ chối do vượt hạn mức tín dụng hoặc lỗi dữ liệu (UC17).',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingBox />;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form onSubmit={handleSubmitOrder} className="lg:col-span-7 kinetic-card p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-extrabold text-lg">Lập Đơn đặt hàng Đại lý (UC16)</h2>
            <p className="text-xs text-[#475569]">
              Hệ thống tự động kiểm tra hạn mức tín dụng trực tiếp mỗi khi thay đổi số lượng.
            </p>
          </div>
          <StatusPill tone="cobalt" label="UC16 · UC17" />
        </div>

        {notice && (
          <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Đại lý đặt hàng</label>
            <select
              disabled={isDealerUser}
              value={selectedDealerId}
              onChange={(e) => setSelectedDealerId(e.target.value)}
              className="kinetic-select disabled:bg-[#F1F5FD]"
            >
              {dealers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.ma_dai_ly} — {d.ten_dai_ly}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Kho xuất dự kiến</label>
            <select
              value={selectedKhoId}
              onChange={(e) => setSelectedKhoId(e.target.value)}
              className="kinetic-select"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.ma_kho} — {w.ten_kho}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider">
              Danh sách SKU đặt mua ({cart.length})
            </span>
            <button type="button" onClick={addCartRow} className="kinetic-btn-lime py-1 px-3 text-xs">
              <Plus className="w-3.5 h-3.5" />
              Thêm SKU
            </button>
          </div>

          <div className="space-y-2.5">
            {cart.map((row, idx) => (
              <div
                key={idx}
                className="p-3 bg-[#F1F5FD] border-2 border-[#0F172A] rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
              >
                <div className="sm:col-span-6">
                  <label className="block text-[11px] font-bold uppercase mb-1">Sản phẩm</label>
                  <select
                    value={row.hang_hoa_id}
                    onChange={(e) => updateCartRow(idx, { hang_hoa_id: e.target.value })}
                    className="kinetic-select text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.ma_hang} — {p.ten_hang} ({formatVND(p.don_gia_ban ?? p.gia_ban)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase mb-1">SL</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={row.so_luong}
                    onChange={(e) => updateCartRow(idx, { so_luong: Number(e.target.value) })}
                    className="kinetic-input font-mono text-xs"
                  />
                </div>
                <div className="sm:col-span-3 text-right">
                  <div className="text-[11px] font-bold uppercase text-[#475569]">Thành tiền</div>
                  <div className="font-mono text-sm font-extrabold text-[#1D4ED8] py-1.5">
                    {formatVND(row.so_luong * row.don_gia)}
                  </div>
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  {cart.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                      className="kinetic-btn-danger p-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase mb-1">Ghi chú giao hàng</label>
          <input
            type="text"
            value={ghiChu}
            onChange={(e) => setGhiChu(e.target.value)}
            className="kinetic-input"
            placeholder="Giao giờ hành chính, bốc xếp tại cửa kho đại lý..."
          />
        </div>

        <div className="pt-3 border-t-2 border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase text-[#475569]">Tổng giá trị đơn hàng</div>
            <div className="font-display text-2xl font-extrabold text-[#0F172A]">
              {formatVND(orderTotal)}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !isAccepted || orderTotal <= 0}
            className="kinetic-btn-primary py-2.5 px-5"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{submitting ? 'Đang gửi đơn...' : 'Xác nhận Đặt hàng'}</span>
          </button>
        </div>
      </form>

      {/* Live Credit Check Gauge (UC17) */}
      <div className="lg:col-span-5 space-y-4">
        <div
          className={`border-2 border-[#0F172A] rounded-xl shadow-[4px_4px_0_#0F172A] p-6 space-y-4 ${
            isAccepted ? 'bg-[#ECFDF5]' : 'bg-[#FFE4E6]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                KIỂM TRA TÍN DỤNG LIVE (UC17)
              </div>
              <h3 className="font-display font-extrabold text-xl text-[#0F172A] mt-0.5">
                {checkingCredit
                  ? 'Đang kiểm tra...'
                  : isAccepted
                  ? 'CHẤP NHẬN ĐẶT HÀNG'
                  : 'TỪ CHỐI · VƯỢT HẠN MỨC'}
              </h3>
            </div>
            {isAccepted ? (
              <CheckCircle2 className="w-8 h-8 text-[#065F46] shrink-0" />
            ) : (
              <AlertOctagon className="w-8 h-8 text-[#BE123C] shrink-0" />
            )}
          </div>

          <div>
            <div className="flex justify-between text-xs font-mono font-bold mb-1.5">
              <span>Dự kiến sử dụng: {usagePercent}%</span>
              <span>Trần: {formatVND(hanMuc)}</span>
            </div>
            <div className="w-full h-5 bg-white border-2 border-[#0F172A] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  isAccepted ? 'bg-[#1D4ED8]' : 'bg-[#BE123C]'
                }`}
                style={{ width: `${usagePercent}%` }}
              />
            </div>
          </div>

          <div className="bg-white border-2 border-[#0F172A] rounded-xl p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#475569]">Hạn mức tín dụng được cấp:</span>
              <span className="font-mono font-bold">{formatVND(hanMuc)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Công nợ hiện tại (đã giao):</span>
              <span className="font-mono font-bold">{formatVND(congNoHienTai)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Công nợ tạm tính (đơn đang mở):</span>
              <span className="font-mono font-bold">{formatVND(congNoTamTinh)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Giá trị đơn đang tạo:</span>
              <span className="font-mono font-bold text-[#1D4ED8]">+ {formatVND(orderTotal)}</span>
            </div>
            <div className="pt-2 border-t-2 border-[#E2E8F0] flex justify-between text-sm font-extrabold">
              <span>Tổng dư nợ dự kiến:</span>
              <span className={`font-mono ${isAccepted ? 'text-[#065F46]' : 'text-[#BE123C]'}`}>
                {formatVND(projectedTotal)}
              </span>
            </div>
          </div>

          {!isAccepted && (
            <div className="p-4 bg-white border-2 border-[#BE123C] rounded-xl space-y-3">
              <div className="text-xs font-bold text-[#BE123C]">
                Vượt hạn mức cho phép: <span className="font-mono text-sm">{formatVND(deficit)}</span>
              </div>
              <p className="text-xs text-[#475569]">
                Đại lý cần thanh toán bớt công nợ hiện tại (UC27) hoặc giảm số lượng hàng đặt để đủ điều kiện duyệt đơn.
              </p>
              <Link to="/debt" className="kinetic-btn-primary w-full text-xs">
                <CreditCard className="w-4 h-4" />
                <span>Chuyển tới Thanh toán Công nợ (UC27)</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
