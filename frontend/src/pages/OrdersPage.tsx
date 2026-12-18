import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Eye, Plus, RefreshCw, Truck, X, XCircle } from 'lucide-react';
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

export const OrdersPage: React.FC = () => {
  const { user } = useAuth();
  const canApprove = user?.vai_tro === 'TRUONG_PHONG_KD' || user?.vai_tro === 'QUAN_TRI';
  const canCreate =
    user?.vai_tro === 'DAI_LY' || user?.vai_tro === 'TRUONG_PHONG_KD' || user?.vai_tro === 'QUAN_TRI';
  const canCancel =
    user?.vai_tro === 'DAI_LY' || user?.vai_tro === 'TRUONG_PHONG_KD' || user?.vai_tro === 'QUAN_TRI';
  const canShipFefo = user?.vai_tro === 'THU_KHO' || user?.vai_tro === 'QUAN_TRI';

  const [orders, setOrders] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Detail modal
  const [detailOrder, setDetailOrder] = useState<any | null>(null);

  // Reject / Cancel reason modal
  const [actionModal, setActionModal] = useState<{
    mode: 'reject' | 'cancel';
    order: any;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<any>('/api/orders');
      const list = res?.data || res || [];
      setOrders(Array.isArray(list) ? list : []);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải danh sách đơn hàng.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleOpenDetail = async (id: number) => {
    try {
      const res = await api.get<any>(`/api/orders/${id}`);
      setDetailOrder(res?.data || res);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải chi tiết đơn.' });
    }
  };

  const handleApproveOrder = async (order: any) => {
    setNotice(null);
    try {
      await api.post(`/api/orders/${order.id}/approve`, {});
      setNotice({
        type: 'success',
        message: `Đã duyệt đơn ${order.ma_don || `#${order.id}`} (UC18). Thủ kho có thể xuất FEFO ngay.`,
      });
      await loadOrders();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể duyệt đơn hàng.' });
    }
  };

  const handleConfirmRejectOrCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    setActionBusy(true);
    setNotice(null);
    try {
      const { mode, order } = actionModal;
      if (mode === 'reject') {
        await api.post(`/api/orders/${order.id}/reject`, {
          ly_do_tu_choi: reason.trim() || 'Không đạt điều kiện phê duyệt',
        });
      } else {
        await api.post(`/api/orders/${order.id}/cancel`, {
          ly_do: reason.trim() || 'Đại lý hủy đơn trước khi xuất kho',
        });
      }
      setNotice({
        type: 'success',
        message:
          mode === 'reject'
            ? `Đã từ chối đơn ${order.ma_don || `#${order.id}`} (UC18).`
            : `Đã hủy đơn ${order.ma_don || `#${order.id}`} và giải phóng công nợ tạm tính (UC19).`,
      });
      setActionModal(null);
      setReason('');
      await loadOrders();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Thao tác thất bại.' });
    } finally {
      setActionBusy(false);
    }
  };

  const pendingCount = orders.filter((o) => o.trang_thai === 'CHO_DUYET').length;
  const approvedCount = orders.filter((o) => o.trang_thai === 'DA_DUYET').length;
  const deliveredCount = orders.filter((o) => o.trang_thai === 'DA_GIAO').length;
  const filtered = orders.filter((o) => statusFilter === 'ALL' || o.trang_thai === statusFilter);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Tổng đơn hàng" value={orders.length} tone="cobalt" />
        <KpiCard
          label="Chờ TPKD duyệt (UC18)"
          value={pendingCount}
          tone={pendingCount > 0 ? 'warn' : 'white'}
        />
        <KpiCard label="Đã duyệt · Chờ xuất FEFO" value={approvedCount} tone="lime" />
        <KpiCard label="Đã giao thành công" value={deliveredCount} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { k: 'ALL', l: 'Tất cả' },
            { k: 'CHO_DUYET', l: `Chờ duyệt (${pendingCount})` },
            { k: 'DA_DUYET', l: `Đã duyệt (${approvedCount})` },
            { k: 'DA_XUAT_KHO', l: 'Đã xuất kho' },
            { k: 'DA_GIAO', l: 'Đã giao' },
            { k: 'HUY', l: 'Đã hủy' },
          ].map((item) => (
            <button
              key={item.k}
              type="button"
              onClick={() => setStatusFilter(item.k)}
              className={`kinetic-pill px-3 py-1.5 cursor-pointer ${
                statusFilter === item.k ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
              }`}
            >
              {item.l}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={loadOrders} className="kinetic-btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
          {canCreate && (
            <Link to="/orders/new" className="kinetic-btn-lime py-1.5 px-3 text-xs">
              <Plus className="w-3.5 h-3.5" />
              Tạo đơn hàng (UC16)
            </Link>
          )}
        </div>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {loading ? (
        <LoadingBox />
      ) : filtered.length === 0 ? (
        <EmptyBox title="Không có đơn hàng nào khớp trạng thái" />
      ) : (
        <div className="kinetic-table-wrap">
          <table className="kinetic-table">
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Đại lý</th>
                <th>Kho xuất</th>
                <th>Ngày đặt</th>
                <th className="text-right">Tổng tiền</th>
                <th>Trạng thái</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => {
                const canBeCancelled =
                  canCancel && (o.trang_thai === 'CHO_DUYET' || o.trang_thai === 'DA_DUYET');
                return (
                  <tr key={o.id}>
                    <td className="font-mono text-xs font-bold text-[#1D4ED8]">
                      {o.ma_don || `DH-${o.id}`}
                    </td>
                    <td>
                      <div className="font-bold text-xs">{o.ten_dai_ly || `ĐL #${o.dai_ly_id}`}</div>
                      {o.ma_dai_ly && (
                        <div className="font-mono text-[11px] text-[#475569]">{o.ma_dai_ly}</div>
                      )}
                    </td>
                    <td className="text-xs font-semibold">{o.ten_kho || `Kho #${o.kho_id || '—'}`}</td>
                    <td className="font-mono text-xs">{formatDateTime(o.ngay_dat || o.created_at)}</td>
                    <td className="text-right font-mono text-xs font-bold">
                      {formatVND(o.tong_tien || 0)}
                    </td>
                    <td>
                      <StatusPill status={o.trang_thai} />
                    </td>
                    <td className="text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(o.id)}
                        className="kinetic-btn-secondary py-1 px-2.5 text-xs"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Xem
                      </button>

                      {canApprove && o.trang_thai === 'CHO_DUYET' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApproveOrder(o)}
                            className="kinetic-btn-lime py-1 px-2.5 text-xs"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Duyệt
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionModal({ mode: 'reject', order: o });
                              setReason('');
                            }}
                            className="kinetic-btn-danger py-1 px-2.5 text-xs"
                          >
                            <X className="w-3.5 h-3.5" />
                            Từ chối
                          </button>
                        </>
                      )}

                      {canBeCancelled && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionModal({ mode: 'cancel', order: o });
                            setReason('');
                          }}
                          className="kinetic-btn-danger py-1 px-2.5 text-xs"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Hủy đơn
                        </button>
                      )}

                      {canShipFefo && o.trang_thai === 'DA_DUYET' && (
                        <Link to="/delivery" className="kinetic-btn-primary py-1 px-2.5 text-xs">
                          <Truck className="w-3.5 h-3.5" />
                          Xuất FEFO
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail Modal */}
      <Modal
        open={!!detailOrder}
        onClose={() => setDetailOrder(null)}
        title={`Chi tiết Đơn hàng ${detailOrder?.ma_don || `#${detailOrder?.id}`}`}
        maxWidth="max-w-3xl"
      >
        {detailOrder && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-[#F1F5FD] border-2 border-[#0F172A] rounded-xl text-xs">
              <div>
                <div className="text-[#475569]">Đại lý</div>
                <div className="font-bold">{detailOrder.ten_dai_ly}</div>
              </div>
              <div>
                <div className="text-[#475569]">Kho xuất</div>
                <div className="font-bold">{detailOrder.ten_kho || '—'}</div>
              </div>
              <div>
                <div className="text-[#475569]">Trạng thái</div>
                <div className="mt-0.5">
                  <StatusPill status={detailOrder.trang_thai} />
                </div>
              </div>
              <div>
                <div className="text-[#475569]">Tổng tiền</div>
                <div className="font-mono font-bold text-[#1D4ED8]">
                  {formatVND(detailOrder.tong_tien)}
                </div>
              </div>
            </div>

            <div className="kinetic-table-wrap">
              <table className="kinetic-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Tên hàng</th>
                    <th className="text-right">SL</th>
                    <th className="text-right">Đơn giá</th>
                    <th className="text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {(detailOrder.items || detailOrder.chi_tiet || []).map((it: any, idx: number) => (
                    <tr key={it.id || idx}>
                      <td className="font-mono text-xs font-bold text-[#1D4ED8]">{it.ma_hang}</td>
                      <td className="text-xs font-semibold">{it.ten_hang}</td>
                      <td className="text-right font-mono text-xs font-bold">{it.so_luong}</td>
                      <td className="text-right font-mono text-xs">{formatVND(it.don_gia)}</td>
                      <td className="text-right font-mono text-xs font-bold">
                        {formatVND(it.thanh_tien || Number(it.so_luong) * Number(it.don_gia))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Reject / Cancel Modal */}
      <Modal
        open={!!actionModal}
        onClose={() => setActionModal(null)}
        title={
          actionModal?.mode === 'reject'
            ? `Từ chối Đơn ${actionModal?.order?.ma_don || ''}`
            : `Hủy Đơn trước khi giao (UC19)`
        }
        subtitle={
          actionModal?.mode === 'cancel'
            ? 'Hủy đơn sẽ hoàn giải phóng phần công nợ tạm tính của đại lý'
            : undefined
        }
      >
        <form onSubmit={handleConfirmRejectOrCancel} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase mb-1">
              Lý do {actionModal?.mode === 'reject' ? 'từ chối' : 'hủy đơn'}
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="kinetic-input"
              placeholder="Nhập lý do chi tiết..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActionModal(null)}
              className="kinetic-btn-secondary"
            >
              Đóng
            </button>
            <button type="submit" disabled={actionBusy} className="kinetic-btn-danger">
              {actionBusy ? 'Đang xử lý...' : 'Xác nhận'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
