import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  DatabaseBackup,
  HardDriveDownload,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  UserCog,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import {
  EmptyBox,
  KpiCard,
  LoadingBox,
  Modal,
  StatusPill,
  ToastBanner,
} from '../components/KineticUI';

type AdminTab = 'users' | 'logs' | 'backups';

export const AdminPage: React.FC = () => {
  const [tab, setTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [dealers, setDealers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [backups, setBackups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(
    null
  );

  // User modal state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [formHoTen, setFormHoTen] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formPassword, setFormPassword] = useState('Kinetic@2026');
  const [formRoleId, setFormRoleId] = useState<string>('');
  const [formDealerId, setFormDealerId] = useState<string>('');
  const [formTrangThai, setFormTrangThai] = useState<'HOAT_DONG' | 'KHOA'>('HOAT_DONG');
  const [savingUser, setSavingUser] = useState(false);

  const [logQuery, setLogQuery] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, rRes, dRes, lRes, bRes] = await Promise.allSettled([
        api.get<any>('/api/admin/users'),
        api.get<any>('/api/admin/roles'),
        api.get<any>('/api/catalog/dealers'),
        api.get<any>('/api/admin/audit-logs?limit=100'),
        api.get<any>('/api/admin/backups'),
      ]);

      if (uRes.status === 'fulfilled') {
        const list = uRes.value?.data || uRes.value || [];
        setUsers(Array.isArray(list) ? list : []);
      }
      if (rRes.status === 'fulfilled') {
        const list = rRes.value?.data || rRes.value || [];
        setRoles(Array.isArray(list) ? list : []);
      }
      if (dRes.status === 'fulfilled') {
        const list = dRes.value?.data || dRes.value || [];
        setDealers(Array.isArray(list) ? list : []);
      }
      if (lRes.status === 'fulfilled') {
        const list = lRes.value?.data || lRes.value || [];
        setLogs(Array.isArray(list) ? list : []);
      }
      if (bRes.status === 'fulfilled') {
        const list = bRes.value?.data || bRes.value || [];
        setBackups(Array.isArray(list) ? list : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openCreateUser = () => {
    setEditingUser(null);
    setFormHoTen('');
    setFormEmail('');
    setFormPhone('');
    setFormPassword('Kinetic@2026');
    setFormRoleId(roles[0]?.id ? String(roles[0].id) : '');
    setFormDealerId('');
    setFormTrangThai('HOAT_DONG');
    setUserModalOpen(true);
  };

  const openEditUser = (u: any) => {
    setEditingUser(u);
    setFormHoTen(u.ho_ten || '');
    setFormEmail(u.email || '');
    setFormPhone(u.so_dien_thoai || '');
    setFormPassword('');
    setFormRoleId(String(u.vai_tro_id || ''));
    setFormDealerId(u.dai_ly_id ? String(u.dai_ly_id) : '');
    setFormTrangThai(u.trang_thai === 'KHOA' ? 'KHOA' : 'HOAT_DONG');
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setNotice(null);
    try {
      const selectedRole = roles.find((r) => String(r.id) === formRoleId);
      const isDealer = selectedRole?.ma_vai_tro === 'DAI_LY';
      const payload: any = {
        ho_ten: formHoTen.trim(),
        email: formEmail.trim(),
        so_dien_thoai: formPhone.trim() || undefined,
        vai_tro_id: Number(formRoleId),
        dai_ly_id: isDealer && formDealerId ? Number(formDealerId) : null,
        trang_thai: formTrangThai,
      };
      if (formPassword.trim()) {
        payload.mat_khau = formPassword.trim();
      }
      if (editingUser) {
        await api.patch(`/api/admin/users/${editingUser.id}`, payload);
        setNotice({ type: 'success', message: `Đã cập nhật người dùng ${payload.ho_ten}` });
      } else {
        await api.post('/api/admin/users', payload);
        setNotice({ type: 'success', message: `Đã tạo người dùng ${payload.ho_ten}` });
      }
      setUserModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể lưu người dùng.' });
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserStatus = async (u: any) => {
    const nextStatus = u.trang_thai === 'KHOA' ? 'HOAT_DONG' : 'KHOA';
    try {
      await api.patch(`/api/admin/users/${u.id}`, { trang_thai: nextStatus });
      setNotice({
        type: 'success',
        message: `Đã ${nextStatus === 'HOAT_DONG' ? 'mở khóa' : 'khóa'} tài khoản ${u.email}`,
      });
      await loadAll();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Không thể đổi trạng thái tài khoản.' });
    }
  };

  const handleCreateBackup = async () => {
    setBackupBusy(true);
    setNotice(null);
    try {
      const res = await api.post<any>('/api/admin/backups', {});
      const data = res?.data || res;
      setNotice({
        type: 'success',
        message: `Đã tạo bản sao lưu SQL thành công (${data?.filename || 'backup.sql'}).`,
      });
      await loadAll();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Lỗi tạo bản sao lưu SQL.' });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async (filename: string) => {
    if (!window.confirm(`Xác nhận phục hồi cơ sở dữ liệu từ bản sao lưu ${filename}?`)) return;
    setBackupBusy(true);
    setNotice(null);
    try {
      const res = await api.post<any>(`/api/admin/backups/${encodeURIComponent(filename)}/restore`, {});
      const data = res?.data || res;
      setNotice({
        type: 'success',
        message: data?.message || `Đã phục hồi dữ liệu từ ${filename}.`,
      });
      await loadAll();
    } catch (err: any) {
      setNotice({ type: 'error', message: err?.message || 'Phục hồi sao lưu thất bại.' });
    } finally {
      setBackupBusy(false);
    }
  };

  const filteredLogs = logs.filter((l) => {
    if (!logQuery.trim()) return true;
    const q = logQuery.toLowerCase();
    return (
      String(l.hanh_dong || '').toLowerCase().includes(q) ||
      String(l.doi_tuong || '').toLowerCase().includes(q) ||
      String(l.ma_chung_tu || '').toLowerCase().includes(q) ||
      String(l.ho_ten || '').toLowerCase().includes(q) ||
      JSON.stringify(l.chi_tiet || '').toLowerCase().includes(q)
    );
  });

  const activeUsersCount = users.filter((u) => u.trang_thai === 'HOAT_DONG').length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Người dùng hệ thống"
          value={users.length}
          hint={`${activeUsersCount} đang hoạt động`}
          tone="cobalt"
          icon={<Users className="w-5 h-5 text-[#BEF264]" />}
        />
        <KpiCard
          label="Vai trò RBAC"
          value={roles.length || 6}
          hint="6 vai trò chuẩn KINETIC"
          tone="lime"
          icon={<Shield className="w-5 h-5 text-[#0F172A]" />}
        />
        <KpiCard
          label="Nhật ký ghi nhận"
          value={logs.length}
          hint="Theo dõi thao tác thời gian thực"
          icon={<Activity className="w-5 h-5 text-[#1D4ED8]" />}
        />
        <KpiCard
          label="Bản sao lưu SQL"
          value={backups.length}
          hint="Lưu trữ mysqldump cục bộ"
          icon={<DatabaseBackup className="w-5 h-5 text-[#065F46]" />}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`kinetic-pill px-4 py-1.5 cursor-pointer ${
              tab === 'users' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
            }`}
          >
            <UserCog className="w-3.5 h-3.5" />
            Người dùng &amp; Vai trò (UC04)
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`kinetic-pill px-4 py-1.5 cursor-pointer ${
              tab === 'logs' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Nhật ký hệ thống (UC05)
          </button>
          <button
            type="button"
            onClick={() => setTab('backups')}
            className={`kinetic-pill px-4 py-1.5 cursor-pointer ${
              tab === 'backups' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0F172A]'
            }`}
          >
            <DatabaseBackup className="w-3.5 h-3.5" />
            Sao lưu &amp; Phục hồi SQL (UC06)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={loadAll} className="kinetic-btn-secondary py-1.5 px-3 text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
          {tab === 'users' && (
            <button type="button" onClick={openCreateUser} className="kinetic-btn-lime py-1.5 px-3 text-xs">
              <Plus className="w-3.5 h-3.5" />
              Thêm tài khoản
            </button>
          )}
          {tab === 'backups' && (
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleCreateBackup}
              className="kinetic-btn-primary py-1.5 px-3 text-xs"
            >
              <HardDriveDownload className="w-3.5 h-3.5" />
              {backupBusy ? 'Đang sao lưu...' : 'Tạo Backup SQL ngay'}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <ToastBanner type={notice.type} message={notice.message} onClose={() => setNotice(null)} />
      )}

      {loading ? (
        <LoadingBox />
      ) : tab === 'users' ? (
        users.length === 0 ? (
          <EmptyBox title="Chưa có người dùng nào" />
        ) : (
          <div className="kinetic-table-wrap">
            <table className="kinetic-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Họ tên</th>
                  <th>Email</th>
                  <th>Vai trò</th>
                  <th>Đại lý gắn kết</th>
                  <th>Trạng thái</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const active = u.trang_thai === 'HOAT_DONG';
                  return (
                    <tr key={u.id}>
                      <td className="font-mono text-xs font-bold">#{u.id}</td>
                      <td>
                        <div className="font-bold text-[#0F172A]">{u.ho_ten}</div>
                        {u.so_dien_thoai && (
                          <div className="font-mono text-[11px] text-[#475569]">{u.so_dien_thoai}</div>
                        )}
                      </td>
                      <td className="font-mono text-xs text-[#1D4ED8]">{u.email}</td>
                      <td>
                        <StatusPill tone="cobalt" label={u.ten_vai_tro || u.ma_vai_tro} />
                      </td>
                      <td className="text-xs text-[#475569]">
                        {u.ten_dai_ly ? `${u.ma_dai_ly || ''} · ${u.ten_dai_ly}` : 'Nội bộ công ty'}
                      </td>
                      <td>
                        <StatusPill status={u.trang_thai} />
                      </td>
                      <td className="text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="kinetic-btn-secondary py-1 px-2.5 text-xs"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleUserStatus(u)}
                          className={`${active ? 'kinetic-btn-danger' : 'kinetic-btn-lime'} py-1 px-2.5 text-xs`}
                        >
                          {active ? 'Khóa' : 'Mở khóa'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : tab === 'logs' ? (
        <div className="space-y-3">
          <div className="kinetic-card p-3 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
              placeholder="Lọc theo hành động, đối tượng, chứng từ, người thao tác..."
              className="kinetic-input max-w-md"
            />
            <span className="font-mono text-xs text-[#475569]">
              Hiển thị {filteredLogs.length}/{logs.length} dòng nhật ký
            </span>
          </div>
          {filteredLogs.length === 0 ? (
            <EmptyBox title="Không có nhật ký phù hợp" />
          ) : (
            <div className="kinetic-table-wrap">
              <table className="kinetic-table">
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Người thực hiện</th>
                    <th>Hành động</th>
                    <th>Đối tượng / Chứng từ</th>
                    <th>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((l, idx) => (
                    <tr key={l.id || idx}>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {formatDateTime(l.thoi_gian)}
                      </td>
                      <td className="font-semibold text-xs">
                        {l.ho_ten || `UID #${l.nguoi_dung_id || '—'}`}
                      </td>
                      <td>
                        <StatusPill tone="cobalt" label={l.hanh_dong || 'ACTION'} />
                      </td>
                      <td className="font-mono text-xs">
                        {l.doi_tuong || '—'}
                        {l.ma_chung_tu ? ` · ${l.ma_chung_tu}` : l.doi_tuong_id ? ` #${l.doi_tuong_id}` : ''}
                      </td>
                      <td
                        className="text-xs text-[#475569] max-w-md truncate"
                        title={typeof l.chi_tiet === 'object' ? JSON.stringify(l.chi_tiet) : String(l.chi_tiet || '')}
                      >
                        {typeof l.chi_tiet === 'object' ? JSON.stringify(l.chi_tiet) : l.chi_tiet || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {backups.length === 0 ? (
            <EmptyBox
              title="Chưa có bản sao lưu SQL nào"
              subtitle="Nhấn 'Tạo Backup SQL ngay' để chạy mysqldump và lưu tệp .sql."
              action={
                <button type="button" onClick={handleCreateBackup} className="kinetic-btn-primary">
                  Tạo Backup SQL đầu tiên
                </button>
              }
            />
          ) : (
            <div className="kinetic-table-wrap">
              <table className="kinetic-table">
                <thead>
                  <tr>
                    <th>Tên tệp sao lưu</th>
                    <th>Kích thước</th>
                    <th>Thời gian tạo</th>
                    <th className="text-right">Phục hồi (UC06)</th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((b: any) => {
                    const filename = b.filename || String(b);
                    const bytes = b.size_bytes ?? b.sizeBytes ?? 0;
                    const sizeKb = bytes ? `${(bytes / 1024).toFixed(1)} KB` : '—';
                    return (
                      <tr key={filename}>
                        <td className="font-mono text-xs font-bold text-[#1D4ED8]">{filename}</td>
                        <td className="font-mono text-xs">{sizeKb}</td>
                        <td className="font-mono text-xs">{formatDateTime(b.created_at)}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            disabled={backupBusy}
                            onClick={() => handleRestoreBackup(filename)}
                            className="kinetic-btn-danger py-1 px-3 text-xs"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Phục hồi bản này
                          </button>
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

      {/* Create/Edit User Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUser ? `Chỉnh sửa tài khoản #${editingUser.id}` : 'Tạo tài khoản mới (UC04)'}
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Họ và tên</label>
              <input
                type="text"
                required
                value={formHoTen}
                onChange={(e) => setFormHoTen(e.target.value)}
                className="kinetic-input"
                placeholder="Nguyễn Văn A"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Số điện thoại</label>
              <input
                type="text"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                className="kinetic-input font-mono"
                placeholder="0909123456"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase mb-1">Email</label>
            <input
              type="email"
              required
              disabled={!!editingUser}
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              className="kinetic-input disabled:bg-[#F1F5FD]"
              placeholder="nhanvien@kinetic-erp.vn"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase mb-1">
              Mật khẩu {editingUser ? '(để trống nếu không đổi)' : ''}
            </label>
            <input
              type="password"
              required={!editingUser}
              value={formPassword}
              onChange={(e) => setFormPassword(e.target.value)}
              className="kinetic-input"
              placeholder="Kinetic@2026"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Vai trò RBAC</label>
              <select
                required
                value={formRoleId}
                onChange={(e) => setFormRoleId(e.target.value)}
                className="kinetic-select"
              >
                <option value="">-- Chọn vai trò --</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.ten_vai_tro} ({r.ma_vai_tro})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase mb-1">Trạng thái</label>
              <select
                value={formTrangThai}
                onChange={(e) => setFormTrangThai(e.target.value as 'HOAT_DONG' | 'KHOA')}
                className="kinetic-select"
              >
                <option value="HOAT_DONG">Hoạt động</option>
                <option value="KHOA">Khóa tài khoản</option>
              </select>
            </div>
          </div>
          {roles.find((r) => String(r.id) === formRoleId)?.ma_vai_tro === 'DAI_LY' && (
            <div>
              <label className="block text-xs font-bold uppercase mb-1">
                Gắn Đại lý (bắt buộc với DAI_LY)
              </label>
              <select
                required
                value={formDealerId}
                onChange={(e) => setFormDealerId(e.target.value)}
                className="kinetic-select"
              >
                <option value="">-- Chọn đại lý --</option>
                {dealers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.ma_dai_ly} — {d.ten_dai_ly}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="kinetic-btn-secondary"
            >
              Hủy
            </button>
            <button type="submit" disabled={savingUser} className="kinetic-btn-primary">
              {savingUser ? 'Đang lưu...' : editingUser ? 'Lưu thay đổi' : 'Tạo tài khoản'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
