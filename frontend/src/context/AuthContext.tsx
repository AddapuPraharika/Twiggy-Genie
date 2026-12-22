import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, tokenStore } from "../services/api";
import type { Profile, User } from "../types";

interface AuthCtx {
  user: User | null; loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (b: { email: string; password: string; name: string; profile: Partial<Profile> }) => Promise<void>;
  logout: () => void; refresh: () => Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!tokenStore.get());
  const refresh = useCallback(async () => { try { setUser(await api.me()); } catch { tokenStore.clear(); setUser(null); } finally { setLoading(false); } }, []);
  useEffect(() => { if (tokenStore.get()) void refresh(); }, [refresh]);
  const value = useMemo<AuthCtx>(() => ({
    user, loading, refresh,
    login: async (email, password) => { const r = await api.login({ email, password }); tokenStore.set(r.token); setUser(r.user); },
    signup: async (b) => { const r = await api.signup(b); tokenStore.set(r.token); setUser(r.user); },
    logout: () => { tokenStore.clear(); setUser(null); },
  }), [user, loading, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAuth = () => { const c = useContext(Ctx); if (!c) throw new Error("AuthProvider missing"); return c; };
