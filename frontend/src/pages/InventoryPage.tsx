import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import { daysUntil, formatDate, formatDateTime, formatNumber } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import {
  EmptyBox,
  KpiCard,
  LoadingBox,
  Modal,
  StatusPill,
  ToastBanner,
} from '../components/KineticUI';

type InventoryTab = 'stock' | 'near-expiry' | 'stocktakes';

export const InventoryPage: React.FC = () => {
  const { user } = useAuth();
  const canStocktakeCreate =
    user?.vai_tro === 'NHAN_VIEN_KHO' ||
    user?.vai_tro === 'THU_KHO' ||
    user?.vai_tro === 'QUAN_TRI';
  const canStocktakeApprove = user?.vai_tro === 'THU_KHO' || user?.vai_tro === 'QUAN_TRI';
  const canViewNearExpiry = user?.vai_tro !== 'DAI_LY' && user?.vai_tro !== 'KE_TOAN';
  const canViewStocktakes =
    user?.vai_tro === 'THU_KHO' || user?.vai_tro === 'NHAN_VIEN_KHO' || user?.vai_tro === 'QUAN_TRI';

  const [tab, setTab] = useState<InventoryTab>('stock');
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [stockRows, setStockRows] = useState<any[]>([]);
  const [nearExpiryRows, setNearExpiryRows] = useState<any[]>([]);
  const [stocktakes, setStocktakes] = useState<any[]>([]);
  const [expiryWindow, setExpiryWindow] = useState<15 | 30>(30);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Stocktake modal (UC14)
  const [stOpen, setStOpen] = useState(false);
  const [stKhoId, setStKhoId] = useState('');
  const [stGhiChu, setStGhiChu] = useState('Kiểm kê định kỳ cuối tuần');
  const [stCounts, setStCounts] = useState<Record<number, number>>({});
  const [stSubmitting, setStSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const khoQuery = warehouseFilter !== 'ALL' ? `?kho_id=${warehouseFilter}` : '';
      const expiryQuery = warehouseFilter !== 'ALL' ? `&kho_id=${warehouseFilter}` : '';

      const [wRes, sRes, neRes, stRes] = await Promise.allSettled([
        api.get<any>('/api/catalog/warehouses'),
        api.get<any>(`/api/inventory/stock${khoQuery}`),
        canViewNearExpiry
          ? api.get<any>(`/api/inventory/near-expiry?days=${expiryWindow}${expiryQuery}`)
          : Promise.resolve({ data: [] }),
        canViewStocktakes
          ? api.get<any>('/api/inventory/stocktakes')
          : Promise.resolve({ data: [] }),
      ]);

      if (wRes.status === 'fulfilled') {
        const list = wRes.value?.data || wRes.value || [];
        setWarehouses(Array.isArray(list) ? list : []);
      }
      if (sRes.status === 'fulfilled') {
        const list = sRes.value?.data || sRes.value || [];
        setStockRows(Array.isArray(list) ? list : []);
      }
      if (neRes.status === 'fulfilled') {
        const list = neRes.value?.data || neRes.value || [];
        setNearExpiryRows(Array.isArray(list) ? list : []);
      }
      if (stRes.status === 'fulfilled') {
        const list = stRes.value?.data || stRes.value || [];
        setStocktakes(Array.isArray(list) ? list : []);
      }
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải dữ liệu tồn kho.' });
    } finally {
      setLoading(false);
    }
  }, [warehouseFilter, expiryWindow, canViewNearExpiry, canViewStocktakes]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openStocktakeModal = () => {
    const defaultKho = warehouseFilter !== 'ALL' ? warehouseFilter : String(warehouses[0]?.id || '');
    setStKhoId(defaultKho);
    const matchingLots = stockRows.filter((r) => !defaultKho || String(r.kho_id) === defaultKho);
    const initCounts: Record<number, number> = {};
    matchingLots.slice(0, 12).forEach((lot) => {
      initCounts[lot.lo_hang_id] = Number(lot.so_luong_kha_dung || 0);
    });
    setStCounts(initCounts);
    setStOpen(true);
  };

  const handleKhoChangeInModal = (nextKhoId: string) => {
    setStKhoId(nextKhoId);
    const matchingLots = stockRows.filter((r) => String(r.kho_id) === nextKhoId);
    const initCounts: Record<number, number> = {};
    matchingLots.slice(0, 12).forEach((lot) => {
      initCounts[lot.lo_hang_id] = Number(lot.so_luong_kha_dung || 0);
    });
    setStCounts(initCounts);
  };

  const handleCreateStocktake = async (e: React.FormEvent) => {
    e.preventDefault();
    const matchingLots = stockRows.filter((r) => String(r.kho_id) === stKhoId).slice(0, 12);
    if (matchingLots.length === 0) {
      setNotice({ type: 'error', message: 'Kho đã chọn chưa có lô hàng nào để kiểm kê.' });
      return;
    }
    setStSubmitting(true);
    setNotice(null);
    try {
      await api.post('/api/inventory/stocktakes', {
        kho_id: Number(stKhoId),
        ghi_chu: stGhiChu.trim(),
        items: matchingLots.map((lot) => ({
          lo_hang_id: Number(lot.lo_hang_id),
          so_luong_thuc_te: Number(stCounts[lot.lo_hang_id] ?? lot.so_luong_kha_dung ?? 0),
          ghi_chu: '',
        })),
      });
      setStOpen(false);
      setTab('stocktakes');
      setNotice({
        type: 'success',
        message: 'Đã lập phiếu kiểm kê (UC14). Thủ kho có thể duyệt điều chỉnh chênh lệch tồn kho.',
      });
      await loadAll();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể lập phiếu kiểm kê.' });
    } finally {
      setStSubmitting(false);
    }
  };

  const handleApproveStocktake = async (id: number) => {
    setNotice(null);
    try {
      await api.post(`/api/inventory/stocktakes/${id}/approve`, {});
      setNotice({
        type: 'success',
        message: `Đã duyệt phiếu kiểm kê #${id} và cập nhật tồn kho theo số lượng thực tế (UC14).`,
      });
      await loadAll();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể duyệt kiểm kê.' });
    }
  };

  const q = search.trim().toLowerCase();
  const filteredStock = stockRows.filter(
    (r) =>
      !q ||
      String(r.ma_hang || '').toLowerCase().includes(q) ||
      String(r.ten_hang || '').toLowerCase().includes(q) ||
      String(r.ma_lo || '').toLowerCase().includes(q)
  );

  const totalAvail = stockRows.reduce((s, r) => s + Number(r.so_luong_kha_dung || 0), 0);
  const totalDefective = stockRows.reduce((s, r) => s + Number(r.so_luong_loi || 0), 0);
  const critical15 = nearExpiryRows.filter((r) => {
    const d = r.days_to_expiry ?? daysUntil(r.han_su_dung);
    return d !== null && d <= 15;
  }).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Tổng tồn khả dụng"
          value={formatNumber(totalAvail)}
          hint={`${stockRows.length} dòng lô hàng trên 3 kho`}
          tone="cobalt"
          icon={<Boxes className="w-5 h-5 text-[#BEF264]" />}
        />
        <KpiCard
          label="Cận hạn ≤ 15 ngày"
          value={critical15}
          hint="Ưu tiên xuất FEFO hoặc xả hàng"
          tone={critical15 > 0 ? 'error' : 'white'}
          icon={<AlertTriangle className="w-5 h-5 text-[#BE123C]" />}
        />
        <KpiCard
          label={`Cận hạn ≤ ${expiryWindow} ngày`}
          value={nearExpiryRows.length}
          hint="Cảnh báo hạn sử dụng (UC15)"
          tone={nearExpiryRows.length > 0 ? 'warn' : 'white'}
          icon={<Clock className="w-5 h-5 text-[#92400E]" />}
        />
        <KpiCard
          label="Tồn hàng lỗi / trả về"
          value={formatNumber(totalDefective)}
          hint={`${stocktakes.length} phiếu kiểm kê (UC14)`}
          tone="lime"
          icon={<ClipboardCheck className="w-5 h-5 text-[#0F172A]" />}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`kinetic-pill px-3.5 py-1.5 cursor-pointer ${
              tab === 'stock' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
            }`}
          >
            Tồn kho theo Lô (UC13)
          </button>
          {canViewNearExpiry && (
            <button
              type="button"
              onClick={() => setTab('near-expiry')}
              className={`kinetic-pill px-3.5 py-1.5 cursor-pointer ${
                tab === 'near-expiry' ? 'bg-[#BE123C] text-white' : 'bg-white text-[#0F172A]'
              }`}
            >
              Cảnh báo Cận hạn ({nearExpiryRows.length}) · UC15
            </button>
          )}
          {canViewStocktakes && (
            <button
              type="button"
              onClick={() => setTab('stocktakes')}
              className={`kinetic-pill px-3.5 py-1.5 cursor-pointer ${
                tab === 'stocktakes' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
              }`}
            >
              Kiểm kê &amp; Chênh lệch ({stocktakes.length}) · UC14
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="kinetic-select w-auto text-xs font-bold"
          >
            <option value="ALL">Tất cả 3 Kho (HN · ĐN · HCM)</option>
            {warehouses.map((w) => (
              <option key={w.id} value={String(w.id)}>
                {w.ma_kho} — {w.ten_kho}
              </option>
            ))}
          </select>
          <button type="button" onClick={loadAll} className="kinetic-btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
          {canStocktakeCreate && (
            <button type="button" onClick={openStocktakeModal} className="kinetic-btn-lime py-1.5 px-3 text-xs">
              <Plus className="w-3.5 h-3.5" />
              Tạo phiếu kiểm kê
            </button>
          )}
        </div>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {loading ? (
        <LoadingBox />
      ) : tab === 'stock' ? (
        <div className="space-y-3">
          <div className="kinetic-card p-3 flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm nhanh theo SKU, tên hàng, số lô..."
              className="kinetic-input max-w-md"
            />
            <span className="font-mono text-xs text-[#475569]">{filteredStock.length} lô tồn kho</span>
          </div>

          {filteredStock.length === 0 ? (
            <EmptyBox title="Không có dữ liệu tồn kho khớp bộ lọc" />
          ) : (
            <div className="kinetic-table-wrap">
              <table className="kinetic-table">
                <thead>
                  <tr>
                    <th>Kho</th>
                    <th>SKU</th>
                    <th>Tên hàng hóa</th>
                    <th>Số Lô</th>
                    <th>Hạn sử dụng</th>
                    <th className="text-right">Khả dụng</th>
                    <th className="text-right">Hàng lỗi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStock.map((r, i) => {
                    const left = r.days_to_expiry ?? daysUntil(r.han_su_dung);
                    const isUrgent = left !== null && left <= 15;
                    const isWarn = left !== null && left > 15 && left <= 30;
                    return (
                      <tr key={r.ton_kho_id || `${r.kho_id}-${r.lo_hang_id}-${i}`}>
                        <td>
                          <StatusPill tone="cobalt" label={r.ma_kho || `KHO-${r.kho_id}`} />
                        </td>
                        <td className="font-mono text-xs font-bold text-[#1D4ED8]">{r.ma_hang}</td>
                        <td className="font-semibold text-xs">{r.ten_hang}</td>
                        <td className="font-mono text-xs font-bold">{r.ma_lo}</td>
                        <td className="font-mono text-xs">
                          <span>{formatDate(r.han_su_dung)}</span>
                          {left !== null && (
                            <span
                              className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold border border-[#0F172A] ${
                                isUrgent
                                  ? 'bg-[#FFE4E6] text-[#BE123C]'
                                  : isWarn
                                  ? 'bg-[#FEF3C7] text-[#92400E]'
                                  : 'bg-[#ECFDF5] text-[#065F46]'
                              }`}
                            >
                              {left}d
                            </span>
                          )}
                        </td>
                        <td className="text-right font-mono text-sm font-extrabold text-[#0F172A]">
                          {formatNumber(r.so_luong_kha_dung)}
                        </td>
                        <td className="text-right font-mono text-xs font-bold text-[#BE123C]">
                          {formatNumber(r.so_luong_loi)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'near-expiry' ? (
        <div className="space-y-3">
          <div className="kinetic-card p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase">Ngưỡng cảnh báo:</span>
              <button
                type="button"
                onClick={() => setExpiryWindow(15)}
                className={`kinetic-pill px-3 py-1 cursor-pointer ${
                  expiryWindow === 15 ? 'bg-[#FFE4E6] text-[#BE123C]' : 'bg-white'
                }`}
              >
                Khẩn cấp ≤ 15 ngày
              </button>
              <button
                type="button"
                onClick={() => setExpiryWindow(30)}
                className={`kinetic-pill px-3 py-1 cursor-pointer ${
                  expiryWindow === 30 ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-white'
                }`}
              >
                Theo dõi ≤ 30 ngày
              </button>
            </div>
            <span className="text-xs text-[#475569]">
              Hệ thống FEFO tự động ưu tiên xuất các lô này trước.
            </span>
          </div>

          {nearExpiryRows.length === 0 ? (
            <EmptyBox title={`Không có lô hàng nào cận hạn trong ${expiryWindow} ngày tới`} />
          ) : (
            <div className="kinetic-table-wrap">
              <table className="kinetic-table">
                <thead>
                  <tr>
                    <th>Mức cảnh báo</th>
                    <th>Kho</th>
                    <th>SKU</th>
                    <th>Tên hàng</th>
                    <th>Số Lô</th>
                    <th>Hạn sử dụng</th>
                    <th className="text-right">Còn lại</th>
                    <th className="text-right">Tồn khả dụng</th>
                  </tr>
                </thead>
                <tbody>
                  {nearExpiryRows.map((r, i) => {
                    const left = r.days_to_expiry ?? daysUntil(r.han_su_dung) ?? 0;
                    const isCritical = left <= 15;
                    return (
                      <tr key={r.ton_kho_id || `${r.kho_id}-${r.lo_hang_id}-${i}`}>
                        <td>
                          <StatusPill
                            tone={isCritical ? 'error' : 'warn'}
                            label={isCritical ? 'KHẨN CẤP ≤15d' : 'SẮP HẾT ≤30d'}
                          />
                        </td>
                        <td className="font-mono text-xs font-bold">{r.ma_kho}</td>
                        <td className="font-mono text-xs font-bold text-[#1D4ED8]">{r.ma_hang}</td>
                        <td className="text-xs font-semibold">{r.ten_hang}</td>
                        <td className="font-mono text-xs font-bold">{r.ma_lo}</td>
                        <td className="font-mono text-xs">{formatDate(r.han_su_dung)}</td>
                        <td className="text-right font-mono text-xs font-extrabold text-[#BE123C]">
                          {left} ngày
                        </td>
                        <td className="text-right font-mono text-sm font-bold">
                          {formatNumber(r.so_luong_kha_dung)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : stocktakes.length === 0 ? (
        <EmptyBox
          title="Chưa có phiếu kiểm kê nào"
          action={
            canStocktakeCreate ? (
              <button type="button" onClick={openStocktakeModal} className="kinetic-btn-lime">
                Lập phiếu kiểm kê ngay
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="kinetic-table-wrap">
          <table className="kinetic-table">
            <thead>
              <tr>
                <th>Mã kiểm kê</th>
                <th>Kho</th>
                <th>Ngày kiểm kê</th>
                <th>Ghi chú</th>
                <th>Trạng thái</th>
                <th className="text-right">Phê duyệt (UC14)</th>
              </tr>
            </thead>
            <tbody>
              {stocktakes.map((st) => (
                <tr key={st.id}>
                  <td className="font-mono text-xs font-bold text-[#1D4ED8]">
                    {st.ma_phieu || `KK-${st.id}`}
                  </td>
                  <td className="text-xs font-bold">{st.ten_kho || `Kho #${st.kho_id}`}</td>
                  <td className="font-mono text-xs">{formatDateTime(st.ngay_kiem_ke || st.created_at)}</td>
                  <td className="text-xs text-[#475569]">{st.ghi_chu || '—'}</td>
                  <td>
                    <StatusPill status={st.trang_thai} />
                  </td>
                  <td className="text-right">
                    {canStocktakeApprove &&
                    (st.trang_thai === 'CHO_DUYET' || st.trang_thai === 'DANG_KIEM_KE') ? (
                      <button
                        type="button"
                        onClick={() => handleApproveStocktake(st.id)}
                        className="kinetic-btn-lime py-1 px-3 text-xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Duyệt chênh lệch
                      </button>
                    ) : (
                      <span className="text-xs text-[#475569]">Đã xử lý</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Stocktake Modal */}
      <Modal
        open={stOpen}
        onClose={() => setStOpen(false)}
        title="Tạo Phiếu kiểm kê Kho (UC14)"
        subtitle="Nhập số lượng thực tế từng lô để tính chênh lệch và trình Thủ kho duyệt"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleCreateStocktake} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Kho kiểm kê</label>
              <select
                value={stKhoId}
                onChange={(e) => handleKhoChangeInModal(e.target.value)}
                className="kinetic-select"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.ma_kho} — {w.ten_kho}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Ghi chú kiểm kê</label>
              <input
                type="text"
                value={stGhiChu}
                onChange={(e) => setStGhiChu(e.target.value)}
                className="kinetic-input"
              />
            </div>
          </div>

          <div className="kinetic-table-wrap max-h-72 overflow-y-auto">
            <table className="kinetic-table">
              <thead>
                <tr>
                  <th>SKU · Tên hàng</th>
                  <th>Số Lô</th>
                  <th className="text-right">Tồn hệ thống</th>
                  <th className="text-right">Thực tế đếm</th>
                  <th className="text-right">Chênh lệch</th>
                </tr>
              </thead>
              <tbody>
                {stockRows
                  .filter((r) => String(r.kho_id) === stKhoId)
                  .slice(0, 12)
                  .map((lot) => {
                    const sysQty = Number(lot.so_luong_kha_dung || 0);
                    const realQty = stCounts[lot.lo_hang_id] ?? sysQty;
                    const diff = realQty - sysQty;
                    return (
                      <tr key={lot.lo_hang_id}>
                        <td className="text-xs">
                          <span className="font-mono font-bold text-[#1D4ED8]">{lot.ma_hang}</span>{' '}
                          <span>{lot.ten_hang}</span>
                        </td>
                        <td className="font-mono text-xs">{lot.ma_lo}</td>
                        <td className="text-right font-mono text-xs font-bold">{sysQty}</td>
                        <td className="text-right w-28">
                          <input
                            type="number"
                            min={0}
                            value={realQty}
                            onChange={(e) =>
                              setStCounts((prev) => ({
                                ...prev,
                                [lot.lo_hang_id]: Number(e.target.value),
                              }))
                            }
                            className="kinetic-input font-mono text-xs text-right py-1"
                          />
                        </td>
                        <td
                          className={`text-right font-mono text-xs font-bold ${
                            diff < 0 ? 'text-[#BE123C]' : diff > 0 ? 'text-[#065F46]' : 'text-[#475569]'
                          }`}
                        >
                          {diff > 0 ? `+${diff}` : diff}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStOpen(false)} className="kinetic-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={stSubmitting} className="kinetic-btn-primary">
              {stSubmitting ? 'Đang gửi...' : 'Lưu phiếu kiểm kê'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
