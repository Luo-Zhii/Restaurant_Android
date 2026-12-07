import { useEffect, useState } from "react";
import { api, vnd } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Field, useAction, useLoad } from "../ui.jsx";

function Section({ title, keyName, fields, value, admin, hint }) {
  const [f, setF] = useState(value);
  const [run, busy] = useAction();
  useEffect(() => setF(value), [value]);
  const dirty = JSON.stringify(f) !== JSON.stringify(value);
  return (
    <div className="card">
      <div className="card-title"><h2>{title}</h2>
        {admin && <button className="btn primary sm" disabled={busy || !dirty} onClick={() => run(async () => {
          const body = Object.fromEntries(fields.map(([k, , type]) => [k, type === "number" ? Number(f[k]) : f[k]]));
          const r = await api(`/settings/${keyName}`, { method: "PUT", body });
          setF(r);
        }, "Đã lưu cài đặt")}>Lưu</button>}
      </div>
      {hint && <p className="small muted" style={{ marginTop: 0 }}>{hint}</p>}
      <div className="grid g3">
        {fields.map(([k, label, type = "text", extra]) => (
          <Field key={k} label={label} hint={extra?.(f[k])}>
            <input className="input" type={type} inputMode={type === "number" ? "decimal" : undefined} disabled={!admin}
              value={f?.[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
          </Field>
        ))}
      </div>
    </div>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const admin = user.role === "admin";
  const [s] = useLoad(() => api("/settings"));
  if (!s) return <div className="empty">Đang tải…</div>;
  const b = s.billing;
  const example = 1000000, svc = Math.round(example * b.service_charge_pct / 100), vat = Math.round((example + svc) * b.vat_pct / 100);
  return (
    <>
      <div className="page-head"><h1>Cài đặt nhà hàng</h1></div>
      {!admin && <div className="alert warn small">Chỉ quản trị viên được sửa cài đặt.</div>}
      <Section title="Thông tin nhà hàng" keyName="restaurant" admin={admin} value={s.restaurant}
        hint="Hiện trên trang đặt bàn công khai, email xác nhận và hoá đơn."
        fields={[["name", "Tên nhà hàng"], ["address", "Địa chỉ"], ["phone", "Điện thoại", "tel"], ["email", "Email", "email"]]} />
      <Section title="Hoá đơn" keyName="billing" admin={admin} value={s.billing}
        hint={`Ví dụ món 1.000.000 đ → phí phục vụ ${vnd(svc)} + VAT ${vnd(vat)} (VAT tính trên cả phí phục vụ) = ${vnd(example + svc + vat)}.`}
        fields={[["service_charge_pct", "Phí phục vụ (%)", "number"], ["vat_pct", "VAT (%)", "number"]]} />
      <Section title="Đặt bàn" keyName="reservation" admin={admin} value={s.reservation}
        hint="Khung giờ trống được tính theo giờ mở cửa, bước khung giờ và thời lượng giữ bàn."
        fields={[
          ["open", "Giờ mở cửa", "time"], ["close", "Giờ đóng cửa", "time"], ["last_seating", "Nhận khách muộn nhất", "time"],
          ["slot_minutes", "Bước khung giờ (phút)", "number"], ["duration_minutes", "Thời lượng 1 lượt bàn (phút)", "number"],
          ["hold_minutes", "Giữ bàn khi khách trễ (phút)", "number"],
          ["deposit_min_party", "Cọc từ nhóm (khách)", "number"], ["deposit_per_guest", "Cọc mỗi khách (đ)", "number", (v) => vnd(v)],
        ]} />
      <Section title="Tài khoản nhận VietQR" keyName="payment" admin={admin}
        value={s.payment || { bank_bin: "", bank_name: "", account_no: "", account_name: "" }}
        hint={s.payment ? "Mã VietQR trên hoá đơn và tiền cọc chuyển thẳng vào tài khoản này (chuẩn EMVCo/NAPAS). Tên tài khoản viết HOA không dấu."
          : "Server hiện chưa có mục cài đặt payment (cần bản server v3)."}
        fields={[["bank_bin", "Mã BIN ngân hàng", "text", () => "VD Vietcombank 970436, Techcombank 970407, MB 970422"], ["bank_name", "Tên ngân hàng"], ["account_no", "Số tài khoản"], ["account_name", "Tên chủ tài khoản"]]} />
      <div className="card">
        <h2 style={{ marginBottom: 8 }}>Trang đặt bàn công khai</h2>
        <p className="small" style={{ margin: 0 }}>Gửi link cho khách hoặc gắn lên website/Facebook: <a href="/dat-ban" target="_blank" rel="noreferrer">{window.location.origin}/dat-ban</a></p>
        <p className="small" style={{ margin: "8px 0 0" }}>Máy chấm công (mở trên máy tính bảng ở quầy, “Thêm vào màn hình chính” để cài như app): <a href="/may-cham-cong" target="_blank" rel="noreferrer">{window.location.origin}/may-cham-cong</a></p>
      </div>
    </>
  );
}
