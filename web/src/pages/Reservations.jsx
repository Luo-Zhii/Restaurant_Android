import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, vnd, today } from "../api.js";
import { getSocket } from "../socket.js";
import { RSV_STATUS, OCCASIONS, hm } from "../lib.js";
import { Modal, Field, Table, Tabs, useAction, useDialog, useLoad } from "../ui.jsx";
import VietQrModal from "../components/VietQr.jsx";

const RsvBadge = ({ s }) => { const [l, c] = RSV_STATUS[s] || [s, ""]; return <span className={`badge ${c}`}>{l}</span>; };
const shift = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
const dateLabel = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit" });

/** Chọn khung giờ (dùng chung cho nhân viên và trang công khai) */
export function SlotPicker({ date, party, area, value, onChange, keep }) {
  const [av, setAv] = useState(null);
  useEffect(() => {
    setAv(null);
    if (!date || !(party > 0)) return;
    api(`/reservations/availability?${new URLSearchParams({ date, party_size: party, ...(area && { area }) })}`).then(setAv).catch(() => setAv({ slots: [], areas: [] }));
  }, [date, party, area]);
  if (!av) return <div className="muted small">Đang tìm khung giờ…</div>;
  if (!av.slots.length) return <div className="alert warn small">Không còn khung giờ nào trong ngày này.</div>;
  return (
    <>
      <div className="slots">
        {av.slots.map((s) => (
          <button type="button" key={s.time} className={`slot ${value === s.time ? "on" : ""}`} disabled={!s.available && s.time !== keep}
            title={s.available ? `Bàn ${s.table_code} · ${s.area}` : "Kín bàn"} onClick={() => onChange(s.time, s)}>{s.time}</button>
        ))}
      </div>
      {av.deposit > 0 && <p className="small" style={{ margin: "8px 0 0" }}>💳 Nhóm {party} khách cần đặt cọc <b>{vnd(av.deposit)}</b>.</p>}
    </>
  );
}

function RsvForm({ rsv, defDate, tables, areas, onClose, onSaved }) {
  const edit = !!rsv;
  const [f, setF] = useState(edit ? {
    date: new Date(rsv.reserved_at).toLocaleDateString("sv-SE"), time: hm(rsv.reserved_at), party_size: rsv.party_size, area: rsv.area_pref || "",
    guest_name: rsv.guest_name, guest_phone: rsv.guest_phone, guest_email: rsv.guest_email || "", occasion: rsv.occasion, special_requests: rsv.special_requests,
    table_id: rsv.table_id || "",
  } : { date: defDate, time: "", party_size: 2, area: "", guest_name: "", guest_phone: "", guest_email: "", occasion: "", special_requests: "", table_id: "", waitlist: false, source: "phone" });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const save = () => run(async () => {
    const body = { ...f, party_size: Number(f.party_size), table_id: f.table_id ? Number(f.table_id) : undefined, area: f.area || undefined };
    const r = edit ? await api(`/reservations/${rsv.id}`, { method: "PATCH", body }) : await api("/reservations", { method: "POST", body });
    onSaved(r);
  }, edit ? "Đã cập nhật đặt bàn" : "Đã tạo đặt bàn");

  return (
    <Modal wide title={edit ? `Sửa ${rsv.code}` : "Đặt bàn mới (qua điện thoại)"} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Thôi</button>
      <button className="btn primary" disabled={busy || !f.time || !f.guest_name.trim() || !f.guest_phone.trim()} onClick={save}>{edit ? "Lưu" : "Tạo đặt bàn"}</button>
    </>}>
      <div className="stack">
        <div className="grid g3">
          <Field label="Ngày"><input className="input" type="date" min={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value, time: "" })} /></Field>
          <Field label="Số khách"><input className="input" type="number" inputMode="numeric" min="1" max="30" value={f.party_size} onChange={set("party_size")} /></Field>
          <Field label="Khu ưu tiên">
            <select className="input" value={f.area} onChange={set("area")}>
              <option value="">Bất kỳ</option>
              {areas.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </Field>
        </div>
        <div>
          <div className="small muted" style={{ marginBottom: 6 }}>Khung giờ {f.time && <b>· đã chọn {f.time}</b>}</div>
          <SlotPicker date={f.date} party={Number(f.party_size)} area={f.area} value={f.time} keep={edit ? hm(rsv.reserved_at) : undefined} onChange={(t) => setF({ ...f, time: t })} />
        </div>
        <div className="grid g3">
          <Field label="Tên khách"><input className="input" autoComplete="name" value={f.guest_name} onChange={set("guest_name")} /></Field>
          <Field label="Điện thoại"><input className="input" type="tel" inputMode="tel" value={f.guest_phone} onChange={set("guest_phone")} /></Field>
          <Field label="Email (gửi xác nhận + lịch)"><input className="input" type="email" autoCapitalize="off" value={f.guest_email} onChange={set("guest_email")} /></Field>
          <Field label="Dịp">
            <select className="input" value={f.occasion} onChange={set("occasion")}>
              <option value="">—</option>
              {OCCASIONS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </Field>
          <Field label="Xếp bàn cụ thể (tuỳ chọn)">
            <select className="input" value={f.table_id} onChange={set("table_id")}>
              <option value="">Tự xếp bàn vừa số khách</option>
              {tables.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.area} · {t.seats} ghế</option>)}
            </select>
          </Field>
        </div>
        <Field label="Yêu cầu đặc biệt"><textarea className="input" value={f.special_requests} onChange={set("special_requests")} placeholder="Ghế trẻ em, bánh sinh nhật, gần cửa sổ…" /></Field>
        {!edit && <label className="check"><input type="checkbox" checked={f.waitlist} onChange={set("waitlist")} /> Hết bàn thì đưa vào danh sách chờ</label>}
      </div>
    </Modal>
  );
}

function RsvDetail({ id, tables, onClose, onChanged, onEdit }) {
  const [r, reload] = useLoad(() => api(`/reservations/${id}`), [id]);
  const [tableId, setTableId] = useState("");
  const [qr, setQr] = useState(false);
  const [run, busy] = useAction();
  const dlg = useDialog();
  const nav = useNavigate();
  const done = async () => { await reload(); onChanged(); };
  if (!r) return <Modal title="Đặt bàn" onClose={onClose}><div className="empty">Đang tải…</div></Modal>;
  const open = ["pending", "confirmed", "waitlist"].includes(r.status);

  const cancel = async () => {
    const reason = await dlg.prompt(`Huỷ đặt bàn ${r.code}`, { label: "Lý do (tuỳ chọn)", required: false, yes: "Huỷ đặt bàn", danger: true });
    if (reason === null) return;
    run(() => api(`/reservations/${r.id}/cancel`, { method: "POST", body: { reason } }).then(done), "Đã huỷ");
  };
  const noShow = async () => {
    if (!(await dlg.confirm(`Đánh dấu ${r.guest_name} không đến? Lần no-show sẽ ghi vào hồ sơ khách.`, { danger: true, yes: "Không đến" }))) return;
    run(() => api(`/reservations/${r.id}/no-show`, { method: "POST" }).then(done), "Đã ghi no-show");
  };
  const seat = () => run(async () => {
    await api(`/reservations/${r.id}/seat`, { method: "POST", body: { table_id: tableId ? Number(tableId) : undefined } });
    await done();
  }, "Đã nhận bàn");

  return (
    <Modal title={`${r.code} · ${r.guest_name}`} onClose={onClose} footer={<>
      {open && <button className="btn danger" onClick={cancel}>Huỷ</button>}
      {["pending", "confirmed"].includes(r.status) && <button className="btn" onClick={noShow}>Không đến</button>}
      {open && <button className="btn" onClick={() => onEdit(r)}>Sửa</button>}
      {r.status === "seated" && r.table_id && <button className="btn primary" onClick={() => nav(`/goi-mon?table=${r.table_id}`)}>🍽 Gọi món</button>}
    </>}>
      <div className="stack">
        <div className="row">
          <RsvBadge s={r.status} />
          {r.vip && <span className="badge warn">⭐ VIP</span>}
          {r.occasion && <span className="badge info">🎉 {r.occasion}</span>}
          <span className="badge">{r.source}</span>
        </div>
        <div className="kpis">
          <div className="kpi"><small>Giờ</small><b>{hm(r.reserved_at)}</b></div>
          <div className="kpi"><small>Số khách</small><b>{r.party_size}</b></div>
          <div className="kpi"><small>Bàn</small><b>{r.table_code ? `${r.table_code}` : "Chưa xếp"}</b></div>
          <div className="kpi"><small>Lần đến</small><b>{r.visits}</b></div>
        </div>
        <div className="small break">
          📞 <a href={`tel:${r.guest_phone}`}>{r.guest_phone}</a>{r.guest_email ? ` · ✉️ ${r.guest_email}` : ""}
          {r.table_area && <div>📍 {r.table_area}</div>}
          {r.special_requests && <div>📌 {r.special_requests}</div>}
          {r.allergies && <div style={{ color: "var(--bad)" }}>⚠️ Dị ứng: {r.allergies}</div>}
          {r.preferences && <div>💡 {r.preferences}</div>}
          {r.staff_note && <div>📝 {r.staff_note}</div>}
        </div>
        {r.deposit_amount > 0 && (
          <div className={`alert ${r.deposit_paid ? "ok" : "warn"} row`} style={{ margin: 0 }}>
            <span className="grow">Cọc {vnd(r.deposit_amount)} · {r.deposit_paid ? "đã nhận" : "chưa nhận"}</span>
            {!r.deposit_paid && open && <button className="btn sm" onClick={() => setQr(true)}>📱 VietQR</button>}
            {!r.deposit_paid && open && <button className="btn sm" disabled={busy} onClick={() => run(() => api(`/reservations/${r.id}/deposit`, { method: "POST" }).then(done), "Đã nhận cọc — đặt bàn được xác nhận")}>Nhận cọc</button>}
          </div>
        )}
        {qr && <VietQrModal path={`/reservations/${r.id}/vietqr`} title={`Cọc ${r.code}`} onClose={() => setQr(false)} />}
        {open && (
          <div className="card" style={{ padding: 12, boxShadow: "none", background: "var(--surface-2)" }}>
            <b>Khách đã đến — nhận bàn</b>
            <div className="row" style={{ marginTop: 8 }}>
              <select className="input grow" value={tableId} onChange={(e) => setTableId(e.target.value)}>
                <option value="">{r.table_code ? `Bàn đã xếp (${r.table_code})` : "— Chọn bàn —"}</option>
                {tables.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.area} · {t.seats} ghế{t.order_id ? " · đang có khách" : ""}</option>)}
              </select>
              <button className="btn primary" disabled={busy || (!tableId && !r.table_id)} onClick={seat}>Nhận bàn</button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Timeline({ rows, tables, cfg, date, onOpen }) {
  const [oh, om] = (cfg?.open || "11:00").split(":").map(Number);
  const [ch, cm] = (cfg?.close || "22:00").split(":").map(Number);
  const start = oh * 60 + om, end = ch * 60 + cm, span = end - start;
  const pct = (m) => `${((m - start) / span) * 100}%`;
  const minsOf = (iso) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
  const nowM = new Date().getHours() * 60 + new Date().getMinutes();
  const hours = [];
  for (let m = Math.ceil(start / 60) * 60; m < end; m += 60) hours.push(m);
  const live = rows.filter((r) => r.table_id && !["cancelled", "no_show"].includes(r.status));
  return (
    <div className="tl-wrap">
      <div className="tl">
        <div className="tl-row tl-head">
          <div className="tl-name">Bàn</div>
          <div className="tl-lane">{hours.map((m) => <span key={m} className="tl-hour label" style={{ left: pct(m) }}>{m / 60}h</span>)}</div>
        </div>
        {tables.map((t) => (
          <div className="tl-row" key={t.id}>
            <div className="tl-name">{t.code}<small>{t.seats} ghế</small></div>
            <div className="tl-lane">
              {hours.map((m) => <span key={m} className="tl-hour" style={{ left: pct(m) }} />)}
              {date === today() && nowM > start && nowM < end && <span className="tl-now" style={{ left: pct(nowM) }} />}
              {live.filter((r) => r.table_id === t.id).map((r) => {
                const s = minsOf(r.reserved_at);
                return (
                  <button key={r.id} className={`tl-block s-${r.status}`} style={{ left: pct(Math.max(start, s)), width: `${(Math.min(r.duration_minutes, end - s) / span) * 100}%` }}
                    onClick={() => onOpen(r.id)} title={`${hm(r.reserved_at)} ${r.guest_name} (${r.party_size})`}>
                    {hm(r.reserved_at)} {r.guest_name} · {r.party_size}{r.vip ? " ⭐" : ""}{r.occasion ? " 🎉" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Reservations() {
  const [date, setDate] = useState(today());
  const [q, setQ] = useState("");
  const [view, setView] = useState("list");
  const [rows, reload] = useLoad(() => api(`/reservations?${new URLSearchParams({ date, ...(q && { q }) })}`), [date, q]);
  const [floor] = useLoad(() => api("/floor"));
  const [settings] = useLoad(() => api("/settings"));
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null);

  useEffect(() => {
    const s = getSocket();
    const r = () => reload();
    s.on("reservation:new", r); s.on("reservation:updated", r);
    return () => { s.off("reservation:new", r); s.off("reservation:updated", r); };
  }, [reload]);

  const tables = floor?.tables || [];
  const active = (rows || []).filter((r) => !["cancelled", "no_show", "waitlist"].includes(r.status));
  const waitlist = (rows || []).filter((r) => r.status === "waitlist");
  const shown = useMemo(() => (view === "wait" ? waitlist : rows), [view, rows, waitlist]);

  return (
    <>
      <div className="page-head">
        <h1>Sổ đặt bàn</h1>
        <button className="btn primary" onClick={() => setForm({})}>+ Đặt bàn</button>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <button className="btn icon" aria-label="Ngày trước" onClick={() => setDate(shift(date, -1))}>◀</button>
        <input className="input" style={{ width: 170 }} type="date" value={date} onChange={(e) => setDate(e.target.value || today())} />
        <button className="btn icon" aria-label="Ngày sau" onClick={() => setDate(shift(date, 1))}>▶</button>
        {date !== today() && <button className="btn sm" onClick={() => setDate(today())}>Hôm nay</button>}
        <span className="muted small">{dateLabel(date)}</span>
      </div>
      <div className="kpis" style={{ marginBottom: 12 }}>
        <div className="kpi"><small>Lượt đặt</small><b>{active.length}</b></div>
        <div className="kpi"><small>Tổng khách</small><b>{active.reduce((s, r) => s + r.party_size, 0)}</b></div>
        <div className="kpi"><small>Chờ cọc</small><b style={{ color: active.some((r) => r.status === "pending") ? "var(--warn)" : undefined }}>{active.filter((r) => r.status === "pending").length}</b></div>
        <div className="kpi"><small>Danh sách chờ</small><b>{waitlist.length}</b></div>
      </div>
      <Tabs value={view} onChange={setView} items={[["list", "Danh sách"], ["timeline", "Theo bàn"], ["wait", `Chờ (${waitlist.length})`]]} />
      {view !== "timeline" && (
        <div className="row" style={{ marginBottom: 12 }}>
          <input className="input grow" type="search" inputMode="search" placeholder="Tìm tên, SĐT, mã đặt bàn…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {view === "timeline"
        ? (floor && rows ? <Timeline rows={rows} tables={tables} cfg={settings?.reservation} date={date} onOpen={setOpen} /> : <div className="empty">Đang tải…</div>)
        : (
          <Table rows={shown} onRow={(r) => setOpen(r.id)} empty={view === "wait" ? "Không có ai trong danh sách chờ" : "Chưa có đặt bàn ngày này"} cols={[
            { key: "time", label: "Giờ", primary: true, render: (r) => <span>{hm(r.reserved_at)} · {r.guest_name} {r.vip && "⭐"}</span> },
            { key: "party_size", label: "Khách", num: true },
            { key: "table", label: "Bàn", render: (r) => r.table_code ? `${r.table_code} · ${r.table_area}` : <span className="muted">—</span> },
            { key: "guest_phone", label: "SĐT", render: (r) => <a href={`tel:${r.guest_phone}`} onClick={(e) => e.stopPropagation()}>{r.guest_phone}</a> },
            { key: "notes", label: "Ghi chú", render: (r) => <span className="small break">{[r.occasion && `🎉 ${r.occasion}`, r.allergies && `⚠️ ${r.allergies}`, r.deposit_amount ? `💳 ${r.deposit_paid ? "đã cọc" : "chưa cọc"}` : ""].filter(Boolean).join(" · ") || "—"}</span> },
            { key: "status", label: "Trạng thái", render: (r) => <RsvBadge s={r.status} /> },
          ]} />
        )}

      {open && <RsvDetail id={open} tables={tables} onClose={() => setOpen(null)} onChanged={reload} onEdit={(r) => { setOpen(null); setForm(r); }} />}
      {form && (
        <RsvForm rsv={form.id ? form : null} defDate={date} tables={tables} areas={floor?.areas || []}
          onClose={() => setForm(null)} onSaved={(r) => { setForm(null); reload(); if (r?.reserved_at) setDate(new Date(r.reserved_at).toLocaleDateString("sv-SE")); }} />
      )}
    </>
  );
}
