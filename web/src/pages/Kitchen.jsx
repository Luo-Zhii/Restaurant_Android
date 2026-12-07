import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { getSocket, ding, unlockAudio } from "../socket.js";
import { COURSE, STATIONS, REQUEST_KIND, hm, optText } from "../lib.js";
import { useAction, useDialog, useToast } from "../ui.jsx";

const COLS = [
  ["pending", "Chờ", "warn"],
  ["cooking", "Đang nấu", "info"],
  ["ready", "Xong — chờ mang ra", "ok"],
];
const NEXT_ITEM = { pending: "cooking", cooking: "done", done: "pending" };
const ITEM_BTN = { pending: "Nấu", cooking: "Xong", done: "↺" };

function waited(from, now) {
  const m = Math.max(0, Math.floor((now - new Date(from).getTime()) / 60000));
  return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60} phút`;
}

/** Cột của đơn theo các món đã vào bếp (bỏ món đang giữ/huỷ) */
function colOf(items) {
  const live = items.filter((i) => !["cancelled", "held"].includes(i.status));
  if (!live.length) return "pending";
  if (live.every((i) => i.status === "done")) return "ready";
  if (live.some((i) => i.status !== "pending")) return "cooking";
  return "pending";
}

export default function Kitchen() {
  const [orders, setOrders] = useState(null);
  const [station, setStation] = useState("");
  const [now, setNow] = useState(Date.now());
  const [sound, setSound] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [live, setLive] = useState(false);
  const [run] = useAction();
  const dlg = useDialog();
  const toast = useToast();
  const soundRef = useRef(false);
  soundRef.current = sound;
  const stationRef = useRef("");
  stationRef.current = station;

  const load = () => api(`/orders?scope=active${stationRef.current ? `&station=${stationRef.current}` : ""}`).then(setOrders).catch(() => setOrders([]));
  useEffect(() => { setOrders(null); load(); }, [station]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const s = getSocket();
    const onNew = (o) => {
      if (soundRef.current && o.items.some((i) => ["pending"].includes(i.status) && (!stationRef.current || i.station === stationRef.current))) ding();
      load();
    };
    const onUpd = () => load();
    const onNeg = (p) => setAlerts((a) => [{ id: Date.now(), text: `Đơn ${p.order}: tồn sổ âm — ${p.materials.join(", ")}. Nên kiểm kê.` }, ...a].slice(0, 3));
    const onReq = (p) => { if (soundRef.current) ding(); toast(`${REQUEST_KIND[p.kind]?.[0] || "🔔"} Bàn ${p.table_code}: ${REQUEST_KIND[p.kind]?.[1] || p.kind}`); };
    const onRsv = (r) => { if (soundRef.current) ding(); toast(`📅 Đặt bàn mới ${r.code}: ${r.guest_name} · ${r.party_size} khách · ${hm(r.reserved_at)}`); };
    const onConn = () => { setLive(true); load(); };
    const onDis = () => setLive(false);
    s.on("order:new", onNew); s.on("order:updated", onUpd); s.on("stock:negative", onNeg);
    s.on("service:request", onReq); s.on("reservation:new", onRsv);
    s.on("connect", onConn); s.on("disconnect", onDis);
    setLive(s.connected);
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => {
      s.off("order:new", onNew); s.off("order:updated", onUpd); s.off("stock:negative", onNeg);
      s.off("service:request", onReq); s.off("reservation:new", onRsv);
      s.off("connect", onConn); s.off("disconnect", onDis);
      clearInterval(t);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const byCol = useMemo(() => {
    const m = { pending: [], cooking: [], ready: [] };
    for (const o of orders || []) {
      if (o.items.every((i) => ["held", "cancelled"].includes(i.status))) { m.pending.push({ ...o, allHeld: true }); continue; }
      m[colOf(o.items)].push(o);
    }
    return m;
  }, [orders]);

  const setItem = (it) => run(async () => {
    await api(`/orders/items/${it.id}`, { method: "PATCH", body: { status: NEXT_ITEM[it.status] } });
    await load();
  });
  // Theo trạm: chỉ đổi món của trạm mình; Tất cả: đổi cả đơn
  const setAll = (o, target) => run(async () => {
    if (!station) await api(`/orders/${o.id}/status`, { method: "PATCH", body: { status: target === "done" ? "ready" : target } });
    else for (const it of o.items.filter((i) => !["held", "cancelled", "done"].includes(i.status))) {
      if (target === "cooking" && it.status !== "pending") continue;
      await api(`/orders/items/${it.id}`, { method: "PATCH", body: { status: target } });
    }
    await load();
  });
  const served = (o) => run(async () => { await api(`/orders/${o.id}/status`, { method: "PATCH", body: { status: "served" } }); await load(); }, `Đã mang ra ${o.table_code || o.code}`);
  const cancel = async (o) => {
    if (!(await dlg.confirm(`Huỷ toàn bộ đơn ${o.code}?`, { danger: true, yes: "Huỷ đơn" }))) return;
    run(async () => { await api(`/orders/${o.id}/status`, { method: "PATCH", body: { status: "cancelled" } }); await load(); }, "Đã huỷ đơn");
  };

  return (
    <>
      <div className="page-head">
        <h1>Màn bếp</h1>
        <span className={`badge ${live ? "ok" : "bad"}`}>{live ? "● Trực tuyến" : "○ Mất kết nối"}</span>
        <button className={`btn sm ${sound ? "primary" : ""}`} onClick={() => { if (!sound) { unlockAudio(); ding(); } setSound(!sound); }}>
          {sound ? "🔔 Âm báo bật" : "🔕 Bật âm báo"}
        </button>
        <button className="btn sm" onClick={load}>↻</button>
      </div>
      <div className="tabs" role="tablist">
        <button className={station === "" ? "on" : ""} onClick={() => setStation("")}>Tất cả</button>
        {STATIONS.map(([k, l]) => <button key={k} className={station === k ? "on" : ""} onClick={() => setStation(k)}>{l}</button>)}
      </div>

      {alerts.map((a) => (
        <div key={a.id} className="alert warn row">
          <span className="grow">⚠️ {a.text}</span>
          <button className="btn sm" onClick={() => setAlerts((l) => l.filter((x) => x.id !== a.id))}>Đã biết</button>
        </div>
      ))}

      <div className="kds">
        {COLS.map(([key, label, cls]) => (
          <section className="kds-col" key={key}>
            <h2><span style={{ flex: 1 }}>{label}</span><span className={`badge ${cls}`}>{byCol[key].length}</span></h2>
            {!orders && <div className="empty">Đang tải…</div>}
            {orders && !byCol[key].length && <div className="empty small">Trống</div>}
            {byCol[key].map((o) => {
              const firedAt = o.items.filter((i) => i.fired_at && i.status !== "done").map((i) => i.fired_at).sort()[0] || o.created_at;
              const mins = (now - new Date(firedAt).getTime()) / 60000;
              const alertIds = new Set((o.allergy_alerts || []).map((a) => a.item_id));
              return (
                <article key={o.id} className={`ticket ${key !== "ready" && !o.allHeld && mins > 20 ? "late" : key !== "ready" && !o.allHeld && mins > 10 ? "mid" : ""}`} style={o.allHeld ? { opacity: 0.6 } : undefined}>
                  <div className="ticket-head">
                    <span className="tbl-no">{o.table_code || "Mang về"}</span>
                    <span className="muted small">{o.guests} khách{o.waiter_name ? ` · ${o.waiter_name}` : ""}</span>
                    <span style={{ marginLeft: "auto" }} className="small">⏱ {waited(firedAt, now)}</span>
                  </div>
                  <div className="row" style={{ gap: 4, marginTop: 4 }}>
                    <span className="mono small muted">{o.code}</span>
                    {o.customer_vip && <span className="badge warn">⭐ VIP</span>}
                    {o.occasion && <span className="badge info">🎉 {o.occasion}</span>}
                  </div>
                  {o.allergy_alerts?.length > 0 && (
                    <div className="alert" style={{ margin: "6px 0 0", padding: "6px 10px" }}>⚠️ DỊ ỨNG: {o.customer_allergies} — {o.allergy_alerts.map((a) => a.name).join(", ")}</div>
                  )}
                  {o.note && <div className="small" style={{ marginTop: 4 }}>📝 {o.note}</div>}
                  <ul className="ticket-items">
                    {o.items.map((it) => (
                      <li key={it.id} className={it.status} style={it.status === "held" ? { opacity: 0.5 } : undefined}>
                        <span className="qty">{it.qty}×</span>
                        <span className="nm">
                          {alertIds.has(it.id) && "⚠️ "}{it.name} <span className="badge" style={{ fontSize: "0.7rem" }}>{COURSE[it.course]}</span>
                          {it.options?.length > 0 && <><br /><b className="small" style={{ color: "var(--primary)" }}>{optText(it.options)}</b></>}
                          {it.note && <><br /><small className="muted">↳ {it.note}</small></>}
                        </span>
                        {it.status === "cancelled" ? <span className="badge bad">Huỷ</span>
                          : it.status === "held" ? <span className="badge">Chờ lên món</span>
                          : <button className={`btn sm ${it.status === "cooking" ? "ok" : ""}`} onClick={() => setItem(it)}>{ITEM_BTN[it.status]}</button>}
                      </li>
                    ))}
                  </ul>
                  {!o.allHeld && (
                    <div className="row">
                      {key === "pending" && <button className="btn sm primary grow" onClick={() => setAll(o, "cooking")}>Nấu tất cả</button>}
                      {key !== "ready" && <button className="btn sm ok grow" onClick={() => setAll(o, "done")}>Xong tất cả</button>}
                      {key === "ready" && !station && o.items.every((i) => ["done", "cancelled"].includes(i.status)) && <button className="btn sm primary grow" onClick={() => served(o)}>Đã mang ra bàn</button>}
                      {key === "ready" && (station || o.items.some((i) => i.status === "held")) && <span className="small muted">Chờ phục vụ mang ra{o.items.some((i) => i.status === "held") ? " · còn course đang giữ" : ""}</span>}
                      {key === "pending" && !station && o.items.every((i) => ["pending", "held", "cancelled"].includes(i.status)) && (
                        <button className="btn sm danger" onClick={() => cancel(o)}>Huỷ</button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </>
  );
}
