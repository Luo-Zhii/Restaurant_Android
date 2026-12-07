import { useMemo, useState } from "react";
import { api, vnd, num, dt } from "../api.js";
import { useAuth, isManager } from "../auth.jsx";
import { Modal, Field, Table, StatusBadge, useAction, useDialog, useLoad } from "../ui.jsx";

function StocktakeModal({ id, mgr, onClose, onChanged }) {
  const [st, reload] = useLoad(() => api(`/inventory/stocktakes/${id}`), [id]);
  const [counts, setCounts] = useState({});
  const [q, setQ] = useState("");
  const [onlyTodo, setOnlyTodo] = useState(false);
  const dlg = useDialog();
  const [run, busy] = useAction();

  const lines = useMemo(() => {
    if (!st) return [];
    const k = q.trim().toLowerCase();
    return st.lines.filter((l) => (!k || `${l.code} ${l.name}`.toLowerCase().includes(k)) && (!onlyTodo || (counts[l.material_id]?.counted ?? l.counted_qty) == null));
  }, [st, q, onlyTodo, counts]);

  if (!st) return <Modal title="Kiểm kê" onClose={onClose}><div className="empty">Đang tải…</div></Modal>;
  const draft = st.status === "draft";
  const val = (l) => counts[l.material_id]?.counted ?? (l.counted_qty ?? "");
  const dirty = Object.keys(counts).length > 0;
  const counted = st.lines.filter((l) => val(l) !== "" && val(l) !== null).length;
  const diffValue = st.lines.reduce((s, l) => (val(l) === "" ? s : s + (Number(val(l)) - l.system_qty) * l.avg_cost), 0);

  const saveCounts = () => run(async () => {
    const body = { lines: Object.entries(counts).map(([material_id, c]) => ({ material_id: Number(material_id), counted_qty: c.counted === "" ? null : c.counted, reason: c.reason })) };
    await api(`/inventory/stocktakes/${id}/counts`, { method: "PUT", body });
    setCounts({});
    await reload();
    onChanged();
  }, "Đã lưu số đếm");

  return (
    <Modal wide title={`Kiểm kê ${st.code}`} onClose={onClose} footer={draft && <>
      {mgr && <button className="btn danger" onClick={async () => await dlg.confirm("Xoá phiếu kiểm kê nháp?") && run(() => api(`/inventory/stocktakes/${id}`, { method: "DELETE" }).then(() => { onChanged(); onClose(); }), "Đã xoá phiếu")}>Xoá</button>}
      <button className="btn" disabled={busy || !dirty} onClick={saveCounts}>💾 Lưu số đếm</button>
      {mgr && <button className="btn primary" disabled={busy || dirty || counted < st.lines.length}
        title={counted < st.lines.length ? "Còn NVL chưa đếm" : ""}
        onClick={async () => await dlg.confirm("Ghi sổ: chênh lệch sẽ thành dòng điều chỉnh tồn. Tiếp tục?") && run(() => api(`/inventory/stocktakes/${id}/post`, { method: "POST" }).then((r) => { reload(); onChanged(); return r; }), "Đã ghi sổ kiểm kê")}>Ghi sổ</button>}
    </>}>
      <div className="stack">
        <div className="row"><StatusBadge s={st.status} /><span className="small muted">Lập {dt(st.created_at)}{st.note ? ` · ${st.note}` : ""}</span></div>
        <div className="kpis">
          <div className="kpi"><small>Đã đếm</small><b>{counted}/{st.lines.length}</b></div>
          <div className="kpi"><small>Chênh lệch (giá trị)</small><b style={{ color: diffValue < 0 ? "var(--bad)" : diffValue > 0 ? "var(--ok)" : undefined }}>{vnd(diffValue)}</b></div>
        </div>
        {draft && <div className="alert warn small">Đếm thực tế rồi nhập vào ô số. Tồn sổ là số tại lúc lập phiếu. Nhớ bấm “Lưu số đếm”.</div>}
        <div className="row">
          <input className="input grow" type="search" inputMode="search" placeholder="Tìm NVL…" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="check"><input type="checkbox" checked={onlyTodo} onChange={(e) => setOnlyTodo(e.target.checked)} /> Chỉ mã chưa đếm</label>
        </div>
        {lines.map((l) => {
          const v = val(l);
          const diff = v === "" || v === null ? null : Number(v) - l.system_qty;
          return (
            <div key={l.material_id} className="card" style={{ padding: 12, boxShadow: "none" }}>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 128px", gap: 12, alignItems: "start" }}>
                <div style={{ minWidth: 0 }}>
                  <b className="break">{l.name}</b>
                  <div className="small muted"><span className="mono">{l.code}</span> · Tồn sổ: <b>{num(l.system_qty)} {l.unit}</b></div>
                  {diff !== null && Math.abs(diff) > 1e-6 && (
                    <div className="small" style={{ color: diff < 0 ? "var(--bad)" : "var(--ok)" }}>Lệch {diff > 0 ? "+" : ""}{num(diff)} {l.unit} · {vnd(diff * l.avg_cost)}</div>
                  )}
                  {diff !== null && Math.abs(diff) <= 1e-6 && <div className="small" style={{ color: "var(--ok)" }}>✓ Khớp</div>}
                </div>
                <div>
                  <input className="input big" type="number" inputMode="decimal" min="0" step="0.001" aria-label={`Số đếm ${l.name}`} disabled={!draft}
                    value={v ?? ""} placeholder="—"
                    onChange={(e) => setCounts({ ...counts, [l.material_id]: { ...counts[l.material_id], counted: e.target.value } })} />
                  {draft && <button className="btn sm ghost" style={{ width: "100%" }} onClick={() => setCounts({ ...counts, [l.material_id]: { ...counts[l.material_id], counted: String(Math.max(0, l.system_qty)) } })}>= tồn sổ</button>}
                </div>
              </div>
              {draft && diff !== null && Math.abs(diff) > 1e-6 && (
                <input className="input" style={{ marginTop: 8 }} placeholder="Lý do lệch (tuỳ chọn)" value={counts[l.material_id]?.reason ?? l.reason ?? ""}
                  onChange={(e) => setCounts({ ...counts, [l.material_id]: { counted: v, ...counts[l.material_id], reason: e.target.value } })} />
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

export default function Stocktakes() {
  const { user } = useAuth();
  const mgr = isManager(user);
  const [rows, reload] = useLoad(() => api("/inventory/stocktakes"));
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  const [note, setNote] = useState("");
  const [run, busy] = useAction();

  return (
    <>
      <div className="page-head">
        <h1>Kiểm kê kho</h1>
        {mgr && <button className="btn primary" onClick={() => setCreating(true)}>+ Phiếu kiểm kê</button>}
      </div>
      <Table rows={rows} onRow={(r) => setOpen(r.id)} empty="Chưa có phiếu kiểm kê" cols={[
        { key: "code", label: "Số phiếu", primary: true, render: (r) => <span className="mono">{r.code}</span> },
        { key: "created_at", label: "Ngày lập", render: (r) => dt(r.created_at) },
        { key: "progress", label: "Đã đếm", num: true, render: (r) => `${r.counted}/${r.line_count}` },
        { key: "diffs", label: "Mã lệch", num: true },
        { key: "status", label: "Trạng thái", render: (r) => <StatusBadge s={r.status} /> },
        { key: "created_by_name", label: "Người lập" },
      ]} />
      {open && <StocktakeModal id={open} mgr={mgr} onClose={() => setOpen(null)} onChanged={reload} />}
      {creating && (
        <Modal title="Lập phiếu kiểm kê" onClose={() => setCreating(false)} footer={<>
          <button className="btn" onClick={() => setCreating(false)}>Thôi</button>
          <button className="btn primary" disabled={busy} onClick={() => run(async () => {
            const r = await api("/inventory/stocktakes", { method: "POST", body: { note } });
            setCreating(false); setNote(""); reload(); setOpen(r.id);
          }, "Đã lập phiếu — chụp tồn sổ hiện tại")}>Lập phiếu</button>
        </>}>
          <p className="muted" style={{ marginTop: 0 }}>Hệ thống chụp tồn sổ sách của mọi NVL đang dùng. Nhân viên bếp nhập số đếm thực tế trên điện thoại, quản lý ghi sổ.</p>
          <Field label="Ghi chú"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Kiểm kê cuối tuần" /></Field>
        </Modal>
      )}
    </>
  );
}
