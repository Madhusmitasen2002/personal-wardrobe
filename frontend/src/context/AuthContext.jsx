import { createContext, useContext, useState, useCallback } from 'react';
import api from '../api/axios';

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem('user');
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readStoredUser());
  const [accessToken, setAccessToken] = useState(() => localStorage.getItem('accessToken'));
  const loading = false;

  const persistAuth = useCallback((userData, token, refreshToken) => {
    localStorage.setItem('accessToken', token);
    if (refreshToken) {
      localStorage.setItem('refreshToken', refreshToken);
    }
    localStorage.setItem('user', JSON.stringify(userData));
    setAccessToken(token);
    setUser(userData);
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    const data = res.data.data;
    if (data?.mfaRequired) {
      return { mfaRequired: true, mfaToken: data.mfaToken };
    }
    persistAuth(data.user, data.accessToken, data.refreshToken);
    return res.data;
  }, [persistAuth]);

  const loginWithGoogle = useCallback(async (credential) => {
    const res = await api.post('/auth/google', { credential });
    const data = res.data.data;
    if (data?.mfaRequired) {
      return { mfaRequired: true, mfaToken: data.mfaToken };
    }
    persistAuth(data.user, data.accessToken, data.refreshToken);
    return res.data;
  }, [persistAuth]);

  const verifyMfaLogin = useCallback(async (mfaToken, { code, backupCode }) => {
    const res = await api.post('/auth/mfa/verify-login', { mfaToken, code, backupCode });
    const { user: userData, accessToken: token, refreshToken } = res.data.data;
    persistAuth(userData, token, refreshToken);
    return res.data;
  }, [persistAuth]);

  const register = useCallback(async (displayName, email, password) => {
    const res = await api.post('/auth/register', { displayName, email, password });
    const { user: userData, accessToken: token, refreshToken } = res.data.data;
    persistAuth(userData, token, refreshToken);
    return res.data;
  }, [persistAuth]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Clear local auth even if server session already expired
    } finally {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const isAuthenticated = !!accessToken;

  return (
    <AuthContext.Provider
      value={{ user, accessToken, isAuthenticated, loading, login, loginWithGoogle, verifyMfaLogin, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
