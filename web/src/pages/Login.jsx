import { useState } from "react";
import { useAuth } from "../auth.jsx";

const DEMO = [
  ["quanly@bepam.vn", "Quản lý"],
  ["bep@bepam.vn", "Bếp"],
  ["phucvu@bepam.vn", "Phục vụ"],
  ["admin@bepam.vn", "Admin"],
];

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try { await login(email, password); } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 16 }}>
      <form className="card stack" style={{ width: "100%", maxWidth: 400 }} onSubmit={submit}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: "3rem" }}>🍲</div>
          <h1>Bếp Ấm</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>Màn bếp · Thu ngân · Kho · Quản lý</p>
        </div>
        {err && <div className="alert">{err}</div>}
        <label className="field"><span>Email</span>
          <input className="input" type="email" autoComplete="username" autoCapitalize="off" enterKeyHint="next"
            value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field"><span>Mật khẩu</span>
          <input className="input" type="password" autoComplete="current-password" enterKeyHint="go"
            value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button className="btn primary" disabled={busy}>{busy ? "Đang vào…" : "Đăng nhập"}</button>
        <div>
          <p className="small muted" style={{ margin: "0 0 6px" }}>Tài khoản demo (mật khẩu 123456):</p>
          <div className="row">
            {DEMO.map(([e, l]) => (
              <button type="button" key={e} className="btn sm" onClick={() => { setEmail(e); setPassword("123456"); }}>{l}</button>
            ))}
          </div>
        </div>
      </form>
    </div>
  );
}
