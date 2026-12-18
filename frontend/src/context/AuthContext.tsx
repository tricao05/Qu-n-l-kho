import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  api,
  getStoredToken,
  getStoredUser,
  registerUnauthorizedHandler,
  setStoredToken,
  setStoredUser,
} from '../lib/api';
import { AuthUser, DEMO_ACCOUNTS, RoleCode } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (email: string, mat_khau: string) => Promise<AuthUser>;
  switchDemoAccount: (email: string) => Promise<AuthUser>;
  switchRole: (roleCode: RoleCode) => Promise<AuthUser>;
  updateToken: (newToken: string) => void;
  refreshMe: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeUser(raw: any): AuthUser {
  return {
    id: raw.id,
    ho_ten: raw.ho_ten,
    email: raw.email,
    vai_tro_id: raw.vai_tro_id,
    vai_tro: (raw.vai_tro || raw.ma_vai_tro || raw.vai_tro_ma) as RoleCode,
    ten_vai_tro: raw.ten_vai_tro || raw.vai_tro_ten || '',
    dai_ly_id: raw.dai_ly_id ?? null,
    ma_dai_ly: raw.ma_dai_ly ?? raw.dai_ly_ma ?? null,
    ten_dai_ly: raw.ten_dai_ly ?? raw.dai_ly_ten ?? null,
    token_version: raw.token_version,
    trang_thai: raw.trang_thai,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser<AuthUser>());
  const [loading, setLoading] = useState<boolean>(!!getStoredToken());

  const logout = useCallback(() => {
    setStoredToken(null);
    setStoredUser(null);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(logout);
  }, [logout]);

  const updateToken = useCallback((newToken: string) => {
    setStoredToken(newToken);
    setToken(newToken);
  }, []);

  const refreshMe = useCallback(async () => {
    const t = getStoredToken();
    if (!t) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<any>('/api/auth/me');
      const me = normalizeUser(res.data || res.user || res);
      setUser(me);
      setStoredUser(me);
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    if (token) {
      refreshMe();
    } else {
      setLoading(false);
    }
  }, [token, refreshMe]);

  const login = useCallback(async (email: string, mat_khau: string) => {
    const res = await api.post<any>('/api/auth/login', { email, mat_khau });
    const data = res.data || res;
    const jwt = data.token || res.token;
    const rawUser = data.user || res.user;
    if (!jwt || !rawUser) {
      throw new Error('Phản hồi đăng nhập không hợp lệ');
    }
    const loggedUser = normalizeUser(rawUser);
    setStoredToken(jwt);
    setStoredUser(loggedUser);
    setToken(jwt);
    setUser(loggedUser);
    return loggedUser;
  }, []);

  const switchDemoAccount = useCallback(
    async (email: string) => {
      return login(email, 'Kinetic@2026');
    },
    [login]
  );

  const switchRole = useCallback(
    async (roleCode: RoleCode) => {
      const demo = DEMO_ACCOUNTS.find((a) => a.roleCode === roleCode);
      if (!demo) {
        throw new Error(`Không tìm thấy tài khoản demo cho vai trò ${roleCode}`);
      }
      return login(demo.email, 'Kinetic@2026');
    },
    [login]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        switchDemoAccount,
        switchRole,
        updateToken,
        refreshMe,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
