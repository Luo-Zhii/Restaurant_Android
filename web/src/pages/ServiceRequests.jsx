import { useEffect, useState } from "react";
import { api, dt } from "../api.js";
import { getSocket, ding } from "../socket.js";
import { REQUEST_KIND, hm } from "../lib.js";
import { Table, Tabs, useAction, useLoad } from "../ui.jsx";

const ago = (s) => { const m = Math.floor((Date.now() - new Date(s).getTime()) / 60000); return m < 1 ? "vừa xong" : `${m} phút trước`; };

export default function ServiceRequests() {
  const [status, setStatus] = useState("open");
  const [rows, reload] = useLoad(() => api(`/service-requests?status=${status}`), [status]);
  const [run, busy] = useAction();

  useEffect(() => {
    const s = getSocket();
    const onReq = () => { ding(); reload(); };
    const r = () => reload();
    s.on("service:request", onReq); s.on("service:done", r);
    const t = setInterval(r, 30000);
    return () => { s.off("service:request", onReq); s.off("service:done", r); clearInterval(t); };
  }, [reload]);

  return (
    <>
      <div className="page-head"><h1>Yêu cầu phục vụ</h1></div>
      <Tabs value={status} onChange={setStatus} items={[["open", `Đang chờ${status === "open" && rows ? ` (${rows.length})` : ""}`], ["done", "Đã xử lý"]]} />
      {status === "open" && rows?.length > 0 && (
        <div className="grid g3" style={{ marginBottom: 12 }}>
          {rows.map((r) => (
            <div key={r.id} className="card" style={{ borderLeft: `5px solid ${r.kind === "bill" ? "var(--bad)" : "var(--warn)"}` }}>
              <div className="row">
                <span style={{ fontSize: "1.8rem" }}>{REQUEST_KIND[r.kind]?.[0]}</span>
                <div className="grow">
                  <b style={{ fontSize: "1.2rem" }}>Bàn {r.table_code}</b> <span className="small muted">· {r.area}</span>
                  <div>{REQUEST_KIND[r.kind]?.[1]}{r.note ? `: ${r.note}` : ""}</div>
                  <div className="small muted">{ago(r.created_at)} ({hm(r.created_at)})</div>
                </div>
              </div>
              <button className="btn primary" style={{ width: "100%", marginTop: 8 }} disabled={busy}
                onClick={() => run(() => api(`/service-requests/${r.id}`, { method: "PATCH" }).then(reload), `Đã xử lý bàn ${r.table_code}`)}>✓ Đã xử lý</button>
            </div>
          ))}
        </div>
      )}
      {status === "open" && rows?.length === 0 && <div className="empty">🎉 Không có yêu cầu nào đang chờ</div>}
      {status === "done" && (
        <Table rows={rows} empty="Chưa có yêu cầu đã xử lý" cols={[
          { key: "table_code", label: "Bàn", primary: true, render: (r) => `${REQUEST_KIND[r.kind]?.[0] || ""} Bàn ${r.table_code} · ${r.area}` },
          { key: "kind", label: "Yêu cầu", render: (r) => `${REQUEST_KIND[r.kind]?.[1] || r.kind}${r.note ? `: ${r.note}` : ""}` },
          { key: "created_at", label: "Lúc gọi", render: (r) => dt(r.created_at) },
          { key: "wait", label: "Chờ", num: true, render: (r) => r.handled_at ? `${Math.max(0, Math.round((new Date(r.handled_at) - new Date(r.created_at)) / 60000))} phút` : "—" },
          { key: "handled_by_name", label: "Người xử lý", render: (r) => r.handled_by_name || "Tự đóng khi thanh toán" },
        ]} />
      )}
    </>
  );
}
