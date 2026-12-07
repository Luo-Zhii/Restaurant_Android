import { useState } from "react";
import { api, dt, dOnly, daysAgo, today, num } from "../api.js";
import { Modal, Field, Table, useLoad } from "../ui.jsx";
import { ROLE_LABEL } from "../auth.jsx";

const METHOD = {
  "qr+face": ["QR + khuôn mặt", "ok"],
  "face-only": ["Chỉ khuôn mặt", "info"],
  "qr+liveness": ["QR + người thật", ""],
};
const time = (s) => (s ? new Date(s).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "—");

export default function Attendance() {
  const [from, setFrom] = useState(daysAgo(13));
  const [to, setTo] = useState(today());
  const [userId, setUserId] = useState("");
  const [data] = useLoad(() => api(`/attendance?${new URLSearchParams({ from, to, ...(userId && { user_id: userId }) })}`), [from, to, userId]);
  const [photo, setPhoto] = useState(null);

  return (
    <>
      <div className="page-head"><h1>Chấm công</h1></div>
      <div className="grid g3" style={{ marginBottom: 16 }}>
        <Field label="Từ ngày"><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Đến ngày"><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Nhân viên">
          <select className="input" value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Tất cả</option>
            {data?.summary.map((s) => <option key={s.user_id} value={s.user_id}>{s.full_name}</option>)}
          </select>
        </Field>
      </div>
      <div className="card">
        <h2 style={{ marginBottom: 12 }}>Tổng hợp</h2>
        <Table rowKey="user_id" rows={data?.summary} cols={[
          { key: "full_name", label: "Nhân viên", primary: true },
          { key: "days", label: "Số ca", num: true },
          { key: "hours", label: "Tổng giờ", num: true, render: (s) => <b>{num(s.hours || 0, 1)} h</b> },
        ]} />
      </div>
      <div className="card">
        <h2 style={{ marginBottom: 12 }}>Chi tiết ({data?.rows.length ?? "…"} lượt)</h2>
        <Table rows={data?.rows} empty="Không có lượt chấm công" cols={[
          { key: "full_name", label: "Nhân viên", primary: true, render: (r) => <span>{r.full_name} <span className="small muted">· {ROLE_LABEL[r.role]}</span></span> },
          { key: "work_date", label: "Ngày", render: (r) => dOnly(r.work_date) },
          { key: "in", label: "Vào", render: (r) => time(r.check_in) },
          { key: "out", label: "Ra", render: (r) => r.check_out ? time(r.check_out) : <span className="badge info">Đang làm</span> },
          { key: "hours", label: "Giờ", num: true, render: (r) => num(r.hours, 1) },
          { key: "method", label: "Phương thức", render: (r) => <span className={`badge ${METHOD[r.method]?.[1] || ""}`}>{METHOD[r.method]?.[0] || (r.method || "QR + người thật")}</span> },
          { key: "match", label: "Điểm khớp mặt", num: true, render: (r) => r.match_score != null ? <b style={{ color: r.match_score >= 0.75 ? "var(--ok)" : "var(--bad)" }}>{Math.round(r.match_score * 100)}%</b> : <span className="muted">—</span> },
          { key: "face", label: "Phát hiện mặt", num: true, render: (r) => r.face_score ? `${Math.round(r.face_score * 100)}%` : "—" },
          { key: "photo", label: "Ảnh", actions: true, render: (r) => (r.check_in_photo || r.check_out_photo)
            ? <button className="btn sm" onClick={() => setPhoto(r)}>📷 Xem</button> : <span className="muted small">—</span> },
        ]} />
      </div>
      {photo && (
        <Modal title={`${photo.full_name} · ${dOnly(photo.work_date)}`} onClose={() => setPhoto(null)}>
          <div className="grid g2">
            {[["Vào ca", photo.check_in_photo, photo.check_in], ["Ra ca", photo.check_out_photo, photo.check_out]].map(([l, src, t]) => (
              <figure key={l} style={{ margin: 0 }}>
                {src ? <img src={src} alt={l} style={{ borderRadius: 12, width: "100%" }} /> : <div className="empty">Chưa có ảnh</div>}
                <figcaption className="small muted">{l} · {dt(t)}</figcaption>
              </figure>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
