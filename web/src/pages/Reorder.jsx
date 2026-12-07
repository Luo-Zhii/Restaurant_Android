import { useNavigate } from "react-router-dom";
import { api, vnd, num } from "../api.js";
import { Table, useAction, useLoad } from "../ui.jsx";

export default function Reorder() {
  const [rows] = useLoad(() => api("/inventory/reorder"));
  const [run, busy] = useAction();
  const nav = useNavigate();
  const need = rows?.filter((r) => r.suggest_qty > 0) || [];
  const cost = need.reduce((s, r) => s + r.suggest_qty * r.avg_cost, 0);

  return (
    <>
      <div className="page-head">
        <h1>Gợi ý đặt hàng</h1>
        <button className="btn primary" disabled={busy || !need.length}
          onClick={() => run(async () => { await api("/inventory/reorder/draft", { method: "POST" }); nav("/phieu-nhap"); }, "Đã tạo phiếu nhập nháp theo từng NCC")}>
          Tạo phiếu nháp ({need.length} mã)
        </button>
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <p style={{ margin: 0 }} className="small">
          Tiêu hao/ngày = trung bình NVL xuất cho bếp trong 14 ngày gần nhất. Gợi ý đặt = đủ dùng <b>7 ngày</b> + mức tối thiểu − tồn hiện tại.
          Ước tính chi phí: <b>{vnd(cost)}</b>.
        </p>
      </div>
      <Table rows={rows} cols={[
        { key: "name", label: "NVL", primary: true, render: (r) => <span className="break"><span className="mono muted">{r.code}</span> · {r.name}</span> },
        { key: "stock", label: "Tồn", num: true, render: (r) => <b style={{ color: r.stock <= r.min_stock ? "var(--bad)" : undefined }}>{num(r.stock)} {r.unit}</b> },
        { key: "per_day", label: "Tiêu hao/ngày", num: true, render: (r) => `${num(r.per_day)} ${r.unit}` },
        { key: "days_left", label: "Còn dùng", num: true, render: (r) => r.days_left == null ? "—" : <span className={`badge ${r.days_left < 2 ? "bad" : r.days_left < 5 ? "warn" : "ok"}`}>{num(r.days_left, 1)} ngày</span> },
        { key: "suggest_qty", label: "Nên đặt", num: true, render: (r) => r.suggest_qty > 0 ? <b>{num(r.suggest_qty)} {r.unit}</b> : <span className="muted">—</span> },
        { key: "cost", label: "Ước tính", num: true, render: (r) => r.suggest_qty > 0 ? vnd(r.suggest_qty * r.avg_cost) : "" },
        { key: "supplier_name", label: "NCC", render: (r) => <span className="small">{r.supplier_name || "—"}</span> },
      ]} />
    </>
  );
}
