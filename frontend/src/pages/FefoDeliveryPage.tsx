import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatDateTime, formatNumber, formatVND } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import {
  EmptyBox,
  KpiCard,
  LoadingBox,
  Modal,
  StatusPill,
  ToastBanner,
} from '../components/KineticUI';

export const FefoDeliveryPage: React.FC = () => {
  const { user } = useAuth();
  const canFefoShip = user?.vai_tro === 'THU_KHO' || user?.vai_tro === 'QUAN_TRI';
  const canDeliver = user?.vai_tro === 'NHAN_VIEN_KHO' || user?.vai_tro === 'QUAN_TRI';

  const [approvedOrders, setApprovedOrders] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [selectedKhoId, setSelectedKhoId] = useState<string>('');
  const [fefoPreview, setFefoPreview] = useState<any | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Transaction Lock 2nd-check Confirmation Modal (UC21)
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [lockConfirmed, setLockConfirmed] = useState(false);
  const [shipNote, setShipNote] = useState('Xuất kho FEFO ưu tiên HSD sớm nhất');
  const [shippingBusy, setShippingBusy] = useState(false);

  // Delivery confirmation (UC22 + UC23)
  const [deliverBusyId, setDeliverBusyId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [oRes, sRes, wRes] = await Promise.all([
        api.get<any>('/api/orders?trang_thai=DA_DUYET'),
        api.get<any>('/api/orders/shipments'),
        api.get<any>('/api/catalog/warehouses'),
      ]);
      const oList = Array.isArray(oRes?.data || oRes)
        ? (oRes?.data || oRes).filter((o: any) => o.trang_thai === 'DA_DUYET')
        : [];
      const sList = Array.isArray(sRes?.data || sRes) ? (sRes?.data || sRes) : [];
      const wList = Array.isArray(wRes?.data || wRes) ? (wRes?.data || wRes) : [];

      setApprovedOrders(oList);
      setShipments(sList);
      setWarehouses(wList);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải danh sách xuất kho / giao hàng.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fetchFefoPreview = async (order: any, khoOverride?: string) => {
    setSelectedOrder(order);
    const targetKho = khoOverride || (order.kho_id ? String(order.kho_id) : String(warehouses[0]?.id || '1'));
    setSelectedKhoId(targetKho);
    setFefoPreview(null);
    setPreviewLoading(true);
    setNotice(null);
    try {
      const query = targetKho ? `?kho_id=${targetKho}` : '';
      const res = await api.get<any>(`/api/orders/${order.id}/fefo-preview${query}`);
      setFefoPreview(res?.data || res);
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || `Không thể tính phân bổ FEFO cho đơn ${order.ma_don}.`,
      });
    } finally {
      setPreviewLoading(false);
    }
  };

  const openLockModal = () => {
    setLockConfirmed(false);
    setLockModalOpen(true);
  };

  const handleExecuteFefoShip = async () => {
    if (!selectedOrder || !lockConfirmed) return;
    setShippingBusy(true);
    setNotice(null);
    try {
      await api.post(`/api/orders/${selectedOrder.id}/ship`, {
        kho_id: Number(selectedKhoId || fefoPreview?.kho_id || selectedOrder.kho_id),
        ghi_chu: shipNote.trim() || 'Xuất kho FEFO',
      });
      setLockModalOpen(false);
      setSelectedOrder(null);
      setFefoPreview(null);
      setNotice({
        type: 'success',
        message: `Đã xuất kho FEFO thành công cho đơn ${selectedOrder.ma_don || `#${selectedOrder.id}`} (UC21). Phiếu xuất chuyển sang Chờ giao.`,
      });
      await loadData();
    } catch (err: any) {
      setNotice({
        type: 'error',
        message: err?.message || 'Xuất kho FEFO thất bại (kiểm tra khóa giao dịch hoặc tồn kho).',
      });
    } finally {
      setShippingBusy(false);
    }
  };

  const handleConfirmDelivery = async (shipment: any) => {
    setDeliverBusyId(shipment.id);
    setNotice(null);
    try {
      await api.post(`/api/orders/shipments/${shipment.id}/deliver`, {});
      setNotice({
        type: 'success',
        message: `Đã xác nhận giao hàng phiếu ${shipment.ma_phieu || `#${shipment.id}`} (UC22) và tự động ghi sổ Công nợ (UC23).`,
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể xác nhận giao hàng.' });
    } finally {
      setDeliverBusyId(null);
    }
  };

  const pendingDeliver = shipments.filter((s) => s.trang_thai === 'CHO_GIAO').length;
  const deliveredCount = shipments.filter((s) => s.trang_thai === 'DA_GIAO').length;

  // Flatten allocations[].lots[] per docs/api-contract.md
  const allocations: any[] = fefoPreview?.allocations || [];
  const flattenedLots: Array<{
    ma_hang: string;
    ten_hang: string;
    so_luong_dat: number;
    thieu: number;
    lo_hang_id: number;
    ma_lo: string;
    han_su_dung: string;
    ngay_nhap: string;
    ton_kha_dung: number;
    so_luong_xuat: number;
  }> = [];

  allocations.forEach((sku: any) => {
    if (Array.isArray(sku.lots) && sku.lots.length > 0) {
      sku.lots.forEach((lot: any) => {
        flattenedLots.push({
          ma_hang: sku.ma_hang,
          ten_hang: sku.ten_hang,
          so_luong_dat: Number(sku.so_luong_dat || 0),
          thieu: Number(sku.thieu || 0),
          lo_hang_id: lot.lo_hang_id,
          ma_lo: lot.ma_lo,
          han_su_dung: lot.han_su_dung,
          ngay_nhap: lot.ngay_nhap,
          ton_kha_dung: Number(lot.ton_kha_dung || 0),
          so_luong_xuat: Number(lot.so_luong_xuat || 0),
        });
      });
    } else if (sku.lo_hang_id) {
      flattenedLots.push({
        ma_hang: sku.ma_hang,
        ten_hang: sku.ten_hang,
        so_luong_dat: Number(sku.so_luong_dat || sku.so_luong || 0),
        thieu: Number(sku.thieu || 0),
        lo_hang_id: sku.lo_hang_id,
        ma_lo: sku.ma_lo,
        han_su_dung: sku.han_su_dung,
        ngay_nhap: sku.ngay_nhap,
        ton_kha_dung: Number(sku.ton_kha_dung || 0),
        so_luong_xuat: Number(sku.so_luong_xuat || sku.so_luong || 0),
      });
    }
  });

  const canFulfill = fefoPreview?.can_fulfill !== false && flattenedLots.length > 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label="Đơn đã duyệt chờ xuất FEFO"
          value={approvedOrders.length}
          tone={approvedOrders.length > 0 ? 'warn' : 'white'}
          hint="Thủ kho xem phân bổ lô & xuất FEFO (UC21)"
          icon={<PackageCheck className="w-5 h-5 text-[#92400E]" />}
        />
        <KpiCard
          label="Phiếu xuất đang chờ giao (UC22)"
          value={pendingDeliver}
          tone="cobalt"
          hint="NV Kho xác nhận giao -> tự động ghi nợ (UC23)"
          icon={<Truck className="w-5 h-5 text-[#BEF264]" />}
        />
        <KpiCard
          label="Đã giao & ghi sổ nợ"
          value={deliveredCount}
          tone="lime"
          icon={<CheckCircle2 className="w-5 h-5 text-[#0F172A]" />}
        />
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {loading ? (
        <LoadingBox />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Approved Orders ready for FEFO */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-extrabold text-base">
                1. Đơn chờ xuất kho FEFO (UC21)
              </h2>
              <button type="button" onClick={loadData} className="kinetic-btn-secondary py-1 px-2.5 text-xs">
                <RefreshCw className="w-3.5 h-3.5" />
                Làm mới
              </button>
            </div>

            {approvedOrders.length === 0 ? (
              <EmptyBox title="Không có đơn hàng DA_DUYET chờ xuất kho" />
            ) : (
              <div className="space-y-3">
                {approvedOrders.map((o) => {
                  const active = selectedOrder?.id === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      disabled={!canFefoShip}
                      onClick={() => fetchFefoPreview(o)}
                      className={`w-full text-left p-4 border-2 border-[#0F172A] rounded-xl shadow-[3px_3px_0_#0F172A] transition-all ${
                        active ? 'bg-[#DBEAFE]' : 'bg-white hover:bg-[#F8FAFF]'
                      } ${!canFefoShip ? 'opacity-70 cursor-not-allowed' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-extrabold text-[#1D4ED8]">
                          {o.ma_don || `DH-${o.id}`}
                        </span>
                        <StatusPill status={o.trang_thai} />
                      </div>
                      <div className="text-sm font-bold mt-1">{o.ten_dai_ly}</div>
                      <div className="flex items-center justify-between text-xs text-[#475569] mt-2">
                        <span>{o.ten_kho || 'Chưa gán kho'}</span>
                        <span className="font-mono font-bold text-[#0F172A]">
                          {formatVND(o.tong_tien)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: FEFO Lot Allocation Table */}
          <div className="lg:col-span-7 kinetic-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="font-display font-extrabold text-base">
                  2. Bảng Phân bổ Lô FEFO (Ưu tiên HSD sớm nhất)
                </h2>
                <p className="text-xs text-[#475569]">
                  {selectedOrder
                    ? `Đang xem đơn ${selectedOrder.ma_don || `#${selectedOrder.id}`} — ${selectedOrder.ten_dai_ly}`
                    : canFefoShip
                    ? 'Chọn một đơn hàng ở cột bên trái để tính toán lô xuất FEFO.'
                    : 'Chỉ Thủ kho / Quản trị viên thực hiện bước xuất kho FEFO; NV Kho xác nhận giao ở mục 3 bên dưới.'}
                </p>
              </div>
              <StatusPill tone="lime" label="FEFO SORTED" />
            </div>

            {selectedOrder && warehouses.length > 0 && (
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold uppercase">Kho xuất FEFO:</span>
                <select
                  value={selectedKhoId}
                  onChange={(e) => fetchFefoPreview(selectedOrder, e.target.value)}
                  className="kinetic-select w-auto text-xs font-bold"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.ma_kho} — {w.ten_kho}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {previewLoading ? (
              <LoadingBox label="Đang tính toán phân bổ lô FEFO..." />
            ) : !selectedOrder ? (
              <div className="p-8 text-center bg-[#F1F5FD] border-2 border-dashed border-[#0F172A] rounded-xl text-sm text-[#475569]">
                Chưa chọn đơn hàng.
              </div>
            ) : !canFulfill ? (
              <div className="p-6 bg-[#FFE4E6] border-2 border-[#0F172A] rounded-xl text-sm font-semibold text-[#BE123C]">
                Không đủ tồn kho khả dụng tại kho đã chọn để đáp ứng toàn bộ đơn hàng (FEFO không cho phép xuất thiếu). Hãy thử đổi kho khác.
              </div>
            ) : (
              <>
                <div className="kinetic-table-wrap">
                  <table className="kinetic-table">
                    <thead>
                      <tr>
                        <th>SKU · Sản phẩm</th>
                        <th>Số Lô (FEFO)</th>
                        <th>Hạn sử dụng</th>
                        <th className="text-right">SL Xuất</th>
                        <th className="text-right">Tồn lô</th>
                      </tr>
                    </thead>
                    <tbody>
                      {flattenedLots.map((a, idx) => (
                        <tr key={`${a.lo_hang_id}-${idx}`}>
                          <td className="text-xs">
                            <div className="font-mono font-bold text-[#1D4ED8]">{a.ma_hang}</div>
                            <div className="font-semibold">{a.ten_hang}</div>
                          </td>
                          <td className="font-mono text-xs font-extrabold">{a.ma_lo}</td>
                          <td className="font-mono text-xs font-bold text-[#BE123C]">
                            {formatDate(a.han_su_dung)}
                          </td>
                          <td className="text-right font-mono text-sm font-extrabold text-[#065F46]">
                            {formatNumber(a.so_luong_xuat)}
                          </td>
                          <td className="text-right font-mono text-xs text-[#475569]">
                            {formatNumber(a.ton_kha_dung)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {canFefoShip && (
                  <div className="flex justify-end">
                    <button type="button" onClick={openLockModal} className="kinetic-btn-primary">
                      <Lock className="w-4 h-4" />
                      <span>Khóa giao dịch &amp; Xuất kho FEFO (UC21)</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Shipments Delivery Confirmation Queue (UC22 + UC23) */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display font-extrabold text-lg">
              3. Danh sách Phiếu xuất &amp; Xác nhận Giao hàng (UC22 · UC23)
            </h2>
            <p className="text-xs text-[#475569]">
              Khi Nhân viên kho bấm <b>Xác nhận Đã giao</b>, hệ thống tự động chốt Sổ Công nợ đại lý (UC23).
            </p>
          </div>
          <StatusPill tone="cobalt" label={`${shipments.length} phiếu xuất`} />
        </div>

        {shipments.length === 0 ? (
          <EmptyBox title="Chưa có phiếu xuất kho nào" />
        ) : (
          <div className="kinetic-table-wrap">
            <table className="kinetic-table">
              <thead>
                <tr>
                  <th>Mã phiếu xuất</th>
                  <th>Mã đơn hàng</th>
                  <th>Đại lý</th>
                  <th>Kho xuất</th>
                  <th>Ngày xuất</th>
                  <th className="text-right">Giá trị</th>
                  <th>Trạng thái</th>
                  <th className="text-right">Giao hàng (UC22·23)</th>
                </tr>
              </thead>
              <tbody>
                {shipments.map((s) => (
                  <tr key={s.id}>
                    <td className="font-mono text-xs font-bold text-[#1D4ED8]">
                      {s.ma_phieu || `PX-${s.id}`}
                    </td>
                    <td className="font-mono text-xs font-bold">{s.ma_don || `DH-${s.don_hang_id}`}</td>
                    <td className="text-xs font-bold">{s.ten_dai_ly}</td>
                    <td className="text-xs">{s.ten_kho}</td>
                    <td className="font-mono text-xs">{formatDateTime(s.ngay_xuat || s.created_at)}</td>
                    <td className="text-right font-mono text-xs font-bold">
                      {formatVND(s.tong_tien || 0)}
                    </td>
                    <td>
                      <StatusPill status={s.trang_thai} />
                    </td>
                    <td className="text-right">
                      {s.trang_thai === 'CHO_GIAO' ? (
                        canDeliver ? (
                          <button
                            type="button"
                            disabled={deliverBusyId === s.id}
                            onClick={() => handleConfirmDelivery(s)}
                            className="kinetic-btn-lime py-1 px-3 text-xs"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            {deliverBusyId === s.id ? 'Đang chốt...' : 'Xác nhận Đã giao'}
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-[#92400E]">Chờ NV Kho giao</span>
                        )
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#065F46]">
                          <ShieldCheck className="w-4 h-4" />
                          Đã ghi nợ
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transaction Lock 2nd-check Confirmation Modal */}
      <Modal
        open={lockModalOpen}
        onClose={() => setLockModalOpen(false)}
        title="Xác nhận Khóa Giao dịch Xuất kho FEFO (Bước 2/2)"
        subtitle="Thao tác trừ tồn kho theo Transaction Lock (SELECT ... FOR UPDATE) và không thể hoàn tác"
      >
        <div className="space-y-4">
          <div className="p-4 bg-[#FEF3C7] border-2 border-[#0F172A] rounded-xl flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-[#92400E] shrink-0 mt-0.5" />
            <div className="text-xs space-y-1 text-[#0F172A]">
              <p className="font-bold">
                Đơn hàng: {selectedOrder?.ma_don || `#${selectedOrder?.id}`} — {selectedOrder?.ten_dai_ly}
              </p>
              <p>
                Hệ thống sẽ khóa dòng tồn kho, trừ đúng {flattenedLots.length} dòng phân bổ lô FEFO ưu tiên hạn sử dụng gần nhất và tạo Phiếu xuất kho.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase mb-1">Ghi chú phiếu xuất</label>
            <input
              type="text"
              value={shipNote}
              onChange={(e) => setShipNote(e.target.value)}
              className="kinetic-input"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 bg-[#F1F5FD] border-2 border-[#0F172A] rounded-xl cursor-pointer">
            <input
              type="checkbox"
              checked={lockConfirmed}
              onChange={(e) => setLockConfirmed(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#1D4ED8]"
            />
            <span className="text-xs font-bold text-[#0F172A]">
              Tôi xác nhận đã đối chiếu đúng Số lô và Hạn sử dụng thực tế trên kệ kho, đồng ý khóa giao dịch xuất kho.
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLockModalOpen(false)}
              className="kinetic-btn-secondary"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!lockConfirmed || shippingBusy}
              onClick={handleExecuteFefoShip}
              className="kinetic-btn-primary"
            >
              <Lock className="w-4 h-4" />
              {shippingBusy ? 'Đang xuất kho...' : 'Thực thi Xuất kho FEFO'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
