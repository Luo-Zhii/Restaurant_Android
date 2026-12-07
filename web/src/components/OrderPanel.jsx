import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, openBlob, vnd, dt } from "../api.js";
import { COURSE, COURSES, PAY_METHODS, PAY_METHOD, optText } from "../lib.js";
import { Modal, Field, StatusBadge, Tabs, useAction, useDialog, useLoad } from "../ui.jsx";
import VietQrModal from "./VietQr.jsx";

const ITEM_STATUS = { held: ["Chờ lên món", ""], pending: ["Chờ bếp", "warn"], cooking: ["Đang nấu", "info"], done: ["Xong", "ok"], cancelled: ["Huỷ", "bad"] };

function PayLine({ amount, onPay, busy, label = "Thu" }) {
  const [method, setMethod] = useState("card");
  const [tip, setTip] = useState(0);
  const [amt, setAmt] = useState(amount);
  useEffect(() => setAmt(amount), [amount]);
  return (
    <div className="card" style={{ padding: 12, boxShadow: "none" }}>
      <div className="grid g3">
        <Field label="Số tiền">
          <input className="input" type="number" inputMode="numeric" min="0" value={amt} onChange={(e) => setAmt(e.target.value)} />
        </Field>
        <Field label="Phương thức">
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAY_METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Tip (ngoài hoá đơn)">
          <input className="input" type="number" inputMode="numeric" min="0" value={tip} onChange={(e) => setTip(e.target.value)} />
        </Field>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        {[0, 5, 10].map((p) => (
          <button key={p} className="btn sm" onClick={() => setTip(Math.round((Number(amt) || 0) * p / 100 / 1000) * 1000)}>Tip {p}%</button>
        ))}
        <span className="grow" />
        <button className="btn primary" disabled={busy || !(Number(amt) > 0)} onClick={() => onPay({ amount: Number(amt), method, tip: Number(tip) || 0 })}>
          💳 {label} {vnd(Number(amt) || 0)}{Number(tip) ? ` + tip ${vnd(tip)}` : ""}
        </button>
      </div>
    </div>
  );
}

function Payment({ o, reload, onChanged }) {
  const [mode, setMode] = useState("full");
  const [ways, setWays] = useState(2);
  const [picked, setPicked] = useState([]);
  const [itemsAmount, setItemsAmount] = useState(0);
  const [email, setEmail] = useState("");
  const [qr, setQr] = useState(false);
  const [run, busy] = useAction();

  const depositPending = o.deposit_paid && o.deposit_amount > 0 && !o.payments.some((p) => p.method === "deposit")
    ? Math.min(o.deposit_amount, o.remaining) : 0;
  const due = Math.max(0, o.remaining - depositPending);
  const notReady = o.items.some((i) => !["done", "cancelled"].includes(i.status));
  // Chia đều: chốt số tiền mỗi phần lúc bắt đầu chia; phần đã thu đánh dấu ✓ (không tính lại theo số còn lại)
  const [split, setSplit] = useState(null); // { base, paid:[idx] }
  useEffect(() => { if (mode === "equal") setSplit({ base: due, paid: [] }); }, [mode, ways]); // eslint-disable-line react-hooks/exhaustive-deps
  const parts = useMemo(() => {
    const base = split?.base ?? due;
    const each = Math.floor(base / ways);
    return Array.from({ length: ways }, (_, i) => (i === ways - 1 ? base - each * (ways - 1) : each));
  }, [split, due, ways]);

  useEffect(() => {
    if (mode !== "items" || !picked.length) { setItemsAmount(0); return; }
    api(`/orders/${o.id}/split-preview`, { method: "POST", body: { item_ids: picked } })
      .then((r) => setItemsAmount(Math.min(r.amount, due))).catch(() => setItemsAmount(0));
  }, [mode, picked, o.id, due]);

  const pay = (p, partIdx) => run(async () => {
    const r = await api(`/orders/${o.id}/pay`, { method: "POST", body: { payments: [p], email: email || undefined } });
    setPicked([]);
    if (partIdx !== undefined) setSplit((x) => ({ ...x, paid: [...(x?.paid || []), partIdx] }));
    await reload();
    onChanged?.();
    if (r.closed) return r;
    return r;
  }, "Đã ghi nhận thanh toán");

  return (
    <div className="stack">
      {notReady && <div className="alert warn">Còn món chưa lên hoặc bếp chưa xong — chưa thanh toán được.</div>}
      {depositPending > 0 && <div className="alert ok">Cọc đặt bàn {o.reservation_code}: {vnd(depositPending)} sẽ tự trừ ở lần thu đầu.</div>}
      <div className="row">
        <button className="btn" onClick={() => setQr(true)} disabled={!(o.remaining > 0)}>📱 Mã VietQR {vnd(o.remaining)}</button>
        <span className="small muted grow">Khách quét bằng app ngân hàng; nhận được tiền thì ghi “Chuyển khoản” bên dưới.</span>
      </div>
      {qr && <VietQrModal path={`/orders/${o.id}/vietqr`} title={`VietQR · ${o.code}`} onClose={() => setQr(false)} />}
      <Tabs value={mode} onChange={setMode} items={[["full", "Trả hết"], ["equal", "Chia đều"], ["items", "Chia theo món"]]} />
      {mode === "full" && <PayLine amount={due} busy={busy || notReady} onPay={pay} label="Thu" />}
      {mode === "equal" && (
        <>
          <div className="row">
            <span>Số người</span>
            <button className="btn icon" aria-label="Bớt" onClick={() => setWays(Math.max(2, ways - 1))}>−</button>
            <b style={{ minWidth: 28, textAlign: "center" }}>{ways}</b>
            <button className="btn icon" aria-label="Thêm" onClick={() => setWays(Math.min(20, ways + 1))}>+</button>
            <span className="muted small">mỗi người ~{vnd(parts[0] || 0)}</span>
          </div>
          {parts.map((a, i) => split?.paid.includes(i)
            ? <div key={`${ways}-${i}`} className="alert ok row" style={{ margin: 0 }}><span className="grow">✓ Người {i + 1} đã trả {vnd(a)}</span></div>
            : <PayLine key={`${ways}-${i}`} amount={Math.min(a, due)} busy={busy || notReady} onPay={(p) => pay(p, i)} label={`Người ${i + 1}`} />)}
        </>
      )}
      {mode === "items" && (
        <>
          <div className="stack" style={{ gap: 4 }}>
            {o.items.filter((i) => i.status !== "cancelled").map((i) => (
              <label key={i.id} className="check" style={{ justifyContent: "space-between" }}>
                <span className="row" style={{ flexWrap: "nowrap", minWidth: 0 }}>
                  <input type="checkbox" checked={picked.includes(i.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, i.id] : picked.filter((x) => x !== i.id))} />
                  <span className="break">{i.qty}× {i.name}</span>
                </span>
                <span className="nowrap">{vnd(i.unit_price * i.qty)}</span>
              </label>
            ))}
          </div>
          <p className="small muted" style={{ margin: 0 }}>Số tiền đã gồm phần giảm giá, phí phục vụ và VAT phân bổ theo tỉ lệ.</p>
          <PayLine amount={itemsAmount} busy={busy || notReady || !picked.length} onPay={pay} label="Thu phần đã chọn" />
        </>
      )}
      <Field label="Email nhận hoá đơn (gửi khi trả đủ)" hint={o.customer_email ? `Mặc định: ${o.customer_email}` : undefined}>
        <input className="input" type="email" autoCapitalize="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="khach@email.com" />
      </Field>
    </div>
  );
}

export default function OrderPanel({ id, onClose, onChanged }) {
  const [o, reload] = useLoad(() => api(`/orders/${id}`), [id]);
  const [tab, setTab] = useState("items");
  const [email, setEmail] = useState("");
  const [run, busy] = useAction();
  const dlg = useDialog();
  const nav = useNavigate();
  const done = async () => { await reload(); onChanged?.(); };

  const groups = useMemo(() => {
    if (!o) return [];
    return COURSES.map(([k, l]) => [k, l, o.items.filter((i) => i.course === k)]).filter((g) => g[2].length);
  }, [o]);

  if (!o) return <Modal title="Đơn hàng" onClose={onClose}><div className="empty">Đang tải…</div></Modal>;
  const open = !["paid", "cancelled"].includes(o.status);
  const heldCourses = [...new Set(o.items.filter((i) => i.status === "held").map((i) => i.course))];

  const fire = (course) => run(async () => {
    const r = await api(`/orders/${o.id}/fire`, { method: "POST", body: course ? { course } : {} });
    await done();
    return r;
  }, `Đã lên món ${course ? COURSE[course] : "course tiếp theo"}`);

  const cancelItem = async (i) => {
    if (!(await dlg.confirm(`Huỷ món "${i.name}"? Nếu bếp đã làm, NVL sẽ được hoàn kho.`, { danger: true, yes: "Huỷ món" }))) return;
    run(() => api(`/orders/items/${i.id}`, { method: "PATCH", body: { status: "cancelled" } }).then(done), "Đã huỷ món");
  };

  return (
    <Modal wide title={`${o.table_code || "Mang về"} · ${o.code}`} onClose={onClose} footer={<>
      <button className="btn" onClick={() => run(() => openBlob(`/orders/${o.id}/invoice.pdf`))}>🧾 PDF</button>
      {open && <button className="btn" onClick={() => nav(`/goi-mon?order=${o.id}`)}>➕ Gọi thêm</button>}
      {o.status === "ready" && <button className="btn" disabled={busy} onClick={() => run(() => api(`/orders/${o.id}/status`, { method: "PATCH", body: { status: "served" } }).then(done), "Đã phục vụ")}>Đã phục vụ</button>}
      {open && tab !== "pay" && <button className="btn primary" onClick={() => setTab("pay")}>💳 Thanh toán</button>}
    </>}>
      <div className="stack">
        <div className="row">
          <StatusBadge s={o.status} />
          <span className="small muted">{dt(o.created_at)} · {o.guests} khách{o.waiter_name ? ` · PV: ${o.waiter_name}` : ""}</span>
          {o.customer_vip && <span className="badge warn">⭐ VIP</span>}
          {o.customer_name && <span className="badge primary">👤 {o.customer_name}</span>}
          {o.occasion && <span className="badge info">🎉 {o.occasion}</span>}
          {o.coursed && <span className="badge">Phục vụ theo course</span>}
        </div>
        {o.allergy_alerts?.length > 0 && (
          <div className="alert">⚠️ <b>Dị ứng:</b> khách khai “{o.customer_allergies}”. {o.allergy_alerts.map((a) => `${a.name} (${a.allergens.join(", ")})`).join("; ")}</div>
        )}
        {(o.customer_preferences || o.special_requests || o.note) && (
          <div className="small break">
            {o.customer_preferences && <div>💡 Sở thích: {o.customer_preferences}</div>}
            {o.special_requests && <div>📌 Yêu cầu đặt bàn: {o.special_requests}</div>}
            {o.note && <div>📝 {o.note}</div>}
          </div>
        )}

        <Tabs value={tab} onChange={setTab} items={[["items", `Món (${o.items.filter((i) => i.status !== "cancelled").length})`], ["pay", open ? `Thanh toán · còn ${vnd(o.remaining)}` : "Thanh toán"]]} />

        {tab === "items" && (
          <>
            {heldCourses.length > 0 && open && (
              <div className="row">
                <span className="small muted grow">Đang giữ: {heldCourses.map((c) => COURSE[c]).join(", ")}</span>
                {heldCourses.map((c) => <button key={c} className="btn sm primary" disabled={busy} onClick={() => fire(c)}>🔥 Lên {COURSE[c]}</button>)}
              </div>
            )}
            {groups.map(([k, label, items]) => (
              <div key={k}>
                <div className="nav-group" style={{ padding: 0, margin: "4px 0" }}>{label}</div>
                {items.map((i) => {
                  const [sl, sc] = ITEM_STATUS[i.status] || [i.status, ""];
                  return (
                    <div key={i.id} className="row" style={{ padding: "8px 0", borderTop: "1px dashed var(--border)", opacity: i.status === "held" ? 0.6 : 1, flexWrap: "nowrap" }}>
                      <b className="qty">{i.qty}×</b>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="break" style={{ textDecoration: i.status === "cancelled" ? "line-through" : undefined }}>{i.name}</div>
                        {(i.options?.length > 0 || i.note) && <div className="small muted break">{optText(i.options)}{i.note ? ` · ${i.note}` : ""}</div>}
                      </div>
                      <div className="right">
                        <div className="nowrap">{vnd(i.unit_price * i.qty)}</div>
                        <span className={`badge ${sc}`}>{sl}</span>
                      </div>
                      {open && !["done", "cancelled"].includes(i.status) && (
                        <button className="btn icon ghost" aria-label={`Huỷ ${i.name}`} onClick={() => cancelItem(i)}>✕</button>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </>
        )}

        <div className="card" style={{ background: "var(--surface-2)", boxShadow: "none", padding: 12 }}>
          {[
            ["Tạm tính", o.subtotal],
            o.discount ? [`Giảm${o.promo_code ? ` (${o.promo_code})` : ""}${o.points_used ? ` · ${o.points_used} điểm` : ""}`, -o.discount] : null,
            ["Phí phục vụ", o.service_charge],
            ["VAT", o.vat],
          ].filter(Boolean).map(([l, v]) => (
            <div key={l} className="row small"><span className="grow muted">{l}</span><span>{v < 0 ? "−" : ""}{vnd(Math.abs(v))}</span></div>
          ))}
          <div className="row"><span className="grow"><b>Tổng</b></span><b style={{ fontSize: "1.25rem" }}>{vnd(o.total)}</b></div>
          {o.paid_amount > 0 && <div className="row small"><span className="grow muted">Đã trả</span><span>{vnd(o.paid_amount)}</span></div>}
          {o.tip > 0 && <div className="row small"><span className="grow muted">Tip</span><span>{vnd(o.tip)}</span></div>}
          {open && <div className="row"><span className="grow">Còn lại</span><b style={{ color: "var(--primary)" }}>{vnd(o.remaining)}</b></div>}
          {o.payments?.length > 0 && (
            <div className="small muted" style={{ marginTop: 6 }}>
              {o.payments.map((p) => <div key={p.id}>• {PAY_METHOD[p.method] || p.method} {vnd(p.amount)}{p.tip ? ` + tip ${vnd(p.tip)}` : ""} · {dt(p.created_at)}{p.note ? ` · ${p.note}` : ""}</div>)}
            </div>
          )}
        </div>

        {tab === "pay" && open && <Payment o={o} reload={reload} onChanged={onChanged} />}
        {tab === "pay" && !open && o.status === "paid" && (
          <div className="row">
            <input className="input grow" type="email" autoCapitalize="off" placeholder={o.customer_email || "email nhận hoá đơn"} value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="btn" disabled={busy || !(email || o.customer_email)} onClick={() => run(() => api(`/orders/${o.id}/email-invoice`, { method: "POST", body: { email: email || undefined } }), "Đã gửi hoá đơn")}>✉️ Gửi hoá đơn</button>
          </div>
        )}
      </div>
    </Modal>
  );
}
