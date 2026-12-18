import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { formatCompactVND, formatNumber, formatVND } from '../lib/format';
import { EmptyBox, KpiCard, LoadingBox, StatusPill, ToastBanner } from '../components/KineticUI';

export const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const role = user?.vai_tro;

  const [sales, setSales] = useState<any | null>(null);
  const [inventoryRep, setInventoryRep] = useState<any | null>(null);
  const [debtRep, setDebtRep] = useState<any | null>(null);
  const [exportType, setExportType] = useState<'sales' | 'inventory' | 'debt'>('sales');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const canSales = role === 'TRUONG_PHONG_KD' || role === 'KE_TOAN' || role === 'QUAN_TRI';
      const canInv = role === 'TRUONG_PHONG_KD' || role === 'THU_KHO' || role === 'QUAN_TRI';
      const canDebt = role === 'KE_TOAN' || role === 'TRUONG_PHONG_KD' || role === 'QUAN_TRI';

      const [sRes, iRes, dRes] = await Promise.allSettled([
        canSales ? api.get<any>('/api/reports/sales') : Promise.resolve(null),
        canInv ? api.get<any>('/api/reports/inventory') : Promise.resolve(null),
        canDebt ? api.get<any>('/api/reports/debt') : Promise.resolve(null),
      ]);

      if (sRes.status === 'fulfilled' && sRes.value) setSales(sRes.value.data || sRes.value);
      if (iRes.status === 'fulfilled' && iRes.value) setInventoryRep(iRes.value.data || iRes.value);
      if (dRes.status === 'fulfilled' && dRes.value) setDebtRep(dRes.value.data || dRes.value);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải báo cáo tổng hợp.' });
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExportExcel = async () => {
    setExporting(true);
    setNotice(null);
    try {
      await api.downloadBlob(
        `/api/reports/export/excel?type=${exportType}`,
        `kinetic-erp-report-${exportType}.xlsx`
      );
      setNotice({
        type: 'success',
        message: `Đã tải xuống tệp Excel (.xlsx) báo cáo ${exportType.toUpperCase()} KINETIC ERP.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể xuất file Excel.' });
    } finally {
      setExporting(false);
    }
  };

  if (loading) return <LoadingBox />;

  const salesSummary = sales?.summary || {};
  const byWarehouse: any[] = sales?.by_warehouse || [];
  const topProducts: any[] = sales?.top_products || [];

  const invSummary = inventoryRep?.summary || {};
  const stockByWarehouse: any[] = inventoryRep?.by_warehouse || [];

  const debtSummary = debtRep?.summary || {};
  const overdueDealers: any[] = debtRep?.dealers || [];

  const maxWhRev = Math.max(1, ...byWarehouse.map((w) => Number(w.doanh_thu || 0)));

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="text-xs font-semibold text-[#475569]">
          Báo cáo điều hành 3 miền (UC29 Doanh thu · UC30 Rủi ro Tồn kho · UC31 Công nợ Đại lý)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={loadReports} className="kinetic-btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="kinetic-btn-secondary py-1.5 px-3 text-xs"
          >
            <Printer className="w-3.5 h-3.5" />
            In / Xuất PDF
          </button>
          <select
            value={exportType}
            onChange={(e) => setExportType(e.target.value as 'sales' | 'inventory' | 'debt')}
            className="kinetic-select w-auto py-1.5 text-xs font-bold"
          >
            <option value="sales">Excel: Doanh thu (UC29)</option>
            <option value="inventory">Excel: Tồn kho (UC30)</option>
            <option value="debt">Excel: Công nợ (UC31)</option>
          </select>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportExcel}
            className="kinetic-btn-lime py-1.5 px-3 text-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {exporting ? 'Đang tạo Excel...' : 'Xuất Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Doanh thu (UC29)"
          value={formatCompactVND(salesSummary.tong_doanh_thu ?? 0)}
          hint={`${formatNumber(salesSummary.tong_don_da_giao ?? 0)} đơn đã giao`}
          tone="cobalt"
          icon={<BarChart3 className="w-5 h-5 text-[#BEF264]" />}
        />
        <KpiCard
          label="Tổng tồn 3 Kho (UC30)"
          value={formatNumber(invSummary.tong_ton_kha_dung ?? 0)}
          hint={`Giá trị: ${formatCompactVND(invSummary.gia_tri_ton_kho ?? 0)}`}
          tone="lime"
          icon={<Boxes className="w-5 h-5 text-[#0F172A]" />}
        />
        <KpiCard
          label="Lô rủi ro cận hạn ≤15d/30d"
          value={`${invSummary.so_lo_can_han_15d ?? 0} / ${invSummary.so_lo_can_han_30d ?? 0}`}
          hint="Cảnh báo ưu tiên xuất FEFO"
          tone="warn"
          icon={<AlertTriangle className="w-5 h-5 text-[#92400E]" />}
        />
        <KpiCard
          label="Tổng Công nợ (UC31)"
          value={formatCompactVND(debtSummary.tong_cong_no_hien_tai ?? 0)}
          hint={`${debtSummary.so_dai_ly_canh_bao_80pct ?? 0} đại lý cảnh báo ≥80%`}
          tone="error"
          icon={<Wallet className="w-5 h-5 text-[#BE123C]" />}
        />
      </div>

      {/* UC29: Sales by Warehouse + Top SKUs */}
      {sales && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 kinetic-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-extrabold text-base">
                Doanh thu theo Kho 3 Miền (UC29)
              </h2>
              <StatusPill tone="cobalt" label="UC29" />
            </div>
            {byWarehouse.length === 0 ? (
              <EmptyBox title="Chưa có dữ liệu doanh thu theo kho" />
            ) : (
              <div className="space-y-3">
                {byWarehouse.map((w, idx) => {
                  const rev = Number(w.doanh_thu || 0);
                  const pct = Math.max(4, Math.round((rev / maxWhRev) * 100));
                  return (
                    <div key={w.ma_kho || idx} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span>
                          {w.ma_kho} — {w.ten_kho} ({w.so_don || 0} đơn)
                        </span>
                        <span className="font-mono text-[#1D4ED8]">{formatVND(rev)}</span>
                      </div>
                      <div className="w-full h-4 bg-[#E8EEFC] border-2 border-[#0F172A] rounded-full overflow-hidden">
                        <div className="h-full bg-[#1D4ED8]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 kinetic-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-extrabold text-base">Top SKU Bán chạy (UC29)</h2>
              <StatusPill tone="lime" label="TOP SKU" />
            </div>
            {topProducts.length === 0 ? (
              <EmptyBox title="Chưa có dữ liệu SKU" />
            ) : (
              <div className="kinetic-table-wrap">
                <table className="kinetic-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Tên hàng</th>
                      <th className="text-right">SL bán</th>
                      <th className="text-right">Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topProducts.slice(0, 6).map((s, idx) => (
                      <tr key={s.ma_hang || idx}>
                        <td className="font-mono text-xs font-bold text-[#1D4ED8]">{s.ma_hang}</td>
                        <td className="text-xs font-semibold">{s.ten_hang}</td>
                        <td className="text-right font-mono text-xs font-bold">
                          {formatNumber(s.so_luong)}
                        </td>
                        <td className="text-right font-mono text-xs font-bold text-[#065F46]">
                          {formatVND(s.doanh_thu)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* UC30: 3-Warehouse Stock Risk & UC31: Overdue Debt */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {inventoryRep && (
          <div className="lg:col-span-5 kinetic-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-extrabold text-base">
                Phân bổ &amp; Rủi ro Tồn kho 3 Miền (UC30)
              </h2>
              <StatusPill tone="warn" label="UC30" />
            </div>
            {stockByWarehouse.length === 0 ? (
              <EmptyBox title="Chưa có dữ liệu tồn kho" />
            ) : (
              <div className="kinetic-table-wrap">
                <table className="kinetic-table">
                  <thead>
                    <tr>
                      <th>Kho</th>
                      <th className="text-right">Khả dụng</th>
                      <th className="text-right">Hàng lỗi</th>
                      <th className="text-right">Giá trị</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stockByWarehouse.map((w, idx) => (
                      <tr key={w.ma_kho || idx}>
                        <td className="text-xs font-bold">
                          {w.ma_kho} — {w.ten_kho}
                        </td>
                        <td className="text-right font-mono text-xs font-bold">
                          {formatNumber(w.ton_kha_dung ?? 0)}
                        </td>
                        <td className="text-right font-mono text-xs text-[#BE123C]">
                          {formatNumber(w.ton_loi ?? 0)}
                        </td>
                        <td className="text-right font-mono text-xs font-bold text-[#1D4ED8]">
                          {formatCompactVND(w.gia_tri ?? 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {debtRep && (
          <div className="lg:col-span-7 kinetic-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-extrabold text-base">
                Bảng Theo dõi Công nợ Đại lý &amp; Cảnh báo Trễ hạn (UC31)
              </h2>
              <StatusPill tone="error" label="UC31" />
            </div>
            {overdueDealers.length === 0 ? (
              <EmptyBox title="Không có đại lý nợ" />
            ) : (
              <div className="kinetic-table-wrap">
                <table className="kinetic-table">
                  <thead>
                    <tr>
                      <th>Đại lý</th>
                      <th className="text-right">Hạn mức</th>
                      <th className="text-right">Công nợ hiện tại</th>
                      <th className="text-right">Tỷ lệ dùng</th>
                      <th>Mức rủi ro</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdueDealers.slice(0, 8).map((d, idx) => {
                      const hm = Number(d.han_muc || 0);
                      const debt = Number(d.cong_no_hien_tai || 0);
                      const pct = Number(
                        d.ty_le_su_dung ?? (hm > 0 ? Math.round((debt / hm) * 100) : 0)
                      );
                      const high = d.risk_level === 'HIGH' || pct >= 85;
                      return (
                        <tr key={d.id || d.ma_dai_ly || idx}>
                          <td className="text-xs">
                            <span className="font-mono font-bold text-[#1D4ED8]">{d.ma_dai_ly}</span>{' '}
                            <span className="font-semibold">{d.ten_dai_ly}</span>
                          </td>
                          <td className="text-right font-mono text-xs">{formatVND(hm)}</td>
                          <td className="text-right font-mono text-xs font-bold text-[#BE123C]">
                            {formatVND(debt)}
                          </td>
                          <td className="text-right font-mono text-xs font-bold">{pct.toFixed(1)}%</td>
                          <td>
                            <StatusPill
                              tone={high ? 'error' : pct >= 60 ? 'warn' : 'safe'}
                              label={high ? 'CAO / SÁT TRẦN' : pct >= 60 ? 'THEO DÕI' : 'AN TOÀN'}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
