import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, authUrl, vnd, dt } from "../api.js";
import { useAuth, isManager } from "../auth.jsx";
import { getSocket } from "../socket.js";
import { REQUEST_KIND, TABLE_STATE, hm } from "../lib.js";
import { Modal, Field, Table, Tabs, StatusBadge, useAction, useDialog, useLoad, useToast } from "../ui.jsx";
import OrderPanel from "../components/OrderPanel.jsx";

function TableSheet({ t, mgr, onClose, onChanged, onOpenOrder }) {
  const nav = useNavigate();
  const [run, busy] = useAction();
  const dlg = useDialog();
  const [edit, setEdit] = useState(null);
  const [qr, setQr] = useState(false);

  const handle = (rq) => run(() => api(`/service-requests/${rq.id}`, { method: "PATCH" }).then(onChanged), "Đã xử lý yêu cầu");
  const seat = () => run(() => api(`/reservations/${t.next_rsv_id}/seat`, { method: "POST", body: { table_id: t.id } }).then(onChanged), "Đã nhận bàn");
  const del = async () => {
    if (!(await dlg.confirm(`Xoá bàn ${t.code}? Không hoàn tác được.`, { danger: true, yes: "Xoá bàn" }))) return;
    run(() => api(`/admin/tables/${t.id}`, { method: "DELETE" }).then(() => { onClose(); onChanged(); }), "Đã xoá bàn");
  };
  const save = () => run(async () => {
    await api(`/floor/${t.id}`, { method: "PUT", body: { area: edit.area, shape: edit.shape, seats: Number(edit.seats) } });
    setEdit(null); onChanged();
  }, "Đã lưu bàn");

  const [stLabel, stCls] = TABLE_STATE[t.state] || [t.state, ""];
  return (
    <Modal title={`Bàn ${t.code} · ${t.area}`} onClose={onClose} footer={<>
      {mgr && <button className="btn" onClick={() => setQr(!qr)}>{qr ? "Ẩn QR" : "QR bàn"}</button>}
      {mgr && <button className="btn" onClick={() => setEdit(edit ? null : { area: t.area, shape: t.shape, seats: t.seats })}>Sửa bàn</button>}
      {t.order_id
        ? <button className="btn primary" onClick={() => onOpenOrder(t.order_id)}>Mở đơn {t.order_code}</button>
        : <button className="btn primary" onClick={() => nav(`/goi-mon?table=${t.id}`)}>🍽 Mở bàn gọi món</button>}
    </>}>
      <div className="stack">
        <div className="row">
          <span className={`badge ${stCls}`}>{stLabel}</span>
          <span className="small muted">{t.seats} ghế · {t.shape === "round" ? "bàn tròn" : t.shape === "long" ? "bàn dài" : "bàn vuông"}</span>
          {t.vip && <span className="badge warn">⭐ VIP</span>}
        </div>
        {t.order_id && (
          <div className="card" style={{ padding: 12, boxShadow: "none" }}>
            <div className="row"><b className="grow">{t.order_code}</b><StatusBadge s={t.order_status} /></div>
            <div className="small muted">{t.guests} khách · vào {hm(t.seated_at)}{t.waiter_name ? ` · PV ${t.waiter_name}` : ""}{t.customer_name ? ` · ${t.customer_name}` : ""}</div>
            <div className="row" style={{ marginTop: 6 }}>
              <span className="grow">Tạm tính <b>{vnd(t.order_total)}</b></span>
              {t.held_items > 0 && (
                <button className="btn sm primary" disabled={busy} onClick={() => run(() => api(`/orders/${t.order_id}/fire`, { method: "POST", body: {} }).then(onChanged), "Đã lên course tiếp theo")}>
                  🔥 Lên món ({t.held_items} đang giữ)</button>
              )}
            </div>
          </div>
        )}
        {t.next_rsv_id && (
          <div className="card" style={{ padding: 12, boxShadow: "none" }}>
            <div className="row"><b className="grow">📅 {hm(t.next_rsv_at)} · {t.next_rsv_name}</b><span className="badge info">{t.next_rsv_party} khách</span></div>
            <div className="small muted">{t.next_rsv_code}{t.next_rsv_occasion ? ` · 🎉 ${t.next_rsv_occasion}` : ""}</div>
            {!t.order_id && <button className="btn sm primary" style={{ marginTop: 8 }} disabled={busy} onClick={seat}>Khách đã đến — nhận bàn</button>}
          </div>
        )}
        {t.requests.length > 0 && (
          <div className="stack" style={{ gap: 6 }}>
            {t.requests.map((rq) => (
              <div key={rq.id} className="alert warn row" style={{ margin: 0 }}>
                <span className="grow">{REQUEST_KIND[rq.kind]?.[0]} {REQUEST_KIND[rq.kind]?.[1]}{rq.note ? `: ${rq.note}` : ""} · {hm(rq.created_at)}</span>
                <button className="btn sm" disabled={busy} onClick={() => handle(rq)}>Xử lý</button>
              </div>
            ))}
          </div>
        )}
        {edit && (
          <div className="card" style={{ background: "var(--surface-2)", boxShadow: "none" }}>
            <div className="grid g3">
              <Field label="Khu"><input className="input" value={edit.area} onChange={(e) => setEdit({ ...edit, area: e.target.value })} /></Field>
              <Field label="Hình dạng">
                <select className="input" value={edit.shape} onChange={(e) => setEdit({ ...edit, shape: e.target.value })}>
                  <option value="square">Vuông</option><option value="round">Tròn</option><option value="long">Dài</option>
                </select>
              </Field>
              <Field label="Số ghế"><input className="input" type="number" inputMode="numeric" min="1" value={edit.seats} onChange={(e) => setEdit({ ...edit, seats: e.target.value })} /></Field>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn danger" onClick={del}>Xoá bàn</button>
              <span className="grow" />
              <button className="btn primary" disabled={busy} onClick={save}>Lưu</button>
            </div>
          </div>
        )}
        {qr && (
          <div className="qr-card stack" style={{ alignItems: "center" }}>
            <img src={authUrl(`/admin/tables/${t.id}/qr.png`)} alt={`QR bàn ${t.code}`} />
            <div className="small muted">Khách quét để gọi món / gọi phục vụ</div>
            <button className="btn" onClick={() => window.print()}>🖨 In QR</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function TodayOrders({ onOpen }) {
  const [q, setQ] = useState("");
  const [orders] = useLoad(() => api(`/orders?scope=today${q ? `&q=${encodeURIComponent(q)}` : ""}`), [q]);
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input grow" type="search" inputMode="search" placeholder="Tìm mã đơn hoặc bàn…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Table rows={orders} onRow={(o) => onOpen(o.id)} empty="Hôm nay chưa có đơn" cols={[
        { key: "code", label: "Mã đơn", primary: true, render: (o) => <span className="mono">{o.code}</span> },
        { key: "table_code", label: "Bàn", render: (o) => o.table_code || "Mang về" },
        { key: "guests", label: "Khách", num: true },
        { key: "created_at", label: "Giờ", render: (o) => dt(o.created_at) },
        { key: "total", label: "Tổng", num: true, render: (o) => vnd(o.total) },
        { key: "status", label: "Trạng thái", render: (o) => <StatusBadge s={o.status} /> },
      ]} />
    </>
  );
}

export default function Floor() {
  const { user } = useAuth();
  const mgr = isManager(user);
  const [data, reload] = useLoad(() => api("/floor"));
  const [area, setArea] = useState(null);
  const [view, setView] = useState("floor");
  const [sel, setSel] = useState(null);
  const [orderId, setOrderId] = useState(null);
  const [arrange, setArrange] = useState(false);
  const [moving, setMoving] = useState(null);
  const [run] = useAction();
  const dlg = useDialog();
  const toast = useToast();

  useEffect(() => {
    const s = getSocket();
    const r = () => reload();
    const req = (p) => { toast(`${REQUEST_KIND[p.kind]?.[0] || "🔔"} Bàn ${p.table_code}: ${REQUEST_KIND[p.kind]?.[1] || p.kind}`); reload(); };
    const evs = ["order:new", "order:updated", "service:done", "reservation:new", "reservation:updated"];
    evs.forEach((e) => s.on(e, r));
    s.on("service:request", req);
    const t = setInterval(r, 60000);
    return () => { evs.forEach((e) => s.off(e, r)); s.off("service:request", req); clearInterval(t); };
  }, [reload, toast]);

  const areas = data?.areas || [];
  const cur = area && areas.includes(area) ? area : areas[0];
  const tables = useMemo(() => (data?.tables || []).filter((t) => t.area === cur), [data, cur]);
  const cols = Math.max(3, ...tables.map((t) => t.pos_x || 1)) + (arrange ? 1 : 0);
  const rows = Math.max(1, ...tables.map((t) => t.pos_y || 1)) + (arrange ? 1 : 0);
  const counts = useMemo(() => {
    const c = { free: 0, reserved: 0, seated: 0, bill: 0, requests: 0 };
    for (const t of data?.tables || []) { c[t.state]++; c.requests += t.requests.length; }
    return c;
  }, [data]);
  const selected = sel && data?.tables.find((t) => t.id === sel);

  const cellClick = (x, y) => {
    if (!arrange || !moving) return;
    const t = data.tables.find((z) => z.id === moving);
    run(() => api(`/floor/${t.id}`, { method: "PUT", body: { pos_x: x, pos_y: y } }).then(() => { setMoving(null); reload(); }), `Đã chuyển bàn ${t.code}`);
  };
  const addTable = async () => {
    const code = await dlg.prompt("Thêm bàn mới", { label: `Mã bàn (khu ${cur || "mới"})`, placeholder: "VD: S07" });
    if (!code) return;
    run(async () => {
      const t = await api("/admin/tables", { method: "POST", body: { code, seats: 4 } });
      const used = new Set(tables.map((z) => `${z.pos_x},${z.pos_y}`));
      let x = 1, y = 1;
      while (used.has(`${x},${y}`)) { x++; if (x > cols) { x = 1; y++; } }
      await api(`/floor/${t.id}`, { method: "PUT", body: { area: cur || "Sảnh chính", pos_x: x, pos_y: y } });
      reload();
    }, "Đã thêm bàn");
  };

  const cells = [];
  if (arrange) for (let y = 1; y <= rows; y++) for (let x = 1; x <= cols; x++)
    if (!tables.some((t) => t.pos_x === x && t.pos_y === y)) cells.push([x, y]);

  return (
    <>
      <div className="page-head">
        <h1>Sơ đồ bàn</h1>
        {mgr && view === "floor" && <button className={`btn ${arrange ? "primary" : ""}`} onClick={() => { setArrange(!arrange); setMoving(null); }}>{arrange ? "✓ Xong sắp xếp" : "✥ Sắp xếp"}</button>}
        {mgr && arrange && <button className="btn" onClick={addTable}>+ Bàn</button>}
      </div>
      <div className="kpis" style={{ marginBottom: 12 }}>
        <div className="kpi"><small>Đang phục vụ</small><b>{counts.seated + counts.bill}</b></div>
        <div className="kpi"><small>Trống</small><b>{counts.free}</b></div>
        <div className="kpi"><small>Sắp có khách (2h)</small><b>{counts.reserved}</b></div>
        <div className="kpi"><small>Yêu cầu chờ</small><b style={{ color: counts.requests ? "var(--bad)" : undefined }}>{counts.requests}</b></div>
      </div>
      <Tabs value={view} onChange={setView} items={[["floor", "Sơ đồ"], ["today", "Đơn hôm nay"]]} />

      {view === "today" && <TodayOrders onOpen={setOrderId} />}
      {view === "floor" && (
        <>
          <Tabs value={cur} onChange={setArea} items={areas.map((a) => [a, `${a} (${data.tables.filter((t) => t.area === a && t.state !== "free").length}/${data.tables.filter((t) => t.area === a).length})`])} />
          <div className="legend row small" style={{ marginBottom: 8 }}>
            {Object.entries(TABLE_STATE).map(([k, [l]]) => <span key={k} className="row" style={{ gap: 4 }}><i className={`dot st-${k}`} />{l}</span>)}
          </div>
          {arrange && <div className="alert warn small">{moving ? `Chạm ô trống để chuyển bàn ${data.tables.find((t) => t.id === moving)?.code}.` : "Chạm một bàn để chọn, rồi chạm ô trống để chuyển."}</div>}
          {!data && <div className="empty">Đang tải…</div>}
          <div className="floor" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {tables.map((t) => (
              <button key={t.id}
                className={`tile st-${t.state} shape-${t.shape} ${moving === t.id ? "moving" : ""}`}
                style={{ gridColumn: t.pos_x || "auto", gridRow: t.pos_y || "auto" }}
                onClick={() => (arrange ? setMoving(moving === t.id ? null : t.id) : setSel(t.id))}
                aria-label={`Bàn ${t.code}, ${TABLE_STATE[t.state]?.[0]}`}>
                <span className="tile-code">{t.code}</span>
                <span className="tile-sub">{t.order_id ? `${t.guests}/${t.seats} khách` : `${t.seats} ghế`}</span>
                {t.order_id && <span className="tile-sub">{vnd(t.order_total)}</span>}
                {!t.order_id && t.next_rsv_at && <span className="tile-sub">📅 {hm(t.next_rsv_at)} · {t.next_rsv_party}</span>}
                <span className="tile-badges">
                  {t.requests.length > 0 && <span className="pill bad">🔔{t.requests.length}</span>}
                  {t.held_items > 0 && <span className="pill">⏸{t.held_items}</span>}
                  {t.vip && <span className="pill warn">⭐</span>}
                  {(t.next_rsv_occasion && !t.order_id) && <span className="pill info">🎉</span>}
                </span>
              </button>
            ))}
            {cells.map(([x, y]) => (
              <button key={`${x}-${y}`} className="tile empty-cell" style={{ gridColumn: x, gridRow: y }} onClick={() => cellClick(x, y)} aria-label={`Ô trống ${x},${y}`}>
                {moving ? "＋" : ""}
              </button>
            ))}
          </div>
        </>
      )}

      {selected && !arrange && (
        <TableSheet t={selected} mgr={mgr} onClose={() => setSel(null)} onChanged={reload} onOpenOrder={(id) => { setSel(null); setOrderId(id); }} />
      )}
      {orderId && <OrderPanel id={orderId} onClose={() => setOrderId(null)} onChanged={reload} />}
    </>
  );
}

