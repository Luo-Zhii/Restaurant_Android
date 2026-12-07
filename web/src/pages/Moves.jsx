import { useState } from "react";
import { api, vnd, num, dt } from "../api.js";
import { Table, Tabs, useLoad } from "../ui.jsx";
import { KIND, KindBadge } from "./Materials.jsx";

export default function Moves() {
  const [kind, setKind] = useState("");
  const [rows] = useLoad(() => api(`/inventory/moves${kind ? `?kind=${kind}` : ""}`), [kind]);
  return (
    <>
      <div className="page-head"><h1>Biến động kho</h1></div>
      <Tabs value={kind} onChange={setKind} items={[["", "Tất cả"], ...Object.entries(KIND).map(([k, [l]]) => [k, l])]} />
      <Table rows={rows} empty="Không có biến động" cols={[
        { key: "created_at", label: "Thời gian", primary: true, render: (x) => dt(x.created_at) },
        { key: "name", label: "NVL", render: (x) => <span className="break">{x.name}</span> },
        { key: "kind", label: "Loại", render: (x) => <KindBadge k={x.kind} /> },
        { key: "qty", label: "SL", num: true, render: (x) => <b style={{ color: x.qty < 0 ? "var(--bad)" : "var(--ok)" }}>{x.qty > 0 ? "+" : ""}{num(x.qty)} {x.unit}</b> },
        { key: "value", label: "Giá trị", num: true, render: (x) => vnd(x.qty * x.unit_cost) },
        { key: "note", label: "Diễn giải", render: (x) => <span className="break small">{x.note}</span> },
        { key: "by_name", label: "Người ghi" },
      ]} />
    </>
  );
}
