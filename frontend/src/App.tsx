import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { KineticShell } from './components/KineticShell';
import { ROLE_META, RoleCode } from './types';
import { LoginPage } from './pages/LoginPage';
import { PasswordPage } from './pages/PasswordPage';
import { AdminPage } from './pages/AdminPage';
import { CatalogPage } from './pages/CatalogPage';
import { DealersPage } from './pages/DealersPage';
import { InboundPage } from './pages/InboundPage';
import { InventoryPage } from './pages/InventoryPage';
import { CreateOrderPage } from './pages/CreateOrderPage';
import { OrdersPage } from './pages/OrdersPage';
import { FefoDeliveryPage } from './pages/FefoDeliveryPage';
import { ReturnsPage } from './pages/ReturnsPage';
import { DebtPage } from './pages/DebtPage';
import { ReportsPage } from './pages/ReportsPage';
import { LoadingBox } from './components/KineticUI';

const ProtectedRoute: React.FC<{
  allowedRoles?: RoleCode[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F1F5FD] p-6">
        <LoadingBox label="Đang khôi phục phiên làm việc..." />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (allowedRoles && !allowedRoles.includes(user.vai_tro)) {
    const fallback = ROLE_META[user.vai_tro]?.defaultPath || '/orders';
    return <Navigate to={fallback} replace />;
  }
  return <KineticShell>{children}</KineticShell>;
};

const RootRedirect: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F1F5FD] p-6">
        <LoadingBox />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_META[user.vai_tro]?.defaultPath || '/orders'} replace />;
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<PasswordPage initialTab="forgot" />} />
          <Route
            path="/password"
            element={
              <ProtectedRoute>
                <PasswordPage initialTab="change" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['QUAN_TRI']}>
                <AdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/catalog"
            element={
              <ProtectedRoute
                allowedRoles={['QUAN_TRI', 'THU_KHO', 'TRUONG_PHONG_KD', 'KE_TOAN', 'NHAN_VIEN_KHO']}
              >
                <CatalogPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dealers"
            element={
              <ProtectedRoute
                allowedRoles={['QUAN_TRI', 'TRUONG_PHONG_KD', 'KE_TOAN', 'THU_KHO', 'NHAN_VIEN_KHO']}
              >
                <DealersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inbound"
            element={
              <ProtectedRoute allowedRoles={['QUAN_TRI', 'THU_KHO', 'NHAN_VIEN_KHO']}>
                <InboundPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory"
            element={
              <ProtectedRoute>
                <InventoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/orders/new"
            element={
              <ProtectedRoute allowedRoles={['QUAN_TRI', 'DAI_LY', 'TRUONG_PHONG_KD']}>
                <CreateOrderPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/orders"
            element={
              <ProtectedRoute>
                <OrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/delivery"
            element={
              <ProtectedRoute allowedRoles={['QUAN_TRI', 'NHAN_VIEN_KHO', 'THU_KHO']}>
                <FefoDeliveryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/returns"
            element={
              <ProtectedRoute allowedRoles={['QUAN_TRI', 'NHAN_VIEN_KHO', 'KE_TOAN', 'THU_KHO', 'DAI_LY']}>
                <ReturnsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/debt"
            element={
              <ProtectedRoute allowedRoles={['QUAN_TRI', 'KE_TOAN', 'TRUONG_PHONG_KD', 'DAI_LY']}>
                <DebtPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute allowedRoles={['QUAN_TRI', 'TRUONG_PHONG_KD', 'KE_TOAN', 'THU_KHO']}>
                <ReportsPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<RootRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
