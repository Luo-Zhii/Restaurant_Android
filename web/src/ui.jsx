import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

// ===== Toast =====
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const timer = useRef();
  const show = useCallback((msg, bad = false) => {
    setT({ msg, bad });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setT(null), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && <div className={`toast ${t.bad ? "bad" : ""}`} role="status">{t.msg}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Chạy hàm async, báo lỗi bằng toast; trả về [run, busy] */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, okMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      if (okMsg) toast(okMsg);
      return r;
    } catch (e) {
      toast(e.message || "Có lỗi", true);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return [run, busy];
}

/** Tải dữ liệu: [data, reload, {loading, error}] */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await fnRef.current();
      setState({ data, loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, deps);
  return [state.data, reload, state];
}

// ===== Modal (bottom sheet trên mobile) =====
export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn icon ghost" onClick={onClose} aria-label="Đóng">✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

/**
 * Bảng responsive: desktop là bảng, mobile thành thẻ.
 * cols: [{ key, label, render?, num?, primary?, actions? }]
 */
export function Table({ cols, rows, onRow, empty = "Chưa có dữ liệu", rowKey = "id" }) {
  if (!rows) return <div className="empty">Đang tải…</div>;
  if (!rows.length) return <div className="empty">{empty}</div>;
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>{cols.map((c) => <th key={c.key} className={c.num ? "num" : ""}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r[rowKey] ?? i} className={onRow ? "clickable" : ""} onClick={onRow ? () => onRow(r) : undefined}>
              {cols.map((c) => (
                <td
                  key={c.key}
                  data-label={c.label}
                  className={[c.num && "num", c.primary && "primary-cell", c.actions && "actions"].filter(Boolean).join(" ")}
                  onClick={c.actions ? (e) => e.stopPropagation() : undefined}
                >
                  {c.render ? c.render(r) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Tabs({ value, onChange, items }) {
  return (
    <div className="tabs" role="tablist">
      {items.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={value === v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export const STATUS = {
  pending: ["Chờ", "warn"],
  cooking: ["Đang nấu", "info"],
  ready: ["Xong", "ok"],
  done: ["Xong", "ok"],
  served: ["Đã phục vụ", "primary"],
  paid: ["Đã thanh toán", ""],
  cancelled: ["Huỷ", "bad"],
  draft: ["Nháp", "warn"],
  posted: ["Đã ghi sổ", "ok"],
};
export const StatusBadge = ({ s }) => {
  const [label, cls] = STATUS[s] || [s, ""];
  return <span className={`badge ${cls}`}>{label}</span>;
};

// ===== Hộp thoại xác nhận / nhập liệu (thay window.confirm / prompt) =====
const DlgCtx = createContext(null);
export function DialogProvider({ children }) {
  const [d, setD] = useState(null);
  const [val, setVal] = useState("");
  const ask = useCallback((opts) => new Promise((resolve) => { setVal(opts.value ?? ""); setD({ ...opts, resolve }); }), []);
  const api = useRef({
    confirm: (text, o = {}) => ask({ kind: "confirm", text, ...o }),
    prompt: (title, o = {}) => ask({ kind: "prompt", title, ...o }),
  }).current;
  const close = (v) => { d?.resolve(v); setD(null); };
  return (
    <DlgCtx.Provider value={api}>
      {children}
      {d && (
        <Modal
          title={d.title || "Xác nhận"}
          onClose={() => close(d.kind === "prompt" ? null : false)}
          footer={<>
            <button className="btn" onClick={() => close(d.kind === "prompt" ? null : false)}>{d.no || "Thôi"}</button>
            <button className={`btn ${d.danger ? "danger" : "primary"}`}
              disabled={d.kind === "prompt" && d.required !== false && String(val).trim() === ""}
              onClick={() => close(d.kind === "prompt" ? val : true)}>{d.yes || "Đồng ý"}</button>
          </>}
        >
          {d.text && <p style={{ marginTop: 0 }} className="break">{d.text}</p>}
          {d.kind === "prompt" && (
            <form onSubmit={(e) => { e.preventDefault(); close(val); }}>
              <Field label={d.label || ""}>
                {d.multiline
                  ? <textarea className="input" autoFocus value={val} onChange={(e) => setVal(e.target.value)} placeholder={d.placeholder} />
                  : <input className="input" autoFocus type={d.type || "text"} inputMode={d.inputMode} value={val}
                      onChange={(e) => setVal(e.target.value)} placeholder={d.placeholder} />}
              </Field>
            </form>
          )}
        </Modal>
      )}
    </DlgCtx.Provider>
  );
}
/** const dlg = useDialog(); if (await dlg.confirm("Xoá?", {danger:true})) …; const v = await dlg.prompt("Tên", {value}) */
export const useDialog = () => useContext(DlgCtx);

export function Confirm({ text, onYes, onClose, yes = "Đồng ý", danger }) {
  return (
    <Modal
      title="Xác nhận"
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Thôi</button>
        <button className={`btn ${danger ? "danger" : "primary"}`} onClick={() => { onYes(); onClose(); }}>{yes}</button>
      </>}
    >
      <p style={{ margin: 0 }}>{text}</p>
    </Modal>
  );
}
