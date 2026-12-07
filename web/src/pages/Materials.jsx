import { useState } from "react";
import { api, vnd, num, dt } from "../api.js";
import { useAuth, isManager } from "../auth.jsx";
import { Modal, Field, Table, useAction, useLoad } from "../ui.jsx";

export const KIND = {
  receipt: ["Nhập", "ok"],
  issue_order: ["Xuất bếp", "info"],
  adjust: ["Điều chỉnh", "warn"],
  stocktake: ["Kiểm kê", "warn"],
  waste: ["Huỷ", "bad"],
  reverse: ["Hoàn kho", "primary"],
};
export const KindBadge = ({ k }) => <span className={`badge ${KIND[k]?.[1] || ""}`}>{KIND[k]?.[0] || k}</span>;

function Ledger({ id, mgr, onClose, onEdit, onChanged }) {
  const [d, reload] = useLoad(() => api(`/inventory/materials/${id}/ledger`), [id]);
  const [waste, setWaste] = useState({ qty: "", reason: "" });
  const [run, busy] = useAction();
  const m = d?.material;
  return (
    <Modal wide title={m ? `${m.code} · ${m.name}` : "Sổ chi tiết"} onClose={onClose}
      footer={mgr && m && <button className="btn" onClick={() => onEdit(m)}>Sửa thông tin NVL</button>}>
      {!d ? <div className="empty">Đang tải…</div> : (
        <div className="stack">
          <div className="kpis">
            <div className="kpi"><small>Tồn sổ</small><b>{num(m.stock)} {m.unit}</b></div>
            <div className="kpi"><small>Mức tối thiểu</small><b>{num(m.min_stock)} {m.unit}</b></div>
            <div className="kpi"><small>Giá vốn BQ</small><b>{vnd(m.avg_cost)}</b></div>
            <div className="kpi"><small>Giá trị tồn</small><b>{vnd(Math.max(0, m.stock) * m.avg_cost)}</b></div>
          </div>
          {d.dishes.length > 0 && <div className="small muted break">Dùng cho: {d.dishes.map((x) => `${x.name} (${num(x.qty)})`).join(", ")}</div>}
          <div className="card" style={{ background: "var(--surface-2)", boxShadow: "none" }}>
            <h3 style={{ marginBottom: 8 }}>Ghi huỷ (hư hỏng, hết hạn…)</h3>
            <div className="row">
              <input className="input" style={{ width: 120 }} type="number" inputMode="decimal" min="0" step="0.001" placeholder={`SL (${m.unit})`}
                value={waste.qty} onChange={(e) => setWaste({ ...waste, qty: e.target.value })} />
              <input className="input grow" placeholder="Lý do" value={waste.reason} onChange={(e) => setWaste({ ...waste, reason: e.target.value })} />
              <button className="btn danger" disabled={busy || !(Number(waste.qty) > 0)}
                onClick={() => run(() => api(`/inventory/materials/${id}/waste`, { method: "POST", body: waste }).then(() => { setWaste({ qty: "", reason: "" }); reload(); onChanged(); }), "Đã ghi huỷ")}>Ghi huỷ</button>
            </div>
          </div>
          <h3>Sổ chi tiết (300 dòng gần nhất)</h3>
          <Table rows={d.moves} cols={[
            { key: "created_at", label: "Thời gian", primary: true, render: (x) => dt(x.created_at) },
            { key: "kind", label: "Loại", render: (x) => <KindBadge k={x.kind} /> },
            { key: "note", label: "Diễn giải", render: (x) => <span className="break small">{x.note}</span> },
            { key: "qty", label: "SL", num: true, render: (x) => <b style={{ color: x.qty < 0 ? "var(--bad)" : "var(--ok)" }}>{x.qty > 0 ? "+" : ""}{num(x.qty)}</b> },
            { key: "balance", label: "Tồn sau", num: true, render: (x) => num(x.balance) },
            { key: "by_name", label: "Người ghi" },
          ]} />
        </div>
      )}
    </Modal>
  );
}

function MaterialForm({ m, suppliers, onClose, onSaved }) {
  const isNew = !m.id;
  const [f, setF] = useState({ code: "", name: "", unit: "kg", min_stock: 0, avg_cost: 0, active: true, ...m, supplier_id: m.supplier_id ?? "" });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return (
    <Modal title={isNew ? "Thêm NVL" : `Sửa ${m.code}`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Thôi</button>
      <button className="btn primary" disabled={busy} onClick={() => run(async () => {
        const body = { ...f, supplier_id: f.supplier_id || null };
        await api(isNew ? "/inventory/materials" : `/inventory/materials/${m.id}`, { method: isNew ? "POST" : "PUT", body });
        onSaved();
      }, "Đã lưu NVL")}>Lưu</button>
    </>}>
      <div className="grid g2">
        <Field label="Mã"><input className="input" value={f.code} disabled={!isNew} autoCapitalize="characters" onChange={set("code")} /></Field>
        <Field label="Tên"><input className="input" value={f.name} onChange={set("name")} /></Field>
        <Field label="Đơn vị tính"><input className="input" value={f.unit} onChange={set("unit")} /></Field>
        <Field label="Mức tồn tối thiểu"><input className="input" type="number" inputMode="decimal" step="0.001" value={f.min_stock} onChange={set("min_stock")} /></Field>
        {isNew && <Field label="Giá vốn ban đầu (đ)"><input className="input" type="number" inputMode="numeric" value={f.avg_cost} onChange={set("avg_cost")} /></Field>}
        <Field label="NCC mặc định">
          <select className="input" value={f.supplier_id} onChange={set("supplier_id")}>
            <option value="">— Không —</option>
            {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
      </div>
      {!isNew && <label className="check"><input type="checkbox" checked={f.active} onChange={set("active")} /> Đang sử dụng</label>}
    </Modal>
  );
}

export default function Materials() {
  const { user } = useAuth();
  const mgr = isManager(user);
  const [q, setQ] = useState("");
  const [low, setLow] = useState(false);
  const [rows, reload] = useLoad(() => api(`/inventory/materials?${new URLSearchParams({ ...(q && { q }), ...(low && { low: "1" }) })}`), [q, low]);
  const [suppliers] = useLoad(() => api("/inventory/suppliers"));
  const [open, setOpen] = useState(null);
  const [edit, setEdit] = useState(null);

  const total = rows?.reduce((s, m) => s + Math.max(0, m.stock_value || 0), 0) || 0;
  const lowCount = rows?.filter((m) => m.low && m.active).length || 0;

  return (
    <>
      <div className="page-head">
        <h1>Tồn kho nguyên vật liệu</h1>
        {mgr && <button className="btn primary" onClick={() => setEdit({})}>+ Thêm NVL</button>}
      </div>
      <div className="kpis" style={{ marginBottom: 16 }}>
        <div className="kpi"><small>Số mã đang hiển thị</small><b>{rows?.length ?? "…"}</b></div>
        <div className="kpi"><small>Dưới mức tối thiểu</small><b style={{ color: lowCount ? "var(--bad)" : undefined }}>{lowCount}</b></div>
        <div className="kpi"><small>Giá trị tồn</small><b>{vnd(total)}</b></div>
        <div className="kpi"><small>Cách tính giá</small><b style={{ fontSize: "1rem" }}>Bình quân gia quyền</b></div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input grow" type="search" inputMode="search" placeholder="Tìm mã hoặc tên NVL…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Chỉ NVL sắp hết</label>
      </div>
      <Table rows={rows} onRow={(m) => setOpen(m.id)} cols={[
        { key: "name", label: "NVL", primary: true, render: (m) => <span className="break"><span className="mono muted">{m.code}</span> · {m.name} {!m.active && <span className="badge">Ngưng</span>}</span> },
        { key: "stock", label: "Tồn", num: true, render: (m) => <b style={{ color: m.stock < 0 ? "var(--bad)" : undefined }}>{num(m.stock)} {m.unit}</b> },
        { key: "min_stock", label: "Tối thiểu", num: true, render: (m) => `${num(m.min_stock)} ${m.unit}` },
        { key: "state", label: "Tình trạng", render: (m) => (m.stock < 0 ? <span className="badge bad">Âm — cần kiểm kê</span> : m.low ? <span className="badge bad">Dưới mức</span> : <span className="badge ok">Đủ</span>) },
        { key: "avg_cost", label: "Giá vốn BQ", num: true, render: (m) => vnd(m.avg_cost) },
        { key: "stock_value", label: "Giá trị", num: true, render: (m) => vnd(Math.max(0, m.stock_value)) },
        { key: "supplier_name", label: "NCC", render: (m) => <span className="small">{m.supplier_name || "—"}</span> },
      ]} />
      {open && <Ledger id={open} mgr={mgr} onClose={() => setOpen(null)} onEdit={(m) => { setOpen(null); setEdit(m); }} onChanged={reload} />}
      {edit && <MaterialForm m={edit} suppliers={suppliers} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </>
  );
}
