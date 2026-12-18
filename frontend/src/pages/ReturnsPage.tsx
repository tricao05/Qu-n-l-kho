import React, { useCallback, useEffect, useState } from 'react';
import { Check, Plus, RefreshCw, RotateCcw, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, formatVND } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import {
  EmptyBox,
  KpiCard,
  LoadingBox,
  Modal,
  StatusPill,
  ToastBanner,
} from '../components/KineticUI';

export const ReturnsPage: React.FC = () => {
  const { user } = useAuth();
  const canCreateReturn = user?.vai_tro === 'NHAN_VIEN_KHO' || user?.vai_tro === 'QUAN_TRI';
  const canConfirmDebt = user?.vai_tro === 'KE_TOAN' || user?.vai_tro === 'QUAN_TRI';

  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Create return modal (UC25)
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedShipmentId, setSelectedShipmentId] = useState('');
  const [returnReason, setReturnReason] = useState('Hàng móp méo vỏ thùng khi vận chuyển');
  const [itemCondition, setItemCondition] = useState<'HANG_LOI' | 'BAN_DUOC'>('HANG_LOI');
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);

  // Reject debt reduction modal (UC26)
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, sRes] = await Promise.all([
        api.get<any>('/api/returns'),
        api.get<any>('/api/orders/shipments?trang_thai=DA_GIAO'),
      ]);
      const rList = rRes?.data || rRes || [];
      const sList = sRes?.data || sRes || [];
      setReturnsList(Array.isArray(rList) ? rList : []);
      setShipments(
        Array.isArray(sList) ? sList.filter((s: any) => s.trang_thai === 'DA_GIAO') : []
      );
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải danh sách trả hàng.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedShipment = shipments.find((s) => String(s.id) === selectedShipmentId);

  const openCreateModal = () => {
    const first = shipments[0];
    setSelectedShipmentId(first ? String(first.id) : '');
    const initMap: Record<string, number> = {};
    const items = first?.items || first?.chi_tiet || [];
    items.forEach((it: any, idx: number) => {
      const key = `${it.hang_hoa_id}_${it.lo_hang_id}`;
      initMap[key] = idx === 0 ? 1 : 0;
    });
    setReturnQtyMap(initMap);
    setCreateOpen(true);
  };

  const handleSelectShipment = (id: string) => {
    setSelectedShipmentId(id);
    const found = shipments.find((s) => String(s.id) === id);
    const initMap: Record<string, number> = {};
    (found?.items || found?.chi_tiet || []).forEach((it: any, idx: number) => {
      const key = `${it.hang_hoa_id}_${it.lo_hang_id}`;
      initMap[key] = idx === 0 ? 1 : 0;
    });
    setReturnQtyMap(initMap);
  };

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShipment) return;

    const shipItems = selectedShipment.items || selectedShipment.chi_tiet || [];
    const chosenItems = shipItems
      .map((it: any) => {
        const key = `${it.hang_hoa_id}_${it.lo_hang_id}`;
        const qty = Number(returnQtyMap[key] || 0);
        return { it, qty };
      })
      .filter((x: any) => x.qty > 0);

    if (chosenItems.length === 0) {
      setNotice({ type: 'error', message: 'Vui lòng nhập số lượng trả > 0 cho ít nhất 1 lô.' });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      await api.post('/api/returns', {
        phieu_xuat_id: Number(selectedShipment.id),
        ly_do: returnReason.trim(),
        items: chosenItems.map(({ it, qty }: any) => ({
          hang_hoa_id: Number(it.hang_hoa_id),
          lo_hang_id: Number(it.lo_hang_id),
          so_luong: qty,
          tinh_trang: itemCondition,
        })),
      });
      setCreateOpen(false);
      setNotice({
        type: 'success',
        message: 'Đã tạo phiếu trả hàng khớp lô gốc (UC25). Đang chờ Kế toán xác nhận giảm công nợ.',
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể lập phiếu trả hàng.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDebt = async (ret: any) => {
    setNotice(null);
    try {
      await api.post(`/api/returns/${ret.id}/confirm-debt`, {});
      setNotice({
        type: 'success',
        message: `Kế toán đã xác nhận giảm công nợ cho phiếu trả ${ret.ma_phieu || `#${ret.id}`} (UC26).`,
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể xác nhận giảm công nợ.' });
    }
  };

  const handleRejectDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      await api.post(`/api/returns/${rejectTarget.id}/reject-debt`, {
        ly_do_tu_choi: rejectReason.trim() || 'Chứng từ đối chiếu chưa khớp biên bản giao nhận',
      });
      setRejectTarget(null);
      setRejectReason('');
      setNotice({
        type: 'success',
        message: `Đã từ chối giảm công nợ phiếu trả ${rejectTarget.ma_phieu || `#${rejectTarget.id}`} (UC26).`,
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể từ chối giảm công nợ.' });
    }
  };

  const pendingDebtCount = returnsList.filter(
    (r) => r.trang_thai === 'CHO_XAC_NHAN_CONG_NO'
  ).length;
  const approvedDebtCount = returnsList.filter(
    (r) => r.trang_thai === 'DA_DIEU_CHINH_CONG_NO'
  ).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label="Tổng phiếu trả hàng"
          value={returnsList.length}
          tone="cobalt"
          icon={<RotateCcw className="w-5 h-5 text-[#BEF264]" />}
        />
        <KpiCard
          label="Chờ Kế toán xác nhận nợ (UC26)"
          value={pendingDebtCount}
          tone={pendingDebtCount > 0 ? 'warn' : 'white'}
          hint="Tách 2 luồng: Xác nhận giảm nợ / Từ chối"
        />
        <KpiCard label="Đã điều chỉnh giảm công nợ" value={approvedDebtCount} tone="lime" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-semibold text-[#475569]">
          NV Kho tiếp nhận hàng trả khớp đúng Lô gốc đã giao (UC25); Kế toán duyệt giảm công nợ (UC26).
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={loadData} className="kinetic-btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
          {canCreateReturn && (
            <button
              type="button"
              disabled={shipments.length === 0}
              onClick={openCreateModal}
              className="kinetic-btn-lime py-1.5 px-3 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Lập Phiếu trả hàng (UC25)
            </button>
          )}
        </div>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {loading ? (
        <LoadingBox />
      ) : returnsList.length === 0 ? (
        <EmptyBox title="Chưa có phiếu trả hàng nào" />
      ) : (
        <div className="kinetic-table-wrap">
          <table className="kinetic-table">
            <thead>
              <tr>
                <th>Mã trả hàng</th>
                <th>Phiếu xuất gốc</th>
                <th>Đại lý</th>
                <th>Ngày trả</th>
                <th>Lý do trả</th>
                <th className="text-right">Giá trị đề xuất giảm</th>
                <th>Trạng thái</th>
                <th className="text-right">Kế toán xử lý (UC26)</th>
              </tr>
            </thead>
            <tbody>
              {returnsList.map((r) => (
                <tr key={r.id}>
                  <td className="font-mono text-xs font-bold text-[#1D4ED8]">
                    {r.ma_phieu || `TH-${r.id}`}
                  </td>
                  <td className="font-mono text-xs">{r.ma_phieu_xuat || `PX-${r.phieu_xuat_id}`}</td>
                  <td className="text-xs font-bold">{r.ten_dai_ly}</td>
                  <td className="font-mono text-xs">{formatDateTime(r.ngay_tra || r.created_at)}</td>
                  <td className="text-xs text-[#475569] max-w-xs truncate">{r.ly_do || '—'}</td>
                  <td className="text-right font-mono text-xs font-bold text-[#065F46]">
                    {formatVND(r.tong_tien_tra ?? r.tong_tien ?? 0)}
                  </td>
                  <td>
                    <StatusPill status={r.trang_thai} />
                  </td>
                  <td className="text-right space-x-2 whitespace-nowrap">
                    {canConfirmDebt && r.trang_thai === 'CHO_XAC_NHAN_CONG_NO' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleConfirmDebt(r)}
                          className="kinetic-btn-lime py-1 px-2.5 text-xs"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Xác nhận giảm nợ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget(r);
                            setRejectReason('');
                          }}
                          className="kinetic-btn-danger py-1 px-2.5 text-xs"
                        >
                          <X className="w-3.5 h-3.5" />
                          Từ chối
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-[#475569]">Đã chốt</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Return Receipt Modal (UC25) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Lập Phiếu Trả hàng từ Phiếu xuất đã giao (UC25)"
        subtitle="Số lượng trả khớp đúng Lô hàng gốc và cập nhật tồn kho (lỗi hoặc bán được)"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleCreateReturn} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Phiếu xuất đã giao</label>
              <select
                value={selectedShipmentId}
                onChange={(e) => handleSelectShipment(e.target.value)}
                className="kinetic-select"
              >
                {shipments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.ma_phieu || `PX-${s.id}`} — {s.ten_dai_ly} ({formatVND(s.tong_tien)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Tình trạng hàng nhập lại</label>
              <select
                value={itemCondition}
                onChange={(e) => setItemCondition(e.target.value as 'HANG_LOI' | 'BAN_DUOC')}
                className="kinetic-select"
              >
                <option value="HANG_LOI">Hàng lỗi / hư hỏng (vào tồn lỗi)</option>
                <option value="BAN_DUOC">Còn nguyên vẹn (vào tồn khả dụng)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase mb-1">Lý do trả hàng</label>
            <input
              type="text"
              required
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              className="kinetic-input"
            />
          </div>

          {selectedShipment && (
            <div className="kinetic-table-wrap max-h-64 overflow-y-auto">
              <table className="kinetic-table">
                <thead>
                  <tr>
                    <th>SKU · Hàng hóa</th>
                    <th>Số Lô gốc</th>
                    <th className="text-right">Đã giao</th>
                    <th className="text-right">Đơn giá</th>
                    <th className="text-right">SL Trả</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedShipment.items || selectedShipment.chi_tiet || []).map(
                    (it: any, idx: number) => {
                      const key = `${it.hang_hoa_id}_${it.lo_hang_id}`;
                      const maxQty = Number(it.so_luong || 0);
                      return (
                        <tr key={`${key}-${idx}`}>
                          <td className="text-xs">
                            <span className="font-mono font-bold text-[#1D4ED8]">{it.ma_hang}</span>{' '}
                            {it.ten_hang}
                          </td>
                          <td className="font-mono text-xs font-bold">{it.ma_lo}</td>
                          <td className="text-right font-mono text-xs">{maxQty}</td>
                          <td className="text-right font-mono text-xs">{formatVND(it.don_gia)}</td>
                          <td className="text-right w-24">
                            <input
                              type="number"
                              min={0}
                              max={maxQty}
                              value={returnQtyMap[key] ?? 0}
                              onChange={(e) =>
                                setReturnQtyMap((prev) => ({
                                  ...prev,
                                  [key]: Math.min(maxQty, Math.max(0, Number(e.target.value))),
                                }))
                              }
                              className="kinetic-input font-mono text-xs text-right py-1"
                            />
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="kinetic-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={submitting} className="kinetic-btn-primary">
              {submitting ? 'Đang gửi...' : 'Tạo phiếu trả hàng'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reject Debt Reduction Modal */}
      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title={`Từ chối giảm công nợ ${rejectTarget?.ma_phieu || `#${rejectTarget?.id}`}`}
      >
        <form onSubmit={handleRejectDebt} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase mb-1">
              Lý do từ chối điều chỉnh công nợ
            </label>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="kinetic-input"
              placeholder="Chứng từ đối chiếu chưa khớp biên bản giao nhận..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className="kinetic-btn-secondary"
            >
              Hủy
            </button>
            <button type="submit" className="kinetic-btn-danger">
              Xác nhận từ chối
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
