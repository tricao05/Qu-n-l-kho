import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Plus, RefreshCw, ShieldAlert, Store } from 'lucide-react';
import { api } from '../lib/api';
import { formatVND } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import {
  EmptyBox,
  KpiCard,
  LoadingBox,
  Modal,
  StatusPill,
  ToastBanner,
} from '../components/KineticUI';

export const DealersPage: React.FC = () => {
  const { user } = useAuth();
  const canEditDealer = user?.vai_tro === 'KE_TOAN' || user?.vai_tro === 'QUAN_TRI';
  const canEditLimit = user?.vai_tro === 'TRUONG_PHONG_KD' || user?.vai_tro === 'QUAN_TRI';

  const [dealers, setDealers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Dealer CRUD modal (UC09)
  const [dealerModal, setDealerModal] = useState(false);
  const [editingDealer, setEditingDealer] = useState<any | null>(null);
  const [dMa, setDMa] = useState('');
  const [dTen, setDTen] = useState('');
  const [dSdt, setDSdt] = useState('');
  const [dEmail, setDEmail] = useState('');
  const [dLienHe, setDLienHe] = useState('');
  const [dKhuVuc, setDKhuVuc] = useState('Miền Bắc');
  const [dDiaChi, setDDiaChi] = useState('');
  const [dHanMuc, setDHanMuc] = useState('250000000');
  const [saving, setSaving] = useState(false);

  // Credit Limit modal (UC24)
  const [limitModal, setLimitModal] = useState(false);
  const [limitDealer, setLimitDealer] = useState<any | null>(null);
  const [newLimit, setNewLimit] = useState('');
  const [limitNote, setLimitNote] = useState('Điều chỉnh hạn mức theo doanh số');

  const loadDealers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<any>('/api/catalog/dealers');
      const list = res?.data || res || [];
      setDealers(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải danh sách đại lý.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDealers();
  }, [loadDealers]);

  const openDealerModal = (d?: any) => {
    if (d) {
      setEditingDealer(d);
      setDMa(d.ma_dai_ly || '');
      setDTen(d.ten_dai_ly || '');
      setDSdt(d.so_dien_thoai || '');
      setDEmail(d.email || '');
      setDLienHe(d.nguoi_lien_he || '');
      setDKhuVuc(d.khu_vuc || 'Miền Bắc');
      setDDiaChi(d.dia_chi || '');
      setDHanMuc(String(d.han_muc || 0));
    } else {
      setEditingDealer(null);
      setDMa(`DL-${Math.floor(200 + Math.random() * 799)}`);
      setDTen('');
      setDSdt('');
      setDEmail('');
      setDLienHe('');
      setDKhuVuc('Miền Bắc');
      setDDiaChi('');
      setDHanMuc('250000000');
    }
    setDealerModal(true);
  };

  const handleSaveDealer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        ma_dai_ly: dMa.trim(),
        ten_dai_ly: dTen.trim(),
        so_dien_thoai: dSdt.trim(),
        email: dEmail.trim() || undefined,
        nguoi_lien_he: dLienHe.trim() || undefined,
        khu_vuc: dKhuVuc,
        dia_chi: dDiaChi.trim(),
        han_muc: Number(dHanMuc),
      };
      if (editingDealer) {
        await api.put(`/api/catalog/dealers/${editingDealer.id}`, payload);
        setNotice({ type: 'success', message: `Đã cập nhật đại lý ${payload.ten_dai_ly}` });
      } else {
        await api.post('/api/catalog/dealers', payload);
        setNotice({ type: 'success', message: `Đã thêm đại lý ${payload.ten_dai_ly}` });
      }
      setDealerModal(false);
      await loadDealers();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Lỗi lưu thông tin đại lý.' });
    } finally {
      setSaving(false);
    }
  };

  const openLimitModal = (d: any) => {
    setLimitDealer(d);
    setNewLimit(String(d.han_muc || 0));
    setLimitNote('Điều chỉnh hạn mức theo doanh số');
    setLimitModal(true);
  };

  const handleSaveLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!limitDealer) return;
    setSaving(true);
    setNotice(null);
    try {
      await api.patch(`/api/catalog/dealers/${limitDealer.id}/credit-limit`, {
        han_muc: Number(newLimit),
        ghi_chu: limitNote.trim() || undefined,
      });
      setNotice({
        type: 'success',
        message: `Đã điều chỉnh hạn mức cho ${limitDealer.ten_dai_ly} thành ${formatVND(newLimit)} (UC24).`,
      });
      setLimitModal(false);
      await loadDealers();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể cập nhật hạn mức tín dụng.' });
    } finally {
      setSaving(false);
    }
  };

  const totalDebt = dealers.reduce((s, d) => s + Number(d.cong_no_hien_tai || 0), 0);
  const totalLimit = dealers.reduce((s, d) => s + Number(d.han_muc || 0), 0);
  const nearLimitCount = dealers.filter((d) => {
    const hm = Number(d.han_muc || 0);
    const used = Number(d.cong_no_hien_tai || 0) + Number(d.cong_no_tam_tinh || 0);
    return hm > 0 && used / hm >= 0.85;
  }).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label="Tổng số đại lý"
          value={dealers.length}
          hint="Kênh phân phối 3 miền"
          tone="cobalt"
          icon={<Store className="w-5 h-5 text-[#BEF264]" />}
        />
        <KpiCard
          label="Tổng hạn mức cấp"
          value={formatVND(totalLimit)}
          hint={`Công nợ hiện tại: ${formatVND(totalDebt)}`}
          tone="lime"
          icon={<CreditCard className="w-5 h-5 text-[#0F172A]" />}
        />
        <KpiCard
          label="Đại lý sát trần (≥85%)"
          value={nearLimitCount}
          hint="Cần lưu ý khi duyệt đơn mới"
          tone={nearLimitCount > 0 ? 'warn' : 'white'}
          icon={<ShieldAlert className="w-5 h-5 text-[#92400E]" />}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-semibold text-[#475569]">
          Kế toán quản lý hồ sơ đại lý (UC09); TP Kinh doanh điều chỉnh Hạn mức tín dụng (UC24).
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={loadDealers} className="kinetic-btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
          {canEditDealer && (
            <button type="button" onClick={() => openDealerModal()} className="kinetic-btn-lime py-1.5 px-3 text-xs">
              <Plus className="w-3.5 h-3.5" />
              Thêm Đại lý (UC09)
            </button>
          )}
        </div>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {loading ? (
        <LoadingBox />
      ) : dealers.length === 0 ? (
        <EmptyBox title="Chưa có dữ liệu đại lý" />
      ) : (
        <div className="kinetic-table-wrap">
          <table className="kinetic-table">
            <thead>
              <tr>
                <th>Mã ĐL</th>
                <th>Tên đại lý &amp; Khu vực</th>
                <th>Liên hệ</th>
                <th className="text-right">Hạn mức</th>
                <th className="text-right">Nợ hiện tại</th>
                <th className="text-right">Tạm tính</th>
                <th>Mức sử dụng</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {dealers.map((d) => {
                const hm = Number(d.han_muc || 0);
                const debt = Number(d.cong_no_hien_tai || 0);
                const temp = Number(d.cong_no_tam_tinh || 0);
                const ratio = hm > 0 ? Math.min(100, Math.round(((debt + temp) / hm) * 100)) : 0;
                const isHigh = ratio >= 85;
                return (
                  <tr key={d.id}>
                    <td className="font-mono text-xs font-bold text-[#1D4ED8]">{d.ma_dai_ly}</td>
                    <td>
                      <div className="font-bold text-[#0F172A] text-xs">{d.ten_dai_ly}</div>
                      <div className="text-[11px] text-[#475569]">
                        {d.khu_vuc ? `${d.khu_vuc} · ` : ''}
                        {d.dia_chi || '—'}
                      </div>
                    </td>
                    <td className="text-xs">
                      <div className="font-semibold">{d.nguoi_lien_he || '—'}</div>
                      <div className="font-mono text-[11px] text-[#475569]">{d.so_dien_thoai || '—'}</div>
                    </td>
                    <td className="text-right font-mono text-xs font-bold">{formatVND(hm)}</td>
                    <td className="text-right font-mono text-xs font-bold text-[#BE123C]">
                      {formatVND(debt)}
                    </td>
                    <td className="text-right font-mono text-xs text-[#92400E]">{formatVND(temp)}</td>
                    <td className="min-w-[130px]">
                      <div className="flex items-center justify-between text-[11px] font-mono font-bold mb-1">
                        <span>{ratio}%</span>
                        {isHigh && <StatusPill tone="warn" label="Sát trần" />}
                      </div>
                      <div className="w-full h-2.5 bg-[#E8EEFC] border border-[#0F172A] rounded-full overflow-hidden">
                        <div
                          className={`h-full ${isHigh ? 'bg-[#BE123C]' : 'bg-[#1D4ED8]'}`}
                          style={{ width: `${ratio}%` }}
                        />
                      </div>
                    </td>
                    <td className="text-right space-x-2 whitespace-nowrap">
                      {canEditLimit && (
                        <button
                          type="button"
                          onClick={() => openLimitModal(d)}
                          className="kinetic-btn-lime py-1 px-2.5 text-xs"
                        >
                          Sửa hạn mức
                        </button>
                      )}
                      {canEditDealer && (
                        <button
                          type="button"
                          onClick={() => openDealerModal(d)}
                          className="kinetic-btn-secondary py-1 px-2.5 text-xs"
                        >
                          Sửa
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Dealer CRUD Modal */}
      <Modal
        open={dealerModal}
        onClose={() => setDealerModal(false)}
        title={editingDealer ? `Cập nhật ${editingDealer.ma_dai_ly}` : 'Thêm Đại lý mới (UC09)'}
      >
        <form onSubmit={handleSaveDealer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Mã đại lý</label>
              <input
                type="text"
                required
                disabled={!!editingDealer}
                value={dMa}
                onChange={(e) => setDMa(e.target.value)}
                className="kinetic-input font-mono disabled:bg-[#F1F5FD]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Khu vực</label>
              <select
                value={dKhuVuc}
                onChange={(e) => setDKhuVuc(e.target.value)}
                className="kinetic-select"
              >
                <option value="Miền Bắc">Miền Bắc</option>
                <option value="Miền Trung">Miền Trung</option>
                <option value="Miền Nam">Miền Nam</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Tên đại lý</label>
            <input
              type="text"
              required
              value={dTen}
              onChange={(e) => setDTen(e.target.value)}
              className="kinetic-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Người liên hệ</label>
              <input
                type="text"
                value={dLienHe}
                onChange={(e) => setDLienHe(e.target.value)}
                className="kinetic-input"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Số điện thoại</label>
              <input
                type="text"
                required
                value={dSdt}
                onChange={(e) => setDSdt(e.target.value)}
                className="kinetic-input font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Email</label>
              <input
                type="email"
                value={dEmail}
                onChange={(e) => setDEmail(e.target.value)}
                className="kinetic-input"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Địa chỉ</label>
            <input
              type="text"
              required
              value={dDiaChi}
              onChange={(e) => setDDiaChi(e.target.value)}
              className="kinetic-input"
            />
          </div>
          {!editingDealer && (
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Hạn mức tín dụng ban đầu (VND)</label>
              <input
                type="number"
                min={0}
                step={1000000}
                required
                value={dHanMuc}
                onChange={(e) => setDHanMuc(e.target.value)}
                className="kinetic-input font-mono"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDealerModal(false)} className="kinetic-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="kinetic-btn-primary">
              {saving ? 'Đang lưu...' : 'Lưu đại lý'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Credit Limit Modal (UC24) */}
      <Modal
        open={limitModal}
        onClose={() => setLimitModal(false)}
        title={`Điều chỉnh Hạn mức Tín dụng (UC24)`}
        subtitle={limitDealer ? `${limitDealer.ma_dai_ly} · ${limitDealer.ten_dai_ly}` : ''}
      >
        {limitDealer && (
          <form onSubmit={handleSaveLimit} className="space-y-4">
            <div className="p-3.5 bg-[#F1F5FD] border-2 border-[#0F172A] rounded-xl text-xs space-y-1">
              <div className="flex justify-between">
                <span>Công nợ hiện tại:</span>
                <b className="font-mono text-[#BE123C]">{formatVND(limitDealer.cong_no_hien_tai)}</b>
              </div>
              <div className="flex justify-between">
                <span>Công nợ tạm tính (chờ giao):</span>
                <b className="font-mono text-[#92400E]">{formatVND(limitDealer.cong_no_tam_tinh)}</b>
              </div>
              <div className="flex justify-between">
                <span>Hạn mức hiện hành:</span>
                <b className="font-mono">{formatVND(limitDealer.han_muc)}</b>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Hạn mức mới (VND)</label>
              <input
                type="number"
                min={0}
                step={1000000}
                required
                value={newLimit}
                onChange={(e) => setNewLimit(e.target.value)}
                className="kinetic-input font-mono text-base font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Ghi chú điều chỉnh</label>
              <input
                type="text"
                value={limitNote}
                onChange={(e) => setLimitNote(e.target.value)}
                className="kinetic-input"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setLimitModal(false)} className="kinetic-btn-secondary">
                Hủy
              </button>
              <button type="submit" disabled={saving} className="kinetic-btn-primary">
                {saving ? 'Đang cập nhật...' : 'Xác nhận hạn mức mới'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
