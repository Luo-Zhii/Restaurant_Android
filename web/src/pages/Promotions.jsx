import { useState } from "react";
import { api } from "../api.js";
import { Table, useAction, useDialog, useLoad } from "../ui.jsx";

export default function Promotions() {
  const [rows, reload] = useLoad(() => api("/admin/promotions"));
  const [f, setF] = useState({ code: "", percent: 10 });
  const [run, busy] = useAction();
  const dlg = useDialog();
  return (
    <>
      <div className="page-head"><h1>Khuyến mãi</h1></div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ marginBottom: 12 }}>Tạo mã giảm giá</h2>
        <div className="row">
          <input className="input grow" placeholder="MÃ (vd: CUOITUAN)" autoCapitalize="characters" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
          <input className="input" style={{ width: 110 }} type="number" inputMode="numeric" min="1" max="100" value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} aria-label="Phần trăm giảm" />
          <span>%</span>
          <button className="btn primary" disabled={busy || !f.code.trim()} onClick={() => run(() => api("/admin/promotions", { method: "POST", body: f }).then(() => { setF({ code: "", percent: 10 }); reload(); }), "Đã tạo mã")}>Tạo</button>
        </div>
      </div>
      <Table rows={rows} empty="Chưa có mã nào" cols={[
        { key: "code", label: "Mã", primary: true, render: (p) => <span className="mono">{p.code}</span> },
        { key: "percent", label: "Giảm", num: true, render: (p) => `${p.percent}%` },
        { key: "active", label: "Trạng thái", render: (p) => <span className={`badge ${p.active ? "ok" : ""}`}>{p.active ? "Đang dùng" : "Tắt"}</span> },
        { key: "a", label: "", actions: true, render: (p) => <>
          <button className="btn sm" onClick={async () => { const v = await dlg.prompt(`Sửa mã ${p.code}`, { label: "% giảm (1–100)", value: String(p.percent), type: "number", inputMode: "numeric", yes: "Lưu" }); if (v) run(() => api(`/admin/promotions/${p.id}`, { method: "PUT", body: { percent: Number(v) } }).then(reload), "Đã cập nhật"); }}>Sửa %</button>
          <button className="btn sm" onClick={() => run(() => api(`/admin/promotions/${p.id}`, { method: "PUT", body: { active: !p.active } }).then(reload))}>{p.active ? "Tắt" : "Bật"}</button>
        </> },
      ]} />
    </>
  );
}
