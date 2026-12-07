import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, ComposedChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, vnd, dt, daysAgo, today } from "../api.js";
import { useAuth } from "../auth.jsx";
import { Field, Table, Tabs, useAction, useLoad } from "../ui.jsx";
import { STATION } from "../lib.js";

const PIE = ["#c2410c", "#2563eb", "#16a34a", "#a855f7", "#eab308", "#0891b2"];
const short = (n) => (Math.abs(n) >= 1e7 ? `${Math.round(n / 1e6)}tr` : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}tr` : Math.abs(n) >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const label = (p, period) => {
  const d = new Date(p);
  if (period === "month") return `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`;
  return `${d.getDate()}/${d.getMonth() + 1}`;
};
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text)" } };
const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false };

export default function Stats() {
  const { user } = useAuth();
  const [period, setPeriod] = useState("day");
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(today());
  const [s] = useLoad(() => api(`/admin/stats?${new URLSearchParams({ period, from, to })}`), [period, from, to]);
  const [mail, reloadMail] = useLoad(() => api("/admin/mail-log"));
  const [email, setEmail] = useState(user.email || "");
  const [run, busy] = useAction();

  const t = s?.totals;
  const margin = t && t.revenue ? Math.round((t.gross_profit / t.revenue) * 100) : 0;
  const series = s?.series.map((x) => ({ ...x, name: label(x.period, period), profit: x.revenue - x.cogs })) || [];

  return (
    <>
      <div className="page-head"><h1>Thống kê</h1></div>
      <div className="grid g3" style={{ marginBottom: 12 }}>
        <Field label="Từ ngày"><input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Đến ngày"><input className="input" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
        <div className="row" style={{ alignItems: "flex-end" }}>
          {[[6, "7 ngày"], [29, "30 ngày"], [89, "90 ngày"]].map(([n, l]) => (
            <button key={n} className="btn sm" onClick={() => { setFrom(daysAgo(n)); setTo(today()); }}>{l}</button>
          ))}
        </div>
      </div>
      <Tabs value={period} onChange={setPeriod} items={[["day", "Theo ngày"], ["week", "Theo tuần"], ["month", "Theo tháng"]]} />

      {!s ? <div className="empty">Đang tải…</div> : (
        <>
          <div className="kpis" style={{ marginBottom: 16 }}>
            <div className="kpi"><small>Doanh thu</small><b>{vnd(t.revenue)}</b></div>
            <div className="kpi"><small>Số đơn · TB/đơn</small><b>{t.orders} · {short(t.avg_order)}</b></div>
            <div className="kpi"><small>Giá vốn NVL</small><b>{vnd(t.cogs)}</b></div>
            <div className="kpi"><small>Lãi gộp ({margin}%)</small><b style={{ color: "var(--ok)" }}>{vnd(t.gross_profit)}</b></div>
            <div className="kpi"><small>Khách thành viên</small><b>{t.customers}</b></div>
            <div className="kpi"><small>Giá trị tồn kho</small><b>{vnd(s.stock.stock_value)}</b></div>
            <div className="kpi"><small>NVL dưới mức</small><b style={{ color: s.stock.low_count ? "var(--bad)" : undefined }}>{s.stock.low_count}</b></div>
            <div className="kpi"><small>Hàng huỷ</small><b style={{ color: s.waste ? "var(--warn)" : undefined }}>{vnd(s.waste)}</b></div>
            <div className="kpi"><small>Lượt khách (covers)</small><b>{t.covers}</b></div>
            <div className="kpi"><small>Chi tiêu / khách</small><b>{vnd(t.per_cover)}</b></div>
            <div className="kpi"><small>Tip nhân viên</small><b>{vnd(t.tips)}</b></div>
            <div className="kpi"><small>Phí PV · VAT</small><b style={{ fontSize: "1rem" }}>{short(t.service_charge)} · {short(t.vat)}</b></div>
            <div className="kpi"><small>NPS ({s.feedback?.responses || 0} đánh giá)</small><b style={{ color: (s.feedback?.nps ?? 0) >= 50 ? "var(--ok)" : "var(--warn)" }}>{s.feedback?.nps ?? "–"}</b></div>
            <div className="kpi"><small>Đặt bàn · hoàn tất</small><b>{s.reservations?.total ?? 0} · {s.reservations?.completed ?? 0}</b></div>
            <div className="kpi"><small>Tỉ lệ không đến</small><b style={{ color: (s.reservations?.no_show_rate || 0) > 10 ? "var(--bad)" : undefined }}>{s.reservations?.no_show_rate ?? 0}%</b></div>
            <div className="kpi"><small>Huỷ đặt bàn</small><b>{s.reservations?.cancelled ?? 0}</b></div>
          </div>

          <div className="card">
            <div className="card-title"><h2>Doanh thu, giá vốn & lãi gộp</h2></div>
            <div className="chart-box">
              <ResponsiveContainer>
                <ComposedChart data={series} margin={{ top: 4, right: 4, left: -4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" {...axis} minTickGap={16} />
                  <YAxis {...axis} tickFormatter={short} width={56} />
                  <Tooltip {...tip} formatter={(v) => vnd(v)} />
                  <Legend wrapperStyle={{ fontSize: 13 }} />
                  <Bar dataKey="revenue" name="Doanh thu" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="cogs" name="Giá vốn" fill="var(--muted)" radius={[4, 4, 0, 0]} />
                  <Line dataKey="profit" name="Lãi gộp" stroke="var(--ok)" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid g2" style={{ marginTop: 16 }}>
            <div className="card">
              <h2 style={{ marginBottom: 12 }}>Top món bán chạy</h2>
              <Table rowKey="name" rows={s.top} cols={[
                { key: "name", label: "Món", primary: true, render: (x, i) => <span className="break">{x.name}</span> },
                { key: "qty", label: "Số suất", num: true },
                { key: "revenue", label: "Doanh thu", num: true, render: (x) => vnd(x.revenue) },
              ]} />
            </div>
            <div className="card">
              <h2 style={{ marginBottom: 12 }}>Doanh thu theo danh mục</h2>
              <div className="chart-box">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={s.byCategory} dataKey="revenue" nameKey="category" innerRadius="45%" outerRadius="75%" paddingAngle={2}>
                      {s.byCategory.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}
                    </Pie>
                    <Tooltip {...tip} formatter={(v) => vnd(v)} />
                    <Legend wrapperStyle={{ fontSize: 13 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h2 style={{ marginBottom: 12 }}>Thời gian ra món trung bình theo trạm</h2>
            <Table rowKey="station" rows={s.byStation || []} empty="Chưa có món hoàn tất" cols={[
              { key: "station", label: "Trạm", primary: true, render: (x) => STATION[x.station] || x.station },
              { key: "items", label: "Số món", num: true },
              { key: "avg_minutes", label: "TB (phút)", num: true, render: (x) => <b style={{ color: x.avg_minutes > 25 ? "var(--bad)" : x.avg_minutes > 15 ? "var(--warn)" : "var(--ok)" }}>{x.avg_minutes ?? "–"}</b> },
            ]} />
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h2 style={{ marginBottom: 12 }}>Số đơn theo giờ (giờ cao điểm)</h2>
            <div className="chart-box" style={{ height: 220 }}>
              <ResponsiveContainer>
                <BarChart data={s.byHour.map((h) => ({ ...h, name: `${h.hour}h` }))} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" {...axis} />
                  <YAxis {...axis} allowDecimals={false} width={40} />
                  <Tooltip {...tip} />
                  <Bar dataKey="orders" name="Số đơn" fill="var(--info)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <h2 style={{ marginBottom: 12 }}>Gửi báo cáo ngày qua email</h2>
        <div className="row">
          <input className="input grow" type="email" autoCapitalize="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email nhận" />
          <button className="btn primary" disabled={busy || !email} onClick={() => run(async () => {
            const r = await api("/admin/stats/email", { method: "POST", body: { email, date: to } });
            reloadMail();
            if (!r.ok) throw new Error(r.error || "Gửi thất bại");
            return r;
          }, "Đã gửi báo cáo (doanh thu + NVL sắp hết, CSV đính kèm)")}>✉️ Gửi báo cáo {to}</button>
        </div>
        <h3 style={{ margin: "16px 0 8px" }}>Nhật ký email</h3>
        <Table rows={mail} empty="Chưa gửi email nào" cols={[
          { key: "subject", label: "Tiêu đề", primary: true, render: (m) => <span className="break">{m.subject}</span> },
          { key: "to_email", label: "Gửi tới", render: (m) => <span className="small break">{m.to_email}</span> },
          { key: "kind", label: "Loại", render: (m) => <span className="badge">{m.kind}</span> },
          { key: "ok", label: "Kết quả", render: (m) => <span className={`badge ${m.ok ? "ok" : "bad"}`} title={m.error || ""}>{m.ok ? "OK" : "Lỗi"}</span> },
          { key: "created_at", label: "Lúc", render: (m) => dt(m.created_at) },
        ]} />
      </div>
    </>
  );
}
