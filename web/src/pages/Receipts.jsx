import { useState } from "react";
import { api, vnd, num, dt, dOnly } from "../api.js";
import { Modal, Field, Table, Tabs, StatusBadge, useAction, useDialog, useLoad } from "../ui.jsx";

function ReceiptModal({ id, materials, suppliers, onClose, onChanged }) {
  const isNew = !id;
  const [rc, setRc] = useState(isNew ? { supplier_id: "", note: "", lines: [{ material_id: "", qty: "", unit_cost: "" }], status: "draft" } : null);
  const [email, setEmail] = useState("");
  const dlg = useDialog();
  const [run, busy] = useAction();
  useLoad(async () => {
    if (!isNew) {
      const r = await api(`/inventory/receipts/${id}`);
      setRc({ ...r, supplier_id: r.supplier_id ?? "", lines: r.lines.map((l) => ({ material_id: l.material_id, qty: l.qty, unit_cost: l.unit_cost, code: l.code, name: l.name, unit: l.unit })) });
    }
  }, [id]);

  if (!rc) return <Modal title="Phiếu nhập" onClose={onClose}><div className="empty">Đang tải…</div></Modal>;
  const draft = rc.status === "draft";
  const total = rc.lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unit_cost) || 0), 0);
  const setLine = (i, k, v) => setRc({ ...rc, lines: rc.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) });
  const body = (post) => ({
    supplier_id: rc.supplier_id || null, note: rc.note, post,
    lines: rc.lines.filter((l) => l.material_id).map((l) => ({ material_id: Number(l.material_id), qty: Number(l.qty), unit_cost: Number(l.unit_cost) })),
  });
  const save = (post) => run(async () => {
    let rid = id;
    if (isNew) rid = (await api("/inventory/receipts", { method: "POST", body: body(post) })).id;
    else {
      await api(`/inventory/receipts/${id}`, { method: "PUT", body: body(false) });
      if (post) await api(`/inventory/receipts/${id}/post`, { method: "POST" });
    }
    onChanged();
    onClose();
    return rid;
  }, post ? "Đã ghi sổ — tồn kho đã cộng" : "Đã lưu nháp");

  return (
    <Modal wide title={isNew ? "Phiếu nhập mới" : `Phiếu ${rc.code}`} onClose={onClose} footer={draft ? <>
      {!isNew && <button className="btn danger" onClick={async () => await dlg.confirm("Huỷ phiếu nháp này?") && run(() => api(`/inventory/receipts/${id}/cancel`, { method: "POST" }).then(() => { onChanged(); onClose(); }), "Đã huỷ phiếu")}>Huỷ phiếu</button>}
      <button className="btn" disabled={busy} onClick={() => save(false)}>Lưu nháp</button>
      <button className="btn primary" disabled={busy || !rc.lines.some((l) => l.material_id)} onClick={async () => await dlg.confirm("Ghi sổ sẽ cộng tồn và cập nhật giá vốn. Tiếp tục?") && save(true)}>Ghi sổ</button>
    </> : rc.status === "posted" && <>
      <button className="btn" onClick={() => run(() => api(`/inventory/receipts/${id}/paid`, { method: "POST" }).then((r) => { setRc({ ...rc, paid: r.paid }); onChanged(); }), "Đã cập nhật công nợ")}>{rc.paid ? "Đánh dấu chưa trả" : "✓ Đã trả NCC"}</button>
    </>}>
      <div className="stack">
        {!isNew && <div className="row"><StatusBadge s={rc.status} />{rc.status === "posted" && <span className={`badge ${rc.paid ? "ok" : "warn"}`}>{rc.paid ? "Đã trả" : `Công nợ · hạn ${dOnly(rc.due_date)}`}</span>}<span className="small muted">Lập {dt(rc.created_at)} · {rc.created_by_name}</span></div>}
        <div className="grid g2">
          <Field label="Nhà cung cấp">
            <select className="input" value={rc.supplier_id} disabled={!draft} onChange={(e) => setRc({ ...rc, supplier_id: e.target.value })}>
              <option value="">— Không —</option>
              {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Ghi chú"><input className="input" value={rc.note} disabled={!draft} onChange={(e) => setRc({ ...rc, note: e.target.value })} /></Field>
        </div>

        <div className="card-title" style={{ marginBottom: 0 }}><h3>Dòng hàng</h3>{draft && <button className="btn sm" onClick={() => setRc({ ...rc, lines: [...rc.lines, { material_id: "", qty: "", unit_cost: "" }] })}>+ Dòng</button>}</div>
        {draft ? rc.lines.map((l, i) => {
          const m = materials?.find((x) => x.id === Number(l.material_id));
          return (
            <div key={i} className="card" style={{ padding: 12, boxShadow: "none" }}>
              <div className="row">
                <select className="input grow" value={l.material_id} onChange={(e) => {
                  const mm = materials.find((x) => x.id === Number(e.target.value));
                  setRc({ ...rc, lines: rc.lines.map((x, j) => (j === i ? { ...x, material_id: e.target.value, unit_cost: x.unit_cost || mm?.avg_cost || "" } : x)) });
                }}>
                  <option value="">— Chọn NVL —</option>
                  {materials?.map((mm) => <option key={mm.id} value={mm.id}>{mm.code} · {mm.name}</option>)}
                </select>
                <button className="btn icon danger" aria-label="Xoá dòng" onClick={() => setRc({ ...rc, lines: rc.lines.filter((_, j) => j !== i) })}>✕</button>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <Field label={`Số lượng${m ? ` (${m.unit})` : ""}`}><input className="input" type="number" inputMode="decimal" min="0" step="0.001" value={l.qty} onChange={(e) => setLine(i, "qty", e.target.value)} /></Field>
                <Field label="Đơn giá (đ)"><input className="input" type="number" inputMode="numeric" min="0" value={l.unit_cost} onChange={(e) => setLine(i, "unit_cost", e.target.value)} /></Field>
                <div className="grow right"><small className="muted">Thành tiền</small><br /><b>{vnd((Number(l.qty) || 0) * (Number(l.unit_cost) || 0))}</b></div>
              </div>
            </div>
          );
        }) : (
          <Table rowKey="material_id" rows={rc.lines} cols={[
            { key: "name", label: "NVL", primary: true, render: (l) => <span className="break"><span className="mono muted">{l.code}</span> · {l.name}</span> },
            { key: "qty", label: "SL", num: true, render: (l) => `${num(l.qty)} ${l.unit}` },
            { key: "unit_cost", label: "Đơn giá", num: true, render: (l) => vnd(l.unit_cost) },
            { key: "sum", label: "Thành tiền", num: true, render: (l) => vnd(l.qty * l.unit_cost) },
          ]} />
        )}
        <div className="row"><span className="grow">Tổng tiền</span><b style={{ fontSize: "1.25rem" }}>{vnd(total)}</b></div>

        {!isNew && rc.status !== "cancelled" && (
          <div className="card" style={{ background: "var(--surface-2)", boxShadow: "none" }}>
            <h3 style={{ marginBottom: 8 }}>Gửi đơn đặt hàng cho NCC qua email (CSV đính kèm)</h3>
            <div className="row">
              <input className="input grow" type="email" autoCapitalize="off" placeholder={rc.supplier_email || "email NCC"} value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="btn" disabled={busy || !(email || rc.supplier_email)} onClick={() => run(() => api(`/inventory/receipts/${id}/email-supplier`, { method: "POST", body: { email: email || undefined } }), "Đã gửi email cho NCC")}>✉️ Gửi</button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function Receipts() {
  const [status, setStatus] = useState("");
  const [rows, reload] = useLoad(() => api(`/inventory/receipts${status ? `?status=${status}` : ""}`), [status]);
  const [materials] = useLoad(() => api("/inventory/materials"));
  const [suppliers] = useLoad(() => api("/inventory/suppliers"));
  const [open, setOpen] = useState(undefined);

  return (
    <>
      <div className="page-head">
        <h1>Phiếu nhập kho</h1>
        <button className="btn primary" onClick={() => setOpen(null)}>+ Phiếu nhập</button>
      </div>
      <Tabs value={status} onChange={setStatus} items={[["", "Tất cả"], ["draft", "Nháp"], ["posted", "Đã ghi sổ"], ["cancelled", "Đã huỷ"]]} />
      <Table rows={rows} onRow={(r) => setOpen(r.id)} empty="Chưa có phiếu nhập" cols={[
        { key: "code", label: "Số phiếu", primary: true, render: (r) => <span className="mono">{r.code}</span> },
        { key: "created_at", label: "Ngày lập", render: (r) => dt(r.created_at) },
        { key: "supplier_name", label: "NCC", render: (r) => <span className="break">{r.supplier_name || "—"}</span> },
        { key: "line_count", label: "Số dòng", num: true },
        { key: "total", label: "Tổng", num: true, render: (r) => vnd(r.status === "posted" ? r.total : r.lines_total) },
        { key: "status", label: "Trạng thái", render: (r) => <span className="row" style={{ gap: 4, justifyContent: "flex-end" }}><StatusBadge s={r.status} />{r.status === "posted" && <span className={`badge ${r.paid ? "ok" : "warn"}`}>{r.paid ? "Đã trả" : "Nợ"}</span>}</span> },
      ]} />
      {open !== undefined && <ReceiptModal id={open} materials={materials} suppliers={suppliers} onClose={() => setOpen(undefined)} onChanged={reload} />}
    </>
  );
}
