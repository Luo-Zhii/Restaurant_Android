import { lazy, Suspense, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth, ROLE_LABEL } from "./auth.jsx";
import { getSocket } from "./socket.js";
import { api } from "./api.js";
import Login from "./pages/Login.jsx";
import Kitchen from "./pages/Kitchen.jsx";
import Floor from "./pages/Floor.jsx";
import Pos from "./pages/Pos.jsx";
import Reservations from "./pages/Reservations.jsx";
import ServiceRequests from "./pages/ServiceRequests.jsx";
import Menu from "./pages/Menu.jsx";
import Materials from "./pages/Materials.jsx";
import Receipts from "./pages/Receipts.jsx";
import Stocktakes from "./pages/Stocktakes.jsx";
import Reorder from "./pages/Reorder.jsx";
import Suppliers from "./pages/Suppliers.jsx";
import Moves from "./pages/Moves.jsx";
import Customers from "./pages/Customers.jsx";
import Staff from "./pages/Staff.jsx";
import Attendance from "./pages/Attendance.jsx";
import Promotions from "./pages/Promotions.jsx";
import Feedback from "./pages/Feedback.jsx";
import Settings from "./pages/Settings.jsx";
import Assistant from "./pages/Assistant.jsx";
import AiChat from "./components/AiChat.jsx";
import { Modal } from "./ui.jsx";
const Stats = lazy(() => import("./pages/Stats.jsx"));
const PublicBooking = lazy(() => import("./pages/PublicBooking.jsx"));
const Kiosk = lazy(() => import("./pages/Kiosk.jsx"));

const MGR = ["admin", "manager"];
const FOH = ["admin", "manager", "staff"]; // phục vụ / tiền sảnh
const BOH = ["admin", "manager", "kitchen"]; // bếp / kho

// [path, label, icon, roles, group, element]
export const PAGES = [
  ["/so-do", "Sơ đồ bàn", "🪑", FOH, "Phục vụ", <Floor />],
  ["/goi-mon", "Gọi món", "🧾", FOH, "Phục vụ", <Pos />],
  ["/so-dat-ban", "Đặt bàn", "📅", FOH, "Phục vụ", <Reservations />],
  ["/yeu-cau", "Yêu cầu phục vụ", "🔔", FOH, "Phục vụ", <ServiceRequests />],
  ["/bep", "Màn bếp", "🔥", ["admin", "manager", "kitchen", "staff"], "Bếp", <Kitchen />],
  ["/thuc-don", "Thực đơn", "📋", MGR, "Bếp", <Menu />],
  ["/kho", "Tồn kho NVL", "📦", BOH, "Kho", <Materials />],
  ["/phieu-nhap", "Phiếu nhập", "📥", MGR, "Kho", <Receipts />],
  ["/kiem-ke", "Kiểm kê", "🧮", BOH, "Kho", <Stocktakes />],
  ["/dat-hang", "Gợi ý đặt hàng", "💡", MGR, "Kho", <Reorder />],
  ["/ncc", "Nhà cung cấp", "🚚", MGR, "Kho", <Suppliers />],
  ["/bien-dong", "Biến động kho", "📒", MGR, "Kho", <Moves />],
  ["/thong-ke", "Thống kê", "📊", MGR, "Quản lý", <Stats />],
  ["/tro-ly", "Trợ lý AI", "✨", MGR, "Quản lý", <Assistant />],
  ["/danh-gia", "Đánh giá", "⭐", MGR, "Quản lý", <Feedback />],
  ["/khach", "Khách hàng", "🙋", MGR, "Quản lý", <Customers />],
  ["/nhan-vien", "Nhân viên", "🪪", MGR, "Quản lý", <Staff />],
  ["/cham-cong", "Chấm công", "⏱️", MGR, "Quản lý", <Attendance />],
  ["/khuyen-mai", "Khuyến mãi", "🏷️", MGR, "Quản lý", <Promotions />],
  ["/cai-dat", "Cài đặt", "⚙️", ["admin"], "Quản lý", <Settings />],
];
const HOME = { admin: "/thong-ke", manager: "/so-do", staff: "/so-do", kitchen: "/bep" };

function RequestBadge() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => api("/service-requests?status=open").then((r) => alive && setN(r.length)).catch(() => {});
    load();
    const s = getSocket();
    s.on("service:request", load); s.on("service:done", load); s.on("order:updated", load);
    return () => { alive = false; s.off("service:request", load); s.off("service:done", load); s.off("order:updated", load); };
  }, []);
  return n ? <span className="badge bad" style={{ marginLeft: "auto" }}>{n}</span> : null;
}

export default function App() {
  const { user, ready, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [ai, setAi] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);

  // Trang đặt bàn công khai: không cần đăng nhập
  if (loc.pathname === "/dat-ban" || loc.pathname.startsWith("/dat-ban/"))
    return <Suspense fallback={<div className="empty">Đang tải…</div>}><PublicBooking /></Suspense>;
  if (loc.pathname === "/may-cham-cong")
    return <Suspense fallback={<div className="empty">Đang tải…</div>}><Kiosk /></Suspense>;

  if (!ready) return <div className="empty">Đang tải…</div>;
  if (!user) return <Login />;

  const pages = PAGES.filter((p) => p[3].includes(user.role));
  const current = pages.find((p) => loc.pathname.startsWith(p[0]));
  let lastGroup = "";

  return (
    <div className="shell">
      <button className={`backdrop ${open ? "open" : ""}`} aria-label="Đóng menu" onClick={() => setOpen(false)} />
      <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Menu">
        <div className="brand"><span>🍲</span> Bếp Ấm</div>
        <nav className="nav">
          {pages.map(([path, label, icon, , group]) => {
            const head = group !== lastGroup ? <div className="nav-group">{group}</div> : null;
            lastGroup = group;
            return (
              <div key={path}>
                {head}
                <NavLink to={path}><span className="ic">{icon}</span>{label}{path === "/yeu-cau" && <RequestBadge />}</NavLink>
              </div>
            );
          })}
          <div className="nav-group">Khách</div>
          <a href="/dat-ban" target="_blank" rel="noreferrer"><span className="ic">🌐</span>Trang đặt bàn online ↗</a>
          <a href="/may-cham-cong" target="_blank" rel="noreferrer"><span className="ic">📷</span>Máy chấm công ↗</a>
        </nav>
        <div className="me">
          <div className="who"><b>{user.full_name}</b><small>{ROLE_LABEL[user.role]}</small></div>
          <button className="btn sm" onClick={logout}>Đăng xuất</button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="btn icon ghost menu-btn" aria-label="Mở menu" onClick={() => setOpen(true)}>☰</button>
          <div className="title">{current ? `${current[2]} ${current[1]}` : "Bếp Ấm"}</div>
        </header>
        <main className="content">
          <Suspense fallback={<div className="empty">Đang tải…</div>}>
            <Routes>
              {pages.map(([path, , , , , el]) => <Route key={path} path={`${path}/*`} element={el} />)}
              <Route path="*" element={<Navigate to={HOME[user.role] || pages[0][0]} replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
      {MGR.includes(user.role) && !["/goi-mon", "/tro-ly"].some((x) => loc.pathname.startsWith(x)) && (
        <button className="fab" aria-label="Mở trợ lý AI" title="Trợ lý AI" onClick={() => setAi(true)}>✨</button>
      )}
      {ai && (
        <Modal title="✨ Trợ lý AI" onClose={() => setAi(false)}>
          <div style={{ margin: -16 }}><AiChat mode="manager" compact /></div>
        </Modal>
      )}
    </div>
  );
}
