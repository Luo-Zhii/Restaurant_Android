import { useEffect, useState } from "react";
import { api, vnd, dt, dOnly } from "../api.js";
import { RSV_STATUS } from "../lib.js";
import { Modal, Field, Table, Tabs, StatusBadge, useAction, useDialog, useLoad } from "../ui.jsx";
import OrderPanel from "../components/OrderPanel.jsx";

const TIER = { "Vàng": "warn", "Bạc": "info", "Thường": "" };
const isBirthdaySoon = (b) => {
  if (!b) return false;
  const d = new Date(b), now = new Date();
  const next = new Date(now.getFullYear(), d.getMonth(), d.getDate());
  if (next < new Date(now.getFullYear(), now.getMonth(), now.getDate())) next.setFullYear(now.getFullYear() + 1);
  return (next - now) / 864e5 <= 14;
};

function CustomerModal({ id, onClose, onChanged }) {
  const [c, reload] = useLoad(() => api(`/admin/customers/${id}`), [id]);
  const [f, setF] = useState(null);
  const [tab, setTab] = useState("profile");
  const [order, setOrder] = useState(null);
  const [run, busy] = useAction();
  const dlg = useDialog();
  useEffect(() => {
    if (c) setF({ vip: c.vip, birthday: c.birthday ? new Date(c.birthday).toLocaleDateString("sv-SE") : "", allergies: c.allergies, preferences: c.preferences, staff_note: c.staff_note, points: c.points });
  }, [c]);
  if (!c || !f) return <Modal title="Khách hàng" onClose={onClose}><div className="empty">Đang tải…</div></Modal>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const visits = c.reservations.filter((r) => r.status === "completed").length;
  const noShows = c.reservations.filter((r) => r.status === "no_show").length;

  const lock = async () => {
    if (c.active && !(await dlg.confirm(`Khoá tài khoản ${c.full_name}? Khách sẽ không đăng nhập app được.`, { danger: true, yes: "Khoá" }))) return;
    run(() => api(`/admin/customers/${id}`, { method: "PUT", body: { active: !c.active } }).then(() => { reload(); onChanged(); }), c.active ? "Đã khoá" : "Đã mở khoá");
  };

  return (
    <Modal wide title={`${c.vip ? "⭐ " : ""}${c.full_name}`} onClose={onClose} footer={<>
      <button className={`btn ${c.active ? "danger" : ""}`} onClick={lock}>{c.active ? "Khoá tài khoản" : "Mở khoá"}</button>
      {tab === "profile" && <button className="btn primary" disabled={busy} onClick={() => run(async () => {
        await api(`/admin/customers/${id}`, { method: "PUT", body: { ...f, points: Number(f.points), birthday: f.birthday || null } });
        await reload(); onChanged();
      }, "Đã lưu hồ sơ khách")}>Lưu hồ sơ</button>}
    </>}>
      <div className="stack">
        <div className="small muted break">{c.email} · {c.phone || "—"} · tham gia {dOnly(c.created_at)}</div>
        <div className="kpis">
          <div className="kpi"><small>Lần đến (đặt bàn)</small><b>{visits}</b></div>
          <div className="kpi"><small>Không đến</small><b style={{ color: noShows ? "var(--bad)" : undefined }}>{noShows}</b></div>
          <div className="kpi"><small>Đơn đã trả</small><b>{c.orders.filter((o) => o.status === "paid").length}</b></div>
          <div className="kpi"><small>Điểm</small><b>{c.points}</b></div>
        </div>
        {c.favorites.length > 0 && <div className="row">{c.favorites.map((x) => <span key={x.name} className="badge primary">{x.name} × {x.qty}</span>)}</div>}
        <Tabs value={tab} onChange={setTab} items={[["profile", "Hồ sơ"], ["orders", `Đơn (${c.orders.length})`], ["rsv", `Đặt bàn (${c.reservations.length})`], ["fb", `Đánh giá (${c.feedback.length})`]]} />
        {tab === "profile" && (
          <div className="stack">
            <div className="grid g3">
              <label className="check"><input type="checkbox" checked={f.vip} onChange={set("vip")} /> ⭐ Khách VIP</label>
              <Field label="Sinh nhật"><input className="input" type="date" value={f.birthday} onChange={set("birthday")} /></Field>
              <Field label="Điểm tích luỹ"><input className="input" type="number" inputMode="numeric" min="0" value={f.points} onChange={set("points")} /></Field>
            </div>
            <Field label="Dị ứng (bếp & phục vụ sẽ được cảnh báo)"><input className="input" value={f.allergies} onChange={set("allergies")} placeholder="hải sản, đậu phộng…" /></Field>
            <Field label="Sở thích"><input className="input" value={f.preferences} onChange={set("preferences")} placeholder="Bàn gần cửa sổ, rượu vang đỏ…" /></Field>
            <Field label="Ghi chú nội bộ (khách không thấy)"><textarea className="input" value={f.staff_note} onChange={set("staff_note")} /></Field>
          </div>
        )}
        {tab === "orders" && (
          <Table rows={c.orders} onRow={(o) => setOrder(o.id)} empty="Chưa có đơn" cols={[
            { key: "code", label: "Mã đơn", primary: true, render: (o) => <span className="mono">{o.code}</span> },
            { key: "created_at", label: "Ngày", render: (o) => dt(o.created_at) },
            { key: "total", label: "Tổng", num: true, render: (o) => vnd(o.total) },
            { key: "status", label: "Trạng thái", render: (o) => <StatusBadge s={o.status} /> },
          ]} />
        )}
        {tab === "rsv" && (
          <Table rows={c.reservations} empty="Chưa đặt bàn" cols={[
            { key: "code", label: "Mã", primary: true, render: (r) => <span className="mono">{r.code}</span> },
            { key: "reserved_at", label: "Giờ hẹn", render: (r) => dt(r.reserved_at) },
            { key: "party_size", label: "Khách", num: true },
            { key: "occasion", label: "Dịp", render: (r) => r.occasion || "—" },
            { key: "status", label: "Trạng thái", render: (r) => <span className={`badge ${RSV_STATUS[r.status]?.[1] || ""}`}>{RSV_STATUS[r.status]?.[0] || r.status}</span> },
          ]} />
        )}
        {tab === "fb" && (
          <Table rows={c.feedback} empty="Chưa có đánh giá" cols={[
            { key: "code", label: "Đơn", primary: true, render: (x) => <span className="mono">{x.code}</span> },
            { key: "scores", label: "Món / PV / KG", render: (x) => `${x.food} / ${x.service} / ${x.ambience}` },
            { key: "nps", label: "NPS", num: true, render: (x) => <span className={`badge ${x.nps >= 9 ? "ok" : x.nps >= 7 ? "warn" : "bad"}`}>{x.nps}</span> },
            { key: "comment", label: "Nhận xét", render: (x) => <span className="small break">{x.comment || "—"}</span> },
          ]} />
        )}
      </div>
      {order && <OrderPanel id={order} onClose={() => setOrder(null)} />}
    </Modal>
  );
}

export default function Customers() {
  const [q, setQ] = useState("");
  const [vipOnly, setVipOnly] = useState(false);
  const [rows, reload] = useLoad(() => api(`/admin/customers${q ? `?q=${encodeURIComponent(q)}` : ""}`), [q]);
  const [open, setOpen] = useState(null);
  const shown = rows?.filter((c) => !vipOnly || c.vip);
  return (
    <>
      <div className="page-head"><h1>Khách hàng</h1></div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input grow" type="search" inputMode="search" placeholder="Tìm tên, email, SĐT…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={vipOnly} onChange={(e) => setVipOnly(e.target.checked)} /> Chỉ VIP</label>
      </div>
      <Table rows={shown} onRow={(c) => setOpen(c.id)} empty="Chưa có khách" cols={[
        { key: "full_name", label: "Khách", primary: true, render: (c) => <span className="break">{c.vip ? "⭐ " : ""}{c.full_name} {!c.active && <span className="badge bad">Khoá</span>}</span> },
        { key: "contact", label: "Liên hệ", render: (c) => <span className="small break">{c.phone || c.email}</span> },
        { key: "tier", label: "Hạng", render: (c) => <span className={`badge ${TIER[c.tier]}`}>{c.tier}</span> },
        { key: "visits", label: "Đến / No-show", num: true, render: (c) => <span>{c.visits}{c.no_shows ? <b style={{ color: "var(--bad)" }}> / {c.no_shows}</b> : " / 0"}</span> },
        { key: "birthday", label: "Sinh nhật", render: (c) => c.birthday ? <span>{new Date(c.birthday).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}{isBirthdaySoon(c.birthday) ? " 🎂" : ""}</span> : "—" },
        { key: "allergies", label: "Dị ứng", render: (c) => c.allergies ? <span className="small" style={{ color: "var(--bad)" }}>{c.allergies}</span> : "—" },
        { key: "spent", label: "Chi tiêu", num: true, render: (c) => vnd(c.spent) },
      ]} />
      {open && <CustomerModal id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}
