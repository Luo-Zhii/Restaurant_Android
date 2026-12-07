import { useState } from "react";
import { api, dt, daysAgo, today } from "../api.js";
import { Field, Tabs, useLoad } from "../ui.jsx";

const Stars = ({ n }) => <span className="stars" aria-label={`${n}/5`}>{"★".repeat(n)}<span style={{ color: "var(--border)" }}>{"★".repeat(5 - n)}</span></span>;
const npsClass = (n) => (n >= 9 ? "ok" : n >= 7 ? "warn" : "bad");
const npsLabel = (n) => (n >= 9 ? "Ủng hộ" : n >= 7 ? "Trung lập" : "Phàn nàn");

export default function Feedback() {
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(today());
  const [filter, setFilter] = useState("all");
  const [data] = useLoad(() => api(`/feedback?from=${from}&to=${to}`), [from, to]);
  const s = data?.summary;
  const rows = (data?.rows || []).filter((r) => filter === "all" || (filter === "bad" ? r.nps <= 6 : filter === "good" ? r.nps >= 9 : r.nps >= 7 && r.nps <= 8));

  return (
    <>
      <div className="page-head"><h1>Đánh giá trải nghiệm</h1></div>
      <div className="grid g2" style={{ marginBottom: 12 }}>
        <Field label="Từ ngày"><input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Đến ngày"><input className="input" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      {!s ? <div className="empty">Đang tải…</div> : (
        <>
          <div className="kpis" style={{ marginBottom: 16 }}>
            <div className="kpi"><small>NPS (−100…100)</small><b style={{ color: s.nps >= 50 ? "var(--ok)" : s.nps >= 0 ? "var(--warn)" : "var(--bad)" }}>{s.nps}</b></div>
            <div className="kpi"><small>Món ăn</small><b>{s.food ?? "–"} / 5</b></div>
            <div className="kpi"><small>Phục vụ</small><b>{s.service ?? "–"} / 5</b></div>
            <div className="kpi"><small>Không gian</small><b>{s.ambience ?? "–"} / 5</b></div>
          </div>
          <p className="small muted" style={{ marginTop: 0 }}>{s.responses} lượt đánh giá. NPS = % khách chấm 9–10 trừ % khách chấm 0–6.</p>
          <Tabs value={filter} onChange={setFilter} items={[["all", "Tất cả"], ["good", "Ủng hộ (9–10)"], ["mid", "Trung lập (7–8)"], ["bad", "Phàn nàn (0–6)"]]} />
          {!rows.length && <div className="empty">Không có đánh giá</div>}
          <div className="grid g2">
            {rows.map((r) => (
              <div key={r.id} className="card">
                <div className="row">
                  <b className="grow">{r.full_name || "Khách vãng lai"}</b>
                  <span className={`badge ${npsClass(r.nps)}`}>{r.nps}/10 · {npsLabel(r.nps)}</span>
                </div>
                <div className="small muted">{r.code} · {dt(r.created_at)}</div>
                <div className="grid g3 small" style={{ margin: "8px 0", gap: 4 }}>
                  <span>Món <Stars n={r.food} /></span><span>Phục vụ <Stars n={r.service} /></span><span>Không gian <Stars n={r.ambience} /></span>
                </div>
                {r.comment && <p className="break" style={{ margin: 0 }}>“{r.comment}”</p>}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
