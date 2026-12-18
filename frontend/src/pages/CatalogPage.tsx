import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Package, Plus, RefreshCw, Search } from 'lucide-react';
import { api } from '../lib/api';
import { formatNumber, formatVND } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { EmptyBox, LoadingBox, Modal, StatusPill, ToastBanner } from '../components/KineticUI';

type CatalogTab = 'products' | 'suppliers';

export const CatalogPage: React.FC = () => {
  const { user } = useAuth();
  const canEdit = user?.vai_tro === 'QUAN_TRI' || user?.vai_tro === 'THU_KHO';

  const [tab, setTab] = useState<CatalogTab>('products');
  const [products, setProducts] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Product modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<any | null>(null);
  const [pMa, setPMa] = useState('');
  const [pTen, setPTen] = useState('');
  const [pDvt, setPDvt] = useState('Thùng');
  const [pNhom, setPNhom] = useState('Sữa & Đồ uống');
  const [pGiaNhap, setPGiaNhap] = useState('150000');
  const [pGiaBan, setPGiaBan] = useState('185000');
  const [pMinStock, setPMinStock] = useState('30');
  const [pNccId, setPNccId] = useState('');
  const [saving, setSaving] = useState(false);

  // Supplier modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<any | null>(null);
  const [sMa, setSMa] = useState('');
  const [sTen, setSTen] = useState('');
  const [sSdt, setSSdt] = useState('');
  const [sDiaChi, setSDiaChi] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sLienHe, setSLienHe] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, sRes] = await Promise.all([
        api.get<any>('/api/catalog/products'),
        api.get<any>('/api/catalog/suppliers'),
      ]);
      const pList = pRes?.data || pRes || [];
      const sList = sRes?.data || sRes || [];
      setProducts(Array.isArray(pList) ? pList : []);
      setSuppliers(Array.isArray(sList) ? sList : []);
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể tải danh mục.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openProdModal = (prod?: any) => {
    if (prod) {
      setEditingProd(prod);
      setPMa(prod.ma_hang || '');
      setPTen(prod.ten_hang || '');
      setPDvt(prod.don_vi_tinh || 'Thùng');
      setPNhom(prod.nhom_hang || 'FMCG');
      setPGiaNhap(String(prod.gia_nhap || 0));
      setPGiaBan(String(prod.don_gia_ban ?? prod.gia_ban ?? 0));
      setPMinStock(String(prod.nguong_ton_toi_thieu ?? 30));
      setPNccId(prod.nha_cung_cap_id ? String(prod.nha_cung_cap_id) : '');
    } else {
      setEditingProd(null);
      setPMa(`SKU-NEW-${Math.floor(100 + Math.random() * 899)}`);
      setPTen('');
      setPDvt('Thùng');
      setPNhom('Sữa & Đồ uống');
      setPGiaNhap('150000');
      setPGiaBan('185000');
      setPMinStock('30');
      setPNccId(suppliers[0]?.id ? String(suppliers[0].id) : '');
    }
    setProdModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        ma_hang: pMa.trim(),
        ten_hang: pTen.trim(),
        nhom_hang: pNhom.trim(),
        don_vi_tinh: pDvt.trim(),
        gia_nhap: Number(pGiaNhap),
        don_gia_ban: Number(pGiaBan),
        nha_cung_cap_id: pNccId ? Number(pNccId) : undefined,
        nguong_ton_toi_thieu: Number(pMinStock),
      };
      if (editingProd) {
        await api.put(`/api/catalog/products/${editingProd.id}`, payload);
        setNotice({ type: 'success', message: `Đã cập nhật hàng hóa ${payload.ma_hang}` });
      } else {
        await api.post('/api/catalog/products', payload);
        setNotice({ type: 'success', message: `Đã thêm hàng hóa ${payload.ma_hang}` });
      }
      setProdModalOpen(false);
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Lỗi lưu hàng hóa.' });
    } finally {
      setSaving(false);
    }
  };

  const openSupModal = (sup?: any) => {
    if (sup) {
      setEditingSup(sup);
      setSMa(sup.ma_ncc || '');
      setSTen(sup.ten_ncc || '');
      setSSdt(sup.so_dien_thoai || '');
      setSDiaChi(sup.dia_chi || '');
      setSEmail(sup.email || '');
      setSLienHe(sup.nguoi_lien_he || '');
    } else {
      setEditingSup(null);
      setSMa(`NCC-${Math.floor(10 + Math.random() * 89)}`);
      setSTen('');
      setSSdt('');
      setSDiaChi('');
      setSEmail('');
      setSLienHe('');
    }
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        ma_ncc: sMa.trim(),
        ten_ncc: sTen.trim(),
        so_dien_thoai: sSdt.trim(),
        dia_chi: sDiaChi.trim(),
        email: sEmail.trim() || undefined,
        nguoi_lien_he: sLienHe.trim() || undefined,
      };
      if (editingSup) {
        await api.put(`/api/catalog/suppliers/${editingSup.id}`, payload);
        setNotice({ type: 'success', message: `Đã cập nhật NCC ${payload.ten_ncc}` });
      } else {
        await api.post('/api/catalog/suppliers', payload);
        setNotice({ type: 'success', message: `Đã thêm NCC ${payload.ten_ncc}` });
      }
      setSupModalOpen(false);
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Lỗi lưu nhà cung cấp.' });
    } finally {
      setSaving(false);
    }
  };

  const q = query.trim().toLowerCase();
  const filteredProducts = products.filter(
    (p) =>
      !q ||
      String(p.ma_hang || '').toLowerCase().includes(q) ||
      String(p.ten_hang || '').toLowerCase().includes(q) ||
      String(p.nhom_hang || '').toLowerCase().includes(q)
  );
  const filteredSuppliers = suppliers.filter(
    (s) =>
      !q ||
      String(s.ma_ncc || '').toLowerCase().includes(q) ||
      String(s.ten_ncc || '').toLowerCase().includes(q)
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('products')}
            className={`kinetic-pill px-4 py-1.5 cursor-pointer ${
              tab === 'products' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Hàng hóa FMCG ({products.length}) · UC07
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`kinetic-pill px-4 py-1.5 cursor-pointer ${
              tab === 'suppliers' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Nhà cung cấp ({suppliers.length}) · UC08
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={loadData} className="kinetic-btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
          {canEdit && tab === 'products' && (
            <button type="button" onClick={() => openProdModal()} className="kinetic-btn-lime py-1.5 px-3 text-xs">
              <Plus className="w-3.5 h-3.5" />
              Thêm SKU
            </button>
          )}
          {canEdit && tab === 'suppliers' && (
            <button type="button" onClick={() => openSupModal()} className="kinetic-btn-lime py-1.5 px-3 text-xs">
              <Plus className="w-3.5 h-3.5" />
              Thêm NCC
            </button>
          )}
        </div>
      </div>

      <div className="kinetic-card p-3 flex items-center gap-3">
        <Search className="w-4 h-4 text-[#475569]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            tab === 'products'
              ? 'Tìm theo mã SKU, tên sản phẩm, nhóm hàng...'
              : 'Tìm theo mã NCC hoặc tên nhà cung cấp...'
          }
          className="kinetic-input max-w-md"
        />
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {loading ? (
        <LoadingBox />
      ) : tab === 'products' ? (
        filteredProducts.length === 0 ? (
          <EmptyBox title="Không tìm thấy hàng hóa" />
        ) : (
          <div className="kinetic-table-wrap">
            <table className="kinetic-table">
              <thead>
                <tr>
                  <th>Mã SKU</th>
                  <th>Tên hàng hóa</th>
                  <th>Nhóm hàng</th>
                  <th>ĐVT</th>
                  <th className="text-right">Giá nhập</th>
                  <th className="text-right">Đơn giá bán</th>
                  <th className="text-right">Tồn khả dụng</th>
                  <th>Nhà cung cấp</th>
                  {canEdit && <th className="text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-xs font-bold text-[#1D4ED8]">{p.ma_hang}</td>
                    <td className="font-bold text-xs">{p.ten_hang}</td>
                    <td>
                      <StatusPill tone="neutral" label={p.nhom_hang || 'FMCG'} />
                    </td>
                    <td className="text-xs font-semibold">{p.don_vi_tinh}</td>
                    <td className="text-right font-mono text-xs">{formatVND(p.gia_nhap)}</td>
                    <td className="text-right font-mono text-xs font-bold text-[#065F46]">
                      {formatVND(p.don_gia_ban ?? p.gia_ban)}
                    </td>
                    <td className="text-right font-mono text-xs font-bold">
                      {formatNumber(p.tong_ton_kha_dung ?? 0)}
                    </td>
                    <td className="text-xs text-[#475569]">{p.ten_ncc || '—'}</td>
                    {canEdit && (
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => openProdModal(p)}
                          className="kinetic-btn-secondary py-1 px-2.5 text-xs"
                        >
                          Sửa
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredSuppliers.length === 0 ? (
        <EmptyBox title="Không tìm thấy nhà cung cấp" />
      ) : (
        <div className="kinetic-table-wrap">
          <table className="kinetic-table">
            <thead>
              <tr>
                <th>Mã NCC</th>
                <th>Tên nhà cung cấp</th>
                <th>Người liên hệ</th>
                <th>Điện thoại</th>
                <th>Email</th>
                <th>Địa chỉ</th>
                {canEdit && <th className="text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {filteredSuppliers.map((s) => (
                <tr key={s.id}>
                  <td className="font-mono text-xs font-bold text-[#1D4ED8]">{s.ma_ncc}</td>
                  <td className="font-bold text-xs">{s.ten_ncc}</td>
                  <td className="text-xs">{s.nguoi_lien_he || '—'}</td>
                  <td className="font-mono text-xs">{s.so_dien_thoai || '—'}</td>
                  <td className="font-mono text-xs text-[#475569]">{s.email || '—'}</td>
                  <td className="text-xs text-[#475569]">{s.dia_chi || '—'}</td>
                  {canEdit && (
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => openSupModal(s)}
                        className="kinetic-btn-secondary py-1 px-2.5 text-xs"
                      >
                        Sửa
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Product Modal */}
      <Modal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title={editingProd ? `Sửa SKU ${editingProd.ma_hang}` : 'Thêm Hàng hóa mới (UC07)'}
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Mã SKU</label>
              <input
                type="text"
                required
                disabled={!!editingProd}
                value={pMa}
                onChange={(e) => setPMa(e.target.value)}
                className="kinetic-input font-mono disabled:bg-[#F1F5FD]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Đơn vị tính</label>
              <input
                type="text"
                required
                value={pDvt}
                onChange={(e) => setPDvt(e.target.value)}
                className="kinetic-input"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Tên hàng hóa</label>
            <input
              type="text"
              required
              value={pTen}
              onChange={(e) => setPTen(e.target.value)}
              className="kinetic-input"
              placeholder="Sữa tươi tiệt trùng Vinamilk 100% Có đường"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold uppercase mb-1">Nhóm hàng</label>
              <input
                type="text"
                required
                value={pNhom}
                onChange={(e) => setPNhom(e.target.value)}
                className="kinetic-input"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Giá nhập</label>
              <input
                type="number"
                min={0}
                required
                value={pGiaNhap}
                onChange={(e) => setPGiaNhap(e.target.value)}
                className="kinetic-input font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Đơn giá bán</label>
              <input
                type="number"
                min={0}
                required
                value={pGiaBan}
                onChange={(e) => setPGiaBan(e.target.value)}
                className="kinetic-input font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Nhà cung cấp</label>
              <select value={pNccId} onChange={(e) => setPNccId(e.target.value)} className="kinetic-select">
                <option value="">-- Không chọn --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.ma_ncc} — {s.ten_ncc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Ngưỡng tồn tối thiểu</label>
              <input
                type="number"
                min={0}
                value={pMinStock}
                onChange={(e) => setPMinStock(e.target.value)}
                className="kinetic-input font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setProdModalOpen(false)} className="kinetic-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="kinetic-btn-primary">
              {saving ? 'Đang lưu...' : 'Lưu hàng hóa'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Modal */}
      <Modal
        open={supModalOpen}
        onClose={() => setSupModalOpen(false)}
        title={editingSup ? `Sửa NCC ${editingSup.ma_ncc}` : 'Thêm Nhà cung cấp mới (UC08)'}
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Mã NCC</label>
              <input
                type="text"
                required
                disabled={!!editingSup}
                value={sMa}
                onChange={(e) => setSMa(e.target.value)}
                className="kinetic-input font-mono disabled:bg-[#F1F5FD]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Số điện thoại</label>
              <input
                type="text"
                required
                value={sSdt}
                onChange={(e) => setSSdt(e.target.value)}
                className="kinetic-input font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Tên nhà cung cấp</label>
            <input
              type="text"
              required
              value={sTen}
              onChange={(e) => setSTen(e.target.value)}
              className="kinetic-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Người liên hệ</label>
              <input
                type="text"
                value={sLienHe}
                onChange={(e) => setSLienHe(e.target.value)}
                className="kinetic-input"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Email</label>
              <input
                type="email"
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                className="kinetic-input"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Địa chỉ</label>
            <input
              type="text"
              value={sDiaChi}
              onChange={(e) => setSDiaChi(e.target.value)}
              className="kinetic-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSupModalOpen(false)} className="kinetic-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="kinetic-btn-primary">
              {saving ? 'Đang lưu...' : 'Lưu NCC'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
