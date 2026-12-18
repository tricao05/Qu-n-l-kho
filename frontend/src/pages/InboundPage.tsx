import React, { useCallback, useEffect, useState } from 'react';
import { Check, Eye, PackagePlus, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatDateTime, formatVND, todayISO } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import {
  EmptyBox,
  KpiCard,
  LoadingBox,
  Modal,
  StatusPill,
  ToastBanner,
} from '../components/KineticUI';

interface InboundItemRow {
  hang_hoa_id: string;
  ma_lo: string;
  ngay_san_xuat: string;
  han_su_dung: string;
  so_luong: number;
  don_gia_nhap: number;
}

export const InboundPage: React.FC = () => {
  const { user } = useAuth();
  const canCreate =
    user?.vai_tro === 'NHAN_VIEN_KHO' ||
    user?.vai_tro === 'THU_KHO' ||
    user?.vai_tro === 'QUAN_TRI';
  const canApprove = user?.vai_tro === 'THU_KHO' || user?.vai_tro === 'QUAN_TRI';

  const [receipts, setReceipts] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [khoId, setKhoId] = useState('');
  const [nccId, setNccId] = useState('');
  const [ghiChu, setGhiChu] = useState('');
  const [rows, setRows] = useState<InboundItemRow[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Detail modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailData, setDetailData] = useState<any | null>(null);

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, wRes, sRes, pRes] = await Promise.all([
        api.get<any>('/api/inbound'),
        api.get<any>('/api/catalog/warehouses'),
        api.get<any>('/api/catalog/suppliers'),
        api.get<any>('/api/catalog/products'),
      ]);
      const rList = rRes?.data || rRes || [];
      const wList = wRes?.data || wRes || [];
      const sList = sRes?.data || sRes || [];
      const pList = pRes?.data || pRes || [];

      setReceipts(Array.isArray(rList) ? rList : []);
      setWarehouses(Array.isArray(wList) ? wList : []);
      setSuppliers(Array.isArray(sList) ? sList : []);
      setProducts(Array.isArray(pList) ? pList : []);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải danh sách phiếu nhập.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    const defaultProd = products[0];
    const futureDate = new Date();
    futureDate.setMonth(futureDate.getMonth() + 6);
    const defaultExpiry = futureDate.toISOString().slice(0, 10);

    setKhoId(warehouses[0]?.id ? String(warehouses[0].id) : '');
    setNccId(suppliers[0]?.id ? String(suppliers[0].id) : '');
    setGhiChu('');
    setRows([
      {
        hang_hoa_id: defaultProd?.id ? String(defaultProd.id) : '',
        ma_lo: `LOT-${todayISO().replace(/-/g, '')}-01`,
        ngay_san_xuat: todayISO(),
        han_su_dung: defaultExpiry,
        so_luong: 50,
        don_gia_nhap: Number(defaultProd?.gia_nhap || 120000),
      },
    ]);
    setCreateOpen(true);
  };

  const addRow = () => {
    const p = products[0];
    const futureDate = new Date();
    futureDate.setMonth(futureDate.getMonth() + 6);
    setRows((prev) => [
      ...prev,
      {
        hang_hoa_id: p?.id ? String(p.id) : '',
        ma_lo: `LOT-${todayISO().replace(/-/g, '')}-0${prev.length + 1}`,
        ngay_san_xuat: todayISO(),
        han_su_dung: futureDate.toISOString().slice(0, 10),
        so_luong: 20,
        don_gia_nhap: Number(p?.gia_nhap || 100000),
      },
    ]);
  };

  const updateRow = (idx: number, patch: Partial<InboundItemRow>) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.hang_hoa_id) {
          const found = products.find((p) => String(p.id) === patch.hang_hoa_id);
          if (found && found.gia_nhap) {
            next.don_gia_nhap = Number(found.gia_nhap);
          }
        }
        return next;
      })
    );
  };

  const handleCreateInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const today = todayISO();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.hang_hoa_id) {
        setNotice({ type: 'error', message: `Dòng #${i + 1}: Vui lòng chọn sản phẩm.` });
        return;
      }
      if (!r.ma_lo.trim()) {
        setNotice({ type: 'error', message: `Dòng #${i + 1}: Số lô (Lot) là bắt buộc (UC11).` });
        return;
      }
      if (!r.han_su_dung || r.han_su_dung <= today) {
        setNotice({
          type: 'error',
          message: `Dòng #${i + 1}: Hạn sử dụng (${r.han_su_dung}) phải lớn hơn ngày hôm nay (${today}) (UC11).`,
        });
        return;
      }
      if (r.so_luong <= 0) {
        setNotice({ type: 'error', message: `Dòng #${i + 1}: Số lượng phải > 0.` });
        return;
      }
    }

    setSubmitting(true);
    try {
      await api.post('/api/inbound', {
        kho_id: Number(khoId),
        nha_cung_cap_id: Number(nccId),
        ghi_chu: ghiChu.trim(),
        items: rows.map((r) => ({
          hang_hoa_id: Number(r.hang_hoa_id),
          ma_lo: r.ma_lo.trim(),
          ngay_san_xuat: r.ngay_san_xuat,
          han_su_dung: r.han_su_dung,
          so_luong: Number(r.so_luong),
          don_gia_nhap: Number(r.don_gia_nhap),
        })),
      });
      setCreateOpen(false);
      setNotice({
        type: 'success',
        message: 'Đã tạo phiếu nhập kho (trạng thái Chờ duyệt - UC10/UC11). Chờ Thủ kho phê duyệt nhập tồn.',
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tạo phiếu nhập.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDetail = async (id: number) => {
    try {
      const res = await api.get<any>(`/api/inbound/${id}`);
      setDetailData(res?.data || res);
      setDetailModalOpen(true);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải chi tiết phiếu nhập.' });
    }
  };

  const handleApprove = async (id: number) => {
    setNotice(null);
    try {
      await api.post(`/api/inbound/${id}/approve`, {});
      setNotice({
        type: 'success',
        message: `Đã duyệt phiếu nhập #${id} và cộng tồn kho theo từng lô (UC12).`,
      });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể duyệt phiếu nhập.' });
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      await api.post(`/api/inbound/${rejectTarget.id}/reject`, {
        ly_do_tu_choi: rejectReason.trim() || 'Sai thông tin lô hàng / HSD',
      });
      setRejectTarget(null);
      setRejectReason('');
      setNotice({ type: 'success', message: `Đã từ chối phiếu nhập #${rejectTarget.id}.` });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể từ chối phiếu nhập.' });
    }
  };

  const pendingCount = receipts.filter((r) => r.trang_thai === 'CHO_DUYET').length;
  const approvedCount = receipts.filter((r) => r.trang_thai === 'DA_DUYET').length;
  const filtered = receipts.filter((r) => statusFilter === 'ALL' || r.trang_thai === statusFilter);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Tổng phiếu nhập" value={receipts.length} tone="cobalt" />
        <KpiCard
          label="Chờ Thủ kho duyệt (UC12)"
          value={pendingCount}
          tone={pendingCount > 0 ? 'warn' : 'white'}
          hint="Cộng tồn kho ngay khi duyệt"
        />
        <KpiCard label="Đã nhập kho hoàn tất" value={approvedCount} tone="lime" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'ALL', label: 'Tất cả' },
            { key: 'CHO_DUYET', label: `Chờ duyệt (${pendingCount})` },
            { key: 'DA_DUYET', label: 'Đã duyệt' },
            { key: 'TU_CHOI', label: 'Từ chối' },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`kinetic-pill px-3.5 py-1.5 cursor-pointer ${
                statusFilter === f.key ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={loadData} className="kinetic-btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
          {canCreate && (
            <button type="button" onClick={openCreateModal} className="kinetic-btn-lime py-1.5 px-3 text-xs">
              <PackagePlus className="w-3.5 h-3.5" />
              Lập Phiếu nhập (UC10·11)
            </button>
          )}
        </div>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {loading ? (
        <LoadingBox />
      ) : filtered.length === 0 ? (
        <EmptyBox title="Không có phiếu nhập nào" />
      ) : (
        <div className="kinetic-table-wrap">
          <table className="kinetic-table">
            <thead>
              <tr>
                <th>Mã phiếu</th>
                <th>Kho nhập</th>
                <th>Nhà cung cấp</th>
                <th>Ngày lập</th>
                <th className="text-right">Tổng giá trị</th>
                <th>Trạng thái</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="font-mono text-xs font-bold text-[#1D4ED8]">
                    {r.ma_phieu || `PN-${r.id}`}
                  </td>
                  <td className="font-semibold text-xs">{r.ten_kho || `Kho #${r.kho_id}`}</td>
                  <td className="text-xs">{r.ten_ncc || `NCC #${r.nha_cung_cap_id}`}</td>
                  <td className="font-mono text-xs">{formatDateTime(r.ngay_nhap || r.created_at)}</td>
                  <td className="text-right font-mono text-xs font-bold">
                    {formatVND(r.tong_tien || 0)}
                  </td>
                  <td>
                    <StatusPill status={r.trang_thai} />
                  </td>
                  <td className="text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(r.id)}
                      className="kinetic-btn-secondary py-1 px-2.5 text-xs"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Chi tiết
                    </button>
                    {canApprove && r.trang_thai === 'CHO_DUYET' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleApprove(r.id)}
                          className="kinetic-btn-lime py-1 px-2.5 text-xs"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Duyệt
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
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Inbound Receipt Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Lập Phiếu nhập kho gắn Lô & Hạn sử dụng (UC10 · UC11)"
        subtitle="Bắt buộc nhập Số lô (Lot) và Hạn sử dụng > ngày hôm nay"
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleCreateInbound} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Kho nhận hàng</label>
              <select value={khoId} onChange={(e) => setKhoId(e.target.value)} className="kinetic-select">
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.ma_kho} — {w.ten_kho}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Nhà cung cấp</label>
              <select value={nccId} onChange={(e) => setNccId(e.target.value)} className="kinetic-select">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.ma_ncc} — {s.ten_ncc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Ghi chú</label>
              <input
                type="text"
                value={ghiChu}
                onChange={(e) => setGhiChu(e.target.value)}
                className="kinetic-input"
                placeholder="Nhập hàng định kỳ..."
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider">
                Chi tiết Lô hàng nhập ({rows.length} dòng)
              </span>
              <button type="button" onClick={addRow} className="kinetic-btn-secondary py-1 px-2.5 text-xs">
                <Plus className="w-3.5 h-3.5" />
                Thêm dòng lô
              </button>
            </div>

            <div className="space-y-3">
              {rows.map((row, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-[#F1F5FD] border-2 border-[#0F172A] rounded-xl grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
                >
                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-bold uppercase mb-1">Hàng hóa (SKU)</label>
                    <select
                      value={row.hang_hoa_id}
                      onChange={(e) => updateRow(idx, { hang_hoa_id: e.target.value })}
                      className="kinetic-select text-xs"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.ma_hang} — {p.ten_hang}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold uppercase mb-1">Số Lô (Bắt buộc)</label>
                    <input
                      type="text"
                      required
                      value={row.ma_lo}
                      onChange={(e) => updateRow(idx, { ma_lo: e.target.value })}
                      className="kinetic-input font-mono text-xs"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold uppercase mb-1">HSD (&gt; Hôm nay)</label>
                    <input
                      type="date"
                      required
                      min={todayISO()}
                      value={row.han_su_dung}
                      onChange={(e) => updateRow(idx, { han_su_dung: e.target.value })}
                      className="kinetic-input font-mono text-xs"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-[11px] font-bold uppercase mb-1">SL</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={row.so_luong}
                      onChange={(e) => updateRow(idx, { so_luong: Number(e.target.value) })}
                      className="kinetic-input font-mono text-xs"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold uppercase mb-1">Đơn giá nhập</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={row.don_gia_nhap}
                      onChange={(e) => updateRow(idx, { don_gia_nhap: Number(e.target.value) })}
                      className="kinetic-input font-mono text-xs"
                    />
                  </div>
                  <div className="md:col-span-1 flex justify-end">
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="kinetic-btn-danger p-2"
                        title="Xóa dòng"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#E2E8F0]">
            <div className="text-sm font-bold">
              Tổng giá trị dự kiến:{' '}
              <span className="font-mono text-[#1D4ED8]">
                {formatVND(rows.reduce((s, r) => s + r.so_luong * r.don_gia_nhap, 0))}
              </span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="kinetic-btn-secondary">
                Hủy
              </button>
              <button type="submit" disabled={submitting} className="kinetic-btn-primary">
                {submitting ? 'Đang gửi...' : 'Gửi phiếu chờ Thủ kho duyệt'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        title={`Chi tiết Phiếu nhập ${detailData?.ma_phieu || `#${detailData?.id || ''}`}`}
        maxWidth="max-w-3xl"
      >
        {detailData && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 bg-[#F1F5FD] border-2 border-[#0F172A] rounded-xl">
              <div>
                <div className="text-[#475569]">Kho nhập</div>
                <div className="font-bold">{detailData.ten_kho}</div>
              </div>
              <div>
                <div className="text-[#475569]">Nhà cung cấp</div>
                <div className="font-bold">{detailData.ten_ncc}</div>
              </div>
              <div>
                <div className="text-[#475569]">Trạng thái</div>
                <div className="mt-0.5">
                  <StatusPill status={detailData.trang_thai} />
                </div>
              </div>
              <div>
                <div className="text-[#475569]">Tổng tiền</div>
                <div className="font-mono font-bold text-[#1D4ED8]">
                  {formatVND(detailData.tong_tien || 0)}
                </div>
              </div>
            </div>

            <div className="kinetic-table-wrap">
              <table className="kinetic-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Tên hàng</th>
                    <th>Số Lô</th>
                    <th>Hạn sử dụng</th>
                    <th className="text-right">SL</th>
                    <th className="text-right">Đơn giá nhập</th>
                  </tr>
                </thead>
                <tbody>
                  {(detailData.items || detailData.chi_tiet || []).map((item: any, i: number) => (
                    <tr key={item.id || i}>
                      <td className="font-mono text-xs font-bold">{item.ma_hang}</td>
                      <td className="text-xs font-semibold">{item.ten_hang}</td>
                      <td className="font-mono text-xs font-bold text-[#1D4ED8]">{item.ma_lo}</td>
                      <td className="font-mono text-xs">{formatDate(item.han_su_dung)}</td>
                      <td className="text-right font-mono text-xs font-bold">{item.so_luong}</td>
                      <td className="text-right font-mono text-xs">
                        {formatVND(item.don_gia_nhap ?? item.don_gia)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title={`Từ chối Phiếu nhập ${rejectTarget?.ma_phieu || `#${rejectTarget?.id}`}`}
      >
        <form onSubmit={handleReject} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Lý do từ chối</label>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="kinetic-input"
              placeholder="Sai quy cách lô hàng hoặc hạn sử dụng không đạt..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectTarget(null)} className="kinetic-btn-secondary">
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
