import { useState } from "react";
import { api, authUrl } from "../api.js";
import { useAuth, ROLE_LABEL } from "../auth.jsx";
import { Modal, Field, Table, useAction, useDialog, useLoad } from "../ui.jsx";

const ROLES = ["admin", "manager", "kitchen", "staff"];

function Avatar({ url }) {
  const [bad, setBad] = useState(false);
  return url && !bad
    ? <img className="face" src={url} alt="" onError={() => setBad(true)} />
    : <span className="face" style={{ display: "grid", placeItems: "center" }}>👤</span>;
}

/** Đã đăng ký khuôn mặt (embedding) chưa — server v3 trả face_enrolled_at; bản cũ chỉ có face_photo_url */
const faceInfo = (u) => (u.face_enrolled_at
  ? { ok: true, label: `Đã đăng ký ${new Date(u.face_enrolled_at).toLocaleDateString("vi-VN")}`, model: u.face_model }
  : u.face_photo_url ? { ok: false, label: "Mới có ảnh, chưa có vector" } : { ok: false, label: "Chưa đăng ký" });

async function deleteFace(u, run, onChanged) {
  return run(async () => {
    try { await api(`/face/enroll/${u.id}`, { method: "DELETE" }); }
    catch (e) {
      if (e.status !== 404) throw e;
      await api(`/admin/staff/${u.id}/reset-face`, { method: "POST" }); // server cũ chưa có /api/face
    }
    onChanged();
  }, "Đã xoá dữ liệu khuôn mặt — nhân viên cần đăng ký lại trên app");
}

function Card({ u, admin, onClose, onChanged }) {
  const [run] = useAction();
  const [v, setV] = useState(0);
  const dlg = useDialog();
  return (
    <Modal title={`Thẻ nhân viên · ${u.full_name}`} onClose={onClose} footer={<>
      {admin && <button className="btn danger" onClick={async () => await dlg.confirm("Cấp mã QR mới? Thẻ cũ mất hiệu lực ngay.") && run(() => api(`/admin/staff/${u.id}/reset-qr`, { method: "POST" }).then(() => { setV(v + 1); onChanged(); }), "Đã cấp lại QR")}>Cấp lại QR</button>}
      {admin && (u.face_enrolled_at || u.face_photo_url) && <button className="btn" onClick={async () => (await dlg.confirm(`Xoá dữ liệu khuôn mặt của ${u.full_name}? Lần quét sau sẽ phải đăng ký lại.`, { danger: true, yes: "Xoá" })) && deleteFace(u, run, onChanged)}>Xoá dữ liệu mặt</button>}
      <button className="btn primary" onClick={() => window.print()}>🖨 In thẻ</button>
    </>}>
      <div className="qr-card stack" style={{ alignItems: "center" }}>
        {u.face_photo_url && <img src={u.face_photo_url} alt="" className="face" style={{ width: 88, height: 88 }} onError={(e) => { e.currentTarget.style.display = "none"; }} />}
        <h2>{u.full_name}</h2>
        <span className="badge primary">{ROLE_LABEL[u.role]}</span>
        <span className={`badge ${faceInfo(u).ok ? "ok" : "warn"}`}>🙂 {faceInfo(u).label}</span>
        <img key={v} src={`${authUrl(`/admin/staff/${u.id}/qr.png`)}&v=${v}`} alt="Mã QR thẻ nhân viên" />
        <p className="small muted" style={{ margin: 0 }}>Quét QR + khuôn mặt trên app để chấm công / đăng nhập</p>
      </div>
    </Modal>
  );
}

export default function Staff() {
  const { user } = useAuth();
  const admin = user.role === "admin";
  const [rows, reload] = useLoad(() => api("/admin/staff"));
  const [edit, setEdit] = useState(null);
  const [card, setCard] = useState(null);
  const [run, busy] = useAction();
  const dlg = useDialog();
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  return (
    <>
      <div className="page-head">
        <h1>Nhân viên</h1>
        {admin && <button className="btn primary" onClick={() => setEdit({ full_name: "", role: "staff", email: "", phone: "", password: "", active: true })}>+ Thêm nhân viên</button>}
      </div>
      {!admin && <div className="alert warn small">Chỉ quản trị viên được thêm/sửa nhân viên.</div>}
      <Table rows={rows} cols={[
        { key: "full_name", label: "Họ tên", primary: true, render: (u) => (
          <span className="row" style={{ flexWrap: "nowrap" }}>
            <Avatar url={u.face_photo_url} />
            <span className="break">{u.full_name} {!u.active && <span className="badge">Nghỉ</span>}</span>
          </span>) },
        { key: "role", label: "Vai trò", render: (u) => <span className="badge primary">{ROLE_LABEL[u.role]}</span> },
        { key: "email", label: "Email", render: (u) => <span className="small break">{u.email || "—"}</span> },
        { key: "phone", label: "SĐT", render: (u) => u.phone || "—" },
        { key: "face", label: "Khuôn mặt", render: (u) => { const f = faceInfo(u); return <span className={`badge ${f.ok ? "ok" : "warn"}`} title={f.model || ""}>{f.ok ? "✓ " : ""}{f.label}</span>; } },
        { key: "a", label: "", actions: true, render: (u) => <>
          <button className="btn sm" onClick={() => setCard(u)}>🪪 Thẻ QR</button>
          {admin && <button className="btn sm" onClick={() => setEdit({ ...u, password: "" })}>Sửa</button>}
          {admin && (u.face_enrolled_at || u.face_photo_url) && <button className="btn sm danger" onClick={async () => (await dlg.confirm(`Xoá dữ liệu khuôn mặt của ${u.full_name}?`, { danger: true, yes: "Xoá" })) && deleteFace(u, run, reload)}>Xoá mặt</button>}
        </> },
      ]} />
      {card && <Card u={card} admin={admin} onClose={() => setCard(null)} onChanged={reload} />}
      {edit && (
        <Modal title={edit.id ? `Sửa ${edit.full_name}` : "Thêm nhân viên"} onClose={() => setEdit(null)} footer={<>
          <button className="btn" onClick={() => setEdit(null)}>Thôi</button>
          <button className="btn primary" disabled={busy || !edit.full_name?.trim()} onClick={() => run(async () => {
            const body = { ...edit, password: edit.password || undefined };
            const r = await api(edit.id ? `/admin/staff/${edit.id}` : "/admin/staff", { method: edit.id ? "PUT" : "POST", body });
            setEdit(null); reload();
            if (!edit.id) setCard(r);
          }, "Đã lưu")}>Lưu</button>
        </>}>
          <div className="grid g2">
            <Field label="Họ tên"><input className="input" value={edit.full_name} onChange={set("full_name")} /></Field>
            <Field label="Vai trò">
              <select className="input" value={edit.role} onChange={set("role")}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
            </Field>
            <Field label="Email (đăng nhập web)"><input className="input" type="email" autoCapitalize="off" value={edit.email || ""} disabled={!!edit.id} onChange={set("email")} /></Field>
            <Field label="Điện thoại"><input className="input" type="tel" value={edit.phone || ""} onChange={set("phone")} /></Field>
            <Field label={edit.id ? "Mật khẩu mới (bỏ trống = giữ)" : "Mật khẩu"}><input className="input" type="password" autoComplete="new-password" value={edit.password} onChange={set("password")} /></Field>
          </div>
          {edit.id && <label className="check"><input type="checkbox" checked={edit.active} onChange={set("active")} /> Đang làm việc</label>}
        </Modal>
      )}
    </>
  );
}
