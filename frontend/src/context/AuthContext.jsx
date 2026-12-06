import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiClient, getAccessToken, setAccessToken } from '../api/client';
import { ROLES } from '../constants/permissions';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiClient.get('/auth/me');
      setUser(res.data.data);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        setAccessToken('');
        localStorage.removeItem('pharmacy_refresh_token');
      }
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
    const onUnauth = () => {
      setUser(null);
    };
    window.addEventListener('pharmacy:unauthorized', onUnauth);
    return () => window.removeEventListener('pharmacy:unauthorized', onUnauth);
  }, [loadMe]);

  const login = async (credentials) => {
    const res = await apiClient.post('/auth/login', credentials);
    const { accessToken, refreshToken, user: loggedUser } = res.data.data;
    setAccessToken(accessToken);
    if (refreshToken) {
      localStorage.setItem('pharmacy_refresh_token', refreshToken);
    }
    setUser(loggedUser);
    return loggedUser;
  };

  const logout = async () => {
    try {
      const refreshToken = localStorage.getItem('pharmacy_refresh_token');
      await apiClient.post('/auth/logout', { refreshToken });
    } catch {
      // Ignore logout network failure
    } finally {
      setAccessToken('');
      localStorage.removeItem('pharmacy_refresh_token');
      setUser(null);
    }
  };

  const hasPermission = useCallback(
    (perm) => {
      if (!user) return false;
      if (user.role === ROLES.SUPER_ADMIN) return true;
      return Array.isArray(user.permissions) && user.permissions.includes(perm);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        logout,
        hasPermission,
        refreshUser: loadMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
