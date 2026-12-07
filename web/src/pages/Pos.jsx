import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, vnd } from "../api.js";
import { COURSES, COURSE, ALLERGENS, allergyHits } from "../lib.js";
import { Modal, Field, useAction, useDialog, useLoad, useToast } from "../ui.jsx";

let keySeq = 1;

function DishModal({ dishId, customerAllergies, onClose, onAdd, onPairing }) {
  const [d] = useLoad(() => api(`/dishes/${dishId}`), [dishId]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [pick, setPick] = useState({}); // group -> [optionId]

  const groups = useMemo(() => {
    const m = new Map();
    for (const o of d?.options || []) {
      if (!m.has(o.group_name)) m.set(o.group_name, { name: o.group_name, required: false, items: [] });
      const g = m.get(o.group_name);
      g.required = g.required || o.required;
      g.items.push(o);
    }
    return [...m.values()];
  }, [d]);
  const chosen = Object.values(pick).flat();
  const missing = groups.filter((g) => g.required && (pick[g.name] || []).length !== 1);
  const unit = (d?.price || 0) + (d?.options || []).filter((o) => chosen.includes(o.id)).reduce((s, o) => s + o.price_delta, 0);
  const hits = allergyHits(d?.allergens, customerAllergies);

  const toggle = (g, o) => {
    const cur = pick[g.name] || [];
    setPick({ ...pick, [g.name]: g.required ? [o.id] : cur.includes(o.id) ? cur.filter((x) => x !== o.id) : [...cur, o.id] });
  };

  if (!d) return <Modal title="Món" onClose={onClose}><div className="empty">Đang tải…</div></Modal>;
  return (
    <Modal title={d.name} onClose={onClose} footer={<>
      <div className="row" style={{ flex: "1 1 auto" }}>
        <button className="btn icon" aria-label="Bớt" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
        <b style={{ minWidth: 28, textAlign: "center" }}>{qty}</b>
        <button className="btn icon" aria-label="Thêm" onClick={() => setQty(Math.min(50, qty + 1))}>+</button>
      </div>
      <button className="btn primary" disabled={!!missing.length || d.sold_out} onClick={() => {
        onAdd({ dish: d, qty, note, options: chosen, optionObjs: d.options.filter((o) => chosen.includes(o.id)), unit });
        onClose();
      }}>Thêm {vnd(unit * qty)}</button>
    </>}>
      <div className="stack">
        {d.image_url && <img src={d.image_url} alt="" style={{ borderRadius: 12, maxHeight: 200, objectFit: "cover", width: "100%" }} />}
        <div className="row">
          <span className="badge">{COURSE[d.course]}</span>
          {d.is_signature && <span className="badge primary">★ Signature</span>}
          {d.allergens?.map((a) => <span key={a} className={`badge ${hits.includes(a) ? "bad" : ""}`}>{a}</span>)}
        </div>
        {hits.length > 0 && <div className="alert">⚠️ Khách dị ứng: {hits.join(", ")}. Xác nhận lại với khách trước khi gọi.</div>}
        {d.description && <p className="muted small" style={{ margin: 0 }}>{d.description}</p>}
        {groups.map((g) => (
          <fieldset key={g.name} style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ fontWeight: 600, marginBottom: 6 }}>{g.name} {g.required ? <span className="badge warn">Bắt buộc chọn 1</span> : <span className="small muted">(tuỳ chọn)</span>}</legend>
            <div className="chips">
              {g.items.map((o) => (
                <button key={o.id} type="button" className={`chip ${(pick[g.name] || []).includes(o.id) ? "on" : ""}`} onClick={() => toggle(g, o)}>
                  {o.name}{o.price_delta ? ` +${vnd(o.price_delta)}` : ""}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        <Field label="Ghi chú cho bếp"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ít cay, không hành…" /></Field>
        {d.pairing && (
          <div className="card row" style={{ padding: 12, boxShadow: "none", background: "var(--surface-2)" }}>
            <span className="grow">🍷 Gợi ý kết hợp: <b>{d.pairing.name}</b> · {vnd(d.pairing.price)}</span>
            <button className="btn sm" onClick={() => onPairing(d.pairing.id)}>+ Thêm</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Cart({ cart, setCart, total, submit, busy, existing, table }) {
  if (!cart.length) return <div className="empty small">Chưa chọn món. Chạm món bên trái để thêm.</div>;
  return (
    <div className="stack">
      {COURSES.map(([k, l]) => {
        const items = cart.filter((c) => c.dish.course === k);
        if (!items.length) return null;
        return (
          <div key={k}>
            <div className="nav-group" style={{ padding: 0, margin: "2px 0" }}>{l}</div>
            {items.map((c) => (
              <div key={c.key} className="row" style={{ flexWrap: "nowrap", padding: "6px 0", borderTop: "1px dashed var(--border)" }}>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="break"><b>{c.qty}×</b> {c.dish.name}</div>
                  {(c.optionObjs.length > 0 || c.note) && <div className="small muted break">{c.optionObjs.map((o) => o.name).join(" · ")}{c.note ? ` · ${c.note}` : ""}</div>}
                  <div className="small">{vnd(c.unit * c.qty)}</div>
                </div>
                <button className="btn icon sm" aria-label="Bớt" onClick={() => setCart(cart.flatMap((x) => (x.key !== c.key ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : [])))}>−</button>
                <button className="btn icon sm" aria-label="Thêm" onClick={() => setCart(cart.map((x) => (x.key === c.key ? { ...x, qty: x.qty + 1 } : x)))}>+</button>
              </div>
            ))}
          </div>
        );
      })}
      <div className="row"><span className="grow">Tạm tính (chưa phí/VAT)</span><b>{vnd(total)}</b></div>
      <button className="btn primary" disabled={busy || !table} onClick={submit}>{existing ? "➕ Gửi thêm vào đơn" : "🔥 Gửi bếp"}</button>
      {!table && <div className="small muted">Chọn bàn trước khi gửi.</div>}
    </div>
  );
}

export default function Pos() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const dlg = useDialog();
  const [floor] = useLoad(() => api("/floor"));
  const [dishes] = useLoad(() => api("/dishes"));
  const [tableId, setTableId] = useState(params.get("table") ? Number(params.get("table")) : null);
  const [orderId, setOrderId] = useState(params.get("order") ? Number(params.get("order")) : null);
  const [order, setOrder] = useState(null);
  const [guests, setGuests] = useState(2);
  const [coursed, setCoursed] = useState(true);
  const [note, setNote] = useState("");
  const [customer, setCustomer] = useState(null);
  const [cq, setCq] = useState("");
  const [found, setFound] = useState([]);
  const [course, setCourse] = useState("");
  const [q, setQ] = useState("");
  const [sigOnly, setSigOnly] = useState(false);
  const [exclude, setExclude] = useState([]);
  const [cart, setCart] = useState([]);
  const [open, setOpen] = useState(null);
  const [sheet, setSheet] = useState(false);
  const [run, busy] = useAction();

  // Đơn có sẵn (gọi thêm): từ ?order= hoặc bàn đang có đơn mở
  useEffect(() => {
    const t = floor?.tables.find((x) => x.id === tableId);
    const oid = orderId || t?.order_id || null;
    if (!oid) { setOrder(null); return; }
    api(`/orders/${oid}`).then((o) => { setOrder(o); if (!tableId && o.table_id) setTableId(o.table_id); }).catch(() => setOrder(null));
  }, [orderId, tableId, floor]);

  useEffect(() => {
    if (cq.trim().length < 2) { setFound([]); return; }
    const h = setTimeout(() => api(`/admin/customers/lookup?q=${encodeURIComponent(cq)}`).then(setFound).catch(() => setFound([])), 300);
    return () => clearTimeout(h);
  }, [cq]);

  const allergies = order?.customer_allergies || customer?.allergies || "";
  const list = useMemo(() => {
    const words = q.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").split(/\s+/).filter(Boolean);
    return (dishes || []).filter((d) => {
      if (course && d.course !== course) return false;
      if (sigOnly && !d.is_signature) return false;
      if (exclude.length && (d.allergens || []).some((a) => exclude.includes(a))) return false;
      const hay = `${d.name} ${d.description}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");
      return words.every((w) => hay.includes(w));
    });
  }, [dishes, course, q, sigOnly, exclude]);

  const total = cart.reduce((s, c) => s + c.unit * c.qty, 0);
  const count = cart.reduce((s, c) => s + c.qty, 0);
  const table = floor?.tables.find((t) => t.id === tableId);

  const add = (item) => {
    setCart((c) => {
      const same = c.find((x) => x.dish.id === item.dish.id && x.note === item.note && x.options.join() === item.options.join());
      return same ? c.map((x) => (x === same ? { ...x, qty: x.qty + item.qty } : x)) : [...c, { ...item, key: keySeq++ }];
    });
    toast(`Đã thêm ${item.qty}× ${item.dish.name}`);
  };

  const submit = () => run(async () => {
    const items = cart.map((c) => ({ dish_id: c.dish.id, qty: c.qty, note: c.note, options: c.options }));
    const hits = cart.filter((c) => allergyHits(c.dish.allergens, allergies).length);
    if (hits.length && !(await dlg.confirm(`Có món chứa chất khách dị ứng: ${hits.map((c) => c.dish.name).join(", ")}. Vẫn gửi bếp?`, { danger: true, yes: "Vẫn gửi" }))) return;
    const o = order
      ? await api(`/orders/${order.id}/items`, { method: "POST", body: { items } })
      : await api("/orders", { method: "POST", body: { table_id: tableId, guests, coursed, note, customer_id: customer?.id, items } });
    setCart([]); setSheet(false);
    toast(`${order ? "Đã gửi thêm vào" : "Đã tạo"} đơn ${o.code}${o.items.some((i) => i.status === "held") ? " · các course sau đang giữ" : ""}`);
    nav("/so-do");
  });

  const cartProps = { cart, setCart, total, submit, busy, existing: !!order, table: tableId };

  return (
    <>
      <div className="page-head">
        <h1>{order ? `Gọi thêm · ${order.code}` : "Gọi món"}</h1>
      </div>
      <div className="pos">
        <div className="stack" style={{ minWidth: 0 }}>
          <div className="card stack">
            <div className="grid g3">
              <Field label="Bàn">
                <select className="input" value={tableId || ""} disabled={!!orderId} onChange={(e) => { setTableId(Number(e.target.value) || null); setOrderId(null); }}>
                  <option value="">— Chọn bàn —</option>
                  {floor?.areas.map((a) => (
                    <optgroup key={a} label={a}>
                      {floor.tables.filter((t) => t.area === a).map((t) => (
                        <option key={t.id} value={t.id}>{t.code} · {t.seats} ghế{t.order_id ? " · đang có đơn" : t.next_rsv_at ? " · có đặt" : ""}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
              {!order && <Field label="Số khách">
                <input className="input" type="number" inputMode="numeric" min="1" max="30" value={guests} onChange={(e) => setGuests(e.target.value)} />
              </Field>}
              {!order && <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" checked={coursed} onChange={(e) => setCoursed(e.target.checked)} /> Phục vụ theo course</label>}
            </div>
            {order && <div className="alert ok small" style={{ margin: 0 }}>Bàn {order.table_code} đang có đơn {order.code} ({order.guests} khách) — món mới sẽ gửi thêm vào đơn này.</div>}
            {!order && (
              <div className="stack" style={{ gap: 6 }}>
                {!customer ? (
                  <>
                    <input className="input" type="search" inputMode="search" placeholder="Tìm khách quen (tên / SĐT)…" value={cq} onChange={(e) => setCq(e.target.value)} />
                    {found.map((c) => (
                      <button key={c.id} className="btn" style={{ justifyContent: "flex-start", height: "auto", padding: "8px 12px", whiteSpace: "normal", textAlign: "left" }}
                        onClick={() => { setCustomer(c); setCq(""); setFound([]); }}>
                        {c.vip ? "⭐ " : ""}<b>{c.full_name}</b>&nbsp;<span className="muted small">{c.phone} · {c.visits} lần đến{c.allergies ? ` · ⚠️ ${c.allergies}` : ""}</span>
                      </button>
                    ))}
                  </>
                ) : (
                  <div className="card" style={{ padding: 12, boxShadow: "none", background: "var(--surface-2)" }}>
                    <div className="row"><b className="grow">{customer.vip ? "⭐ " : ""}{customer.full_name}</b>
                      <button className="btn sm" onClick={() => setCustomer(null)}>Bỏ</button></div>
                    <div className="small muted">{customer.phone} · {customer.visits} lần đến · {customer.points} điểm</div>
                    {customer.allergies && <div className="small" style={{ color: "var(--bad)" }}>⚠️ Dị ứng: {customer.allergies}</div>}
                    {customer.preferences && <div className="small">💡 {customer.preferences}</div>}
                    {customer.staff_note && <div className="small">📝 {customer.staff_note}</div>}
                  </div>
                )}
                <input className="input" placeholder="Ghi chú đơn (tuỳ chọn)" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            )}
            {order?.customer_allergies && <div className="alert small" style={{ margin: 0 }}>⚠️ Khách dị ứng: {order.customer_allergies}</div>}
          </div>

          <div className="tabs" role="tablist">
            <button className={course === "" ? "on" : ""} onClick={() => setCourse("")}>Tất cả</button>
            {COURSES.map(([k, l]) => <button key={k} className={course === k ? "on" : ""} onClick={() => setCourse(k)}>{l}</button>)}
          </div>
          <div className="row">
            <input className="input grow" type="search" inputMode="search" placeholder="Tìm món…" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className={`chip ${sigOnly ? "on" : ""}`} onClick={() => setSigOnly(!sigOnly)}>★ Signature</button>
          </div>
          <details>
            <summary className="small muted" style={{ cursor: "pointer", minHeight: 32 }}>Ẩn món chứa chất dị ứng {exclude.length ? `(${exclude.length})` : ""}</summary>
            <div className="chips" style={{ marginTop: 6 }}>
              {ALLERGENS.map((a) => (
                <button key={a} className={`chip bad ${exclude.includes(a) ? "on" : ""}`} onClick={() => setExclude(exclude.includes(a) ? exclude.filter((x) => x !== a) : [...exclude, a])}>{a}</button>
              ))}
            </div>
          </details>
          {!dishes && <div className="empty">Đang tải…</div>}
          <div className="menu-grid">
            {list.map((d) => {
              const hits = allergyHits(d.allergens, allergies);
              return (
                <button key={d.id} className={`mitem ${d.sold_out ? "off" : ""} ${hits.length ? "warnal" : ""}`} disabled={d.sold_out} onClick={() => setOpen(d.id)}>
                  <div className="ph">{d.image_url ? <img src={d.image_url} alt="" loading="lazy" /> : "🍽"}</div>
                  <div className="bd">
                    <span className="nm">{d.is_signature ? "★ " : ""}{d.name}</span>
                    <span className="small"><b>{vnd(d.price)}</b> <span className="muted">· {COURSE[d.course]}</span></span>
                    {d.sold_out && <span className="badge bad">Hết</span>}
                    {hits.length > 0 && <span className="badge bad">⚠️ {hits.join(", ")}</span>}
                  </div>
                </button>
              );
            })}
          </div>
          {dishes && !list.length && <div className="empty">Không có món phù hợp</div>}
        </div>
        <aside className="pos-cart pos-cart-desk card">
          <h2 style={{ marginBottom: 8 }}>Món đã chọn {count ? `(${count})` : ""}</h2>
          <Cart {...cartProps} />
        </aside>
      </div>

      <div className="cart-bar">
        <button className="btn primary" style={{ width: "100%" }} onClick={() => setSheet(true)} disabled={!count}>
          🧺 {count ? `${count} món · ${vnd(total)} — Xem & gửi` : "Chưa chọn món"}
        </button>
      </div>
      <div style={{ height: 72 }} className="pos-spacer" />

      {sheet && <Modal title={`Món đã chọn (${count})${table ? ` · bàn ${table.code}` : ""}`} onClose={() => setSheet(false)}><Cart {...cartProps} /></Modal>}
      {open && <DishModal key={open} dishId={open} customerAllergies={allergies} onClose={() => setOpen(null)} onAdd={add} onPairing={(id) => setOpen(id)} />}
    </>
  );
}
