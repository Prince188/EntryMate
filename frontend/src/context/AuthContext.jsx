import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import client, { setToken, getToken } from '../api/client';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);

  const applySession = useCallback((data) => {
    if (data?.accessToken) setToken(data.accessToken);
    setUser(data?.user || null);
    if (data?.company) setCompany(data.company);
  }, []);

  const bootstrap = useCallback(async () => {
    if (!getToken()) { setLoading(false); return; }
    try {
      const { data } = await client.get('/auth/me');
      setUser(data.data.user);
      if (data.data.user?.companyId && data.data.user.role !== 'super_admin') {
        const c = await client.get('/companies/me').catch(() => null);
        if (c) setCompany(c.data.data.company);
      }
    } catch {
      setToken(null); setUser(null);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { bootstrap(); }, [bootstrap]);

  const login = useCallback(async (email, password) => {
    const { data } = await client.post('/auth/login', { email, password });
    applySession(data.data);
    return data.data;
  }, [applySession]);

  const logout = useCallback(async () => {
    try { await client.post('/auth/logout'); } catch {}
    setToken(null); setUser(null); setCompany(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, company, setCompany, loading, login, logout, applySession, isSuperAdmin: user?.role === 'super_admin' }}>
      {children}
    </AuthContext.Provider>
  );
}
