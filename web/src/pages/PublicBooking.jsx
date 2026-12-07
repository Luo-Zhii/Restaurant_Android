import { useEffect, useState } from "react";
import { api, vnd, today } from "../api.js";
import { OCCASIONS } from "../lib.js";
import { Field } from "../ui.jsx";
import { SlotPicker } from "./Reservations.jsx";
import { VietQrView } from "../components/VietQr.jsx";

export default function PublicBooking() {
  const [info, setInfo] = useState(null);
  const [areas, setAreas] = useState([]);
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ date: today(), party_size: 2, area: "", time: "", guest_name: "", guest_phone: "", guest_email: "", occasion: "", special_requests: "", waitlist: false });
  const [slot, setSlot] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [qrFail, setQrFail] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  useEffect(() => {
    document.title = "Đặt bàn · Bếp Ấm";
    api("/settings").then(setInfo).catch(() => {});
    api(`/reservations/availability?date=${today()}&party_size=2`).then((r) => setAreas(r.areas)).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const r = await api("/reservations", { method: "POST", body: { ...f, party_size: Number(f.party_size), area: f.area || undefined } });
      setDone(r); setStep(3);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  const R = info?.restaurant;
  const C = info?.reservation;
  const when = f.time && new Date(`${f.date}T12:00:00`).toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });

  return (
    <div className="public">
      <div className="public-inner stack">
        <header style={{ textAlign: "center" }}>
          <div style={{ fontSize: "2.6rem" }}>🍲</div>
          <h1>{R?.name || "Bếp Ấm"}</h1>
          {R && <p className="muted small" style={{ margin: "4px 0 0" }}>{R.address} · <a href={`tel:${R.phone}`}>{R.phone}</a></p>}
          {C && <p className="muted small" style={{ margin: "2px 0 0" }}>Mở cửa {C.open}–{C.close} · mỗi lượt giữ bàn {Math.round(C.duration_minutes / 60 * 10) / 10} giờ</p>}
        </header>
        <div className="steps" aria-hidden="true">{[1, 2, 3].map((n) => <span key={n} className={step >= n ? "on" : ""} />)}</div>

        {step === 1 && (
          <div className="card stack">
            <h2>1. Chọn ngày & giờ</h2>
            <div className="grid g3">
              <Field label="Ngày"><input className="input" type="date" min={today()} value={f.date} onChange={(e) => { setF({ ...f, date: e.target.value, time: "" }); }} /></Field>
              <Field label="Số khách">
                <select className="input" value={f.party_size} onChange={(e) => setF({ ...f, party_size: e.target.value, time: "" })}>
                  {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} khách</option>)}
                </select>
              </Field>
              <Field label="Khu vực">
                <select className="input" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value, time: "" })}>
                  <option value="">Bất kỳ</option>
                  {areas.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </Field>
            </div>
            <SlotPicker date={f.date} party={Number(f.party_size)} area={f.area} value={f.time} onChange={(t, s) => { setF({ ...f, time: t }); setSlot(s); }} />
            <label className="check"><input type="checkbox" checked={f.waitlist} onChange={set("waitlist")} /> Nếu kín bàn, cho tôi vào danh sách chờ</label>
            <button className="btn primary" disabled={!f.time} onClick={() => setStep(2)}>Tiếp tục{f.time ? ` · ${f.time}` : ""}</button>
          </div>
        )}

        {step === 2 && (
          <form className="card stack" onSubmit={submit}>
            <h2>2. Thông tin liên hệ</h2>
            <div className="alert ok small" style={{ margin: 0 }}>{f.party_size} khách · {f.time} {when}{slot?.area ? ` · ${slot.area}` : ""}</div>
            {err && <div className="alert">{err}</div>}
            <div className="grid g2">
              <Field label="Họ tên"><input className="input" autoComplete="name" required value={f.guest_name} onChange={set("guest_name")} /></Field>
              <Field label="Số điện thoại"><input className="input" type="tel" inputMode="tel" autoComplete="tel" required pattern="[0-9+ ]{8,15}" value={f.guest_phone} onChange={set("guest_phone")} /></Field>
              <Field label="Email (nhận xác nhận + file lịch)"><input className="input" type="email" autoComplete="email" autoCapitalize="off" value={f.guest_email} onChange={set("guest_email")} /></Field>
              <Field label="Dịp đặc biệt">
                <select className="input" value={f.occasion} onChange={set("occasion")}>
                  <option value="">Không</option>
                  {OCCASIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Yêu cầu thêm"><textarea className="input" value={f.special_requests} onChange={set("special_requests")} placeholder="Dị ứng, ghế trẻ em, trang trí sinh nhật…" /></Field>
            <div className="row">
              <button type="button" className="btn" onClick={() => setStep(1)}>← Quay lại</button>
              <button className="btn primary grow" disabled={busy}>{busy ? "Đang gửi…" : "Xác nhận đặt bàn"}</button>
            </div>
          </form>
        )}

        {step === 3 && done && (
          <div className="card stack" style={{ textAlign: "center" }}>
            <div style={{ fontSize: "2.5rem" }}>{done.status === "waitlist" ? "⏳" : "✅"}</div>
            <h2>{done.status === "waitlist" ? "Đã vào danh sách chờ" : done.status === "pending" ? "Đã giữ chỗ — chờ đặt cọc" : "Đặt bàn thành công"}</h2>
            <div>Mã đặt bàn</div>
            <div className="mono" style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: 1 }}>{done.code}</div>
            <p className="small" style={{ margin: 0 }}>
              {done.party_size} khách · {new Date(done.reserved_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}
              {done.table_code ? ` · bàn ${done.table_code} (${done.table_area})` : ""}
            </p>
            {done.deposit_amount > 0 && !done.deposit_paid && (
              <>
                {!qrFail && <VietQrView path={`/reservations/${done.id}/vietqr?phone=${encodeURIComponent(done.guest_phone || "")}`} onError={() => setQrFail(true)} />}
                {qrFail && (
                  <div className="alert warn small" style={{ margin: 0 }}>
                    Vui lòng chuyển cọc <b>{vnd(done.deposit_amount)}</b>
                    {info?.payment?.account_no ? <> vào {info.payment.bank_name} <b className="mono">{info.payment.account_no}</b> ({info.payment.account_name})</> : ""}, nội dung “{done.code}”. Nhà hàng xác nhận sau khi nhận cọc.
                  </div>
                )}
              </>
            )}
            {done.guest_email && <p className="small muted" style={{ margin: 0 }}>Đã gửi xác nhận kèm file lịch (.ics) tới {done.guest_email}.</p>}
            <button className="btn" onClick={() => { setDone(null); setQrFail(false); setStep(1); setF({ ...f, time: "" }); }}>Đặt thêm bàn khác</button>
          </div>
        )}
      </div>
    </div>
  );
}
