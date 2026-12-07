import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getToken, setToken, setUnauthorizedHandler } from "./api.js";
import { closeSocket } from "./socket.js";

const Ctx = createContext(null);

export const ROLE_LABEL = { admin: "Quản trị", manager: "Quản lý", kitchen: "Bếp", staff: "Phục vụ", customer: "Khách" };
export const isManager = (u) => u && ["admin", "manager"].includes(u.role);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => { setToken(null); closeSocket(); setUser(null); }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    // Hỗ trợ ?token=... (mở từ app hoặc kiểm thử tự động) rồi xoá khỏi URL
    const url = new URL(window.location.href);
    const t = url.searchParams.get("token");
    if (t) {
      setToken(t);
      url.searchParams.delete("token");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    if (!getToken()) { setReady(true); return; }
    api("/auth/me").then(setUser).catch(() => setToken(null)).finally(() => setReady(true));
  }, [logout]);

  const login = async (email, password) => {
    const r = await api("/auth/login", { method: "POST", body: { email, password } });
    if (r.user.role === "customer") throw new Error("Tài khoản khách dùng app Android, không vào trang quản lý");
    setToken(r.token);
    closeSocket();
    setUser(r.user);
  };

  return <Ctx.Provider value={{ user, ready, login, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
