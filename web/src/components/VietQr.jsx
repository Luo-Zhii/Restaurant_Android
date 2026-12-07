import { useEffect, useState } from "react";
import { api, vnd } from "../api.js";
import { Modal } from "../ui.jsx";

/** Hiện mã VietQR (EMVCo/NAPAS) lấy từ server: GET /api/orders/:id/vietqr hoặc /api/reservations/:id/vietqr */
export function VietQrView({ path, onError }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    setD(null); setErr("");
    api(path).then((r) => alive && setD(r)).catch((e) => { if (!alive) return; setErr(e.message); onError?.(e); });
    return () => { alive = false; };
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="alert warn">Chưa tạo được mã VietQR: {err}</div>;
  if (!d) return <div className="empty">Đang tạo mã…</div>;
  return (
    <div className="qr-card stack" style={{ alignItems: "center", gap: 8 }}>
      <img src={d.png} alt={`Mã VietQR chuyển ${vnd(d.amount)}`} style={{ width: 280, maxWidth: "100%" }} />
      <div style={{ fontSize: "1.6rem", fontWeight: 800 }}>{vnd(d.amount)}</div>
      <div className="small">Nội dung: <b className="mono">{d.content}</b></div>
      <div className="small muted break" style={{ textAlign: "center" }}>
        {d.bank_name} · <span className="mono">{d.account_no}</span><br />{d.account_name}
      </div>
      <p className="small muted" style={{ margin: 0, textAlign: "center" }}>Mở app ngân hàng → Quét QR. Số tiền và nội dung đã điền sẵn.</p>
    </div>
  );
}

export default function VietQrModal({ path, title = "Mã VietQR", onClose }) {
  return (
    <Modal title={title} onClose={onClose} footer={<button className="btn" onClick={onClose}>Đóng</button>}>
      <VietQrView path={path} />
    </Modal>
  );
}
