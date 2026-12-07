import { useState } from "react";
import { api, vnd } from "../api.js";
import { Modal, Field, Table, useAction, useDialog, useLoad } from "../ui.jsx";

const EMPTY = { name: "", phone: "", email: "", address: "", payment_term_days: 0 };

export default function Suppliers() {
  const [rows, reload] = useLoad(() => api("/inventory/suppliers"));
  const [edit, setEdit] = useState(null);
  const [run, busy] = useAction();
  const dlg = useDialog();
  const debt = rows?.reduce((s, r) => s + r.debt, 0) || 0;
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.value });

  return (
    <>
      <div className="page-head">
        <h1>Nhà cung cấp</h1>
        <button className="btn primary" onClick={() => setEdit({ ...EMPTY })}>+ Thêm NCC</button>
      </div>
      <div className="kpis" style={{ marginBottom: 16 }}>
        <div className="kpi"><small>Số NCC</small><b>{rows?.length ?? "…"}</b></div>
        <div className="kpi"><small>Tổng công nợ</small><b style={{ color: debt ? "var(--warn)" : undefined }}>{vnd(debt)}</b></div>
      </div>
      <Table rows={rows} onRow={(r) => setEdit(r)} cols={[
        { key: "name", label: "Tên", primary: true, render: (r) => <span className="break">{r.name}</span> },
        { key: "phone", label: "Điện thoại", render: (r) => r.phone ? <a href={`tel:${r.phone}`} onClick={(e) => e.stopPropagation()}>{r.phone}</a> : "—" },
        { key: "email", label: "Email", render: (r) => <span className="break small">{r.email || "—"}</span> },
        { key: "payment_term_days", label: "Hạn TT", num: true, render: (r) => `${r.payment_term_days} ngày` },
        { key: "debt", label: "Công nợ", num: true, render: (r) => <b style={{ color: r.debt ? "var(--warn)" : undefined }}>{vnd(r.debt)}</b> },
      ]} />
      {edit && (
        <Modal title={edit.id ? `Sửa ${edit.name}` : "Thêm nhà cung cấp"} onClose={() => setEdit(null)} footer={<>
          {edit.id && <button className="btn danger" onClick={async () => await dlg.confirm(`Xoá ${edit.name}?`) && run(() => api(`/inventory/suppliers/${edit.id}`, { method: "DELETE" }).then(() => { setEdit(null); reload(); }), "Đã xoá")}>Xoá</button>}
          <button className="btn" onClick={() => setEdit(null)}>Thôi</button>
          <button className="btn primary" disabled={busy || !edit.name?.trim()} onClick={() => run(() => api(edit.id ? `/inventory/suppliers/${edit.id}` : "/inventory/suppliers", { method: edit.id ? "PUT" : "POST", body: edit }).then(() => { setEdit(null); reload(); }), "Đã lưu")}>Lưu</button>
        </>}>
          <div className="grid g2">
            <Field label="Tên NCC"><input className="input" value={edit.name} onChange={set("name")} /></Field>
            <Field label="Điện thoại"><input className="input" type="tel" value={edit.phone || ""} onChange={set("phone")} /></Field>
            <Field label="Email"><input className="input" type="email" autoCapitalize="off" value={edit.email || ""} onChange={set("email")} /></Field>
            <Field label="Hạn thanh toán (ngày)"><input className="input" type="number" inputMode="numeric" min="0" value={edit.payment_term_days} onChange={set("payment_term_days")} /></Field>
          </div>
          <div style={{ marginTop: 12 }}><Field label="Địa chỉ"><input className="input" value={edit.address || ""} onChange={set("address")} /></Field></div>
        </Modal>
      )}
    </>
  );
}
