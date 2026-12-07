import { useEffect, useRef, useState } from "react";
import { api, vnd } from "../api.js";

export const MANAGER_SUGGESTIONS = [
  "Doanh thu hôm nay thế nào?",
  "Món bán chạy tuần này?",
  "NVL nào sắp hết?",
  "Tối nay có những đặt bàn nào?",
  "NPS gần đây ra sao?",
];

// Định dạng tối giản cho câu trả lời: xuống dòng, **đậm**, gạch đầu dòng
function Rich({ text }) {
  return (
    <>
      {String(text).split("\n").map((line, i) => {
        const parts = line.split(/(\*\*[^*]+\*\*)/g).map((p, j) => (p.startsWith("**") && p.endsWith("**") ? <b key={j}>{p.slice(2, -2)}</b> : p));
        return <div key={i} style={{ minHeight: line ? undefined : 8 }}>{parts}</div>;
      })}
    </>
  );
}

/** Khung chat dùng chung cho trang /tro-ly và nút nổi. Lưu hội thoại trong sessionStorage. */
export default function AiChat({ mode = "manager", compact = false }) {
  const key = `bepam.ai.${mode}`;
  const [msgs, setMsgs] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(key)) || []; } catch { return []; }
  });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(msgs.slice(-30))); } catch {}
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs, key]);

  const send = async (q) => {
    const content = (q ?? text).trim();
    if (!content || busy) return;
    const next = [...msgs, { role: "user", content }];
    setMsgs(next); setText(""); setBusy(true);
    try {
      const r = await api("/ai/chat", { method: "POST", body: { mode, messages: next.map(({ role, content: c }) => ({ role, content: c })) } });
      setMsgs([...next, { role: "assistant", content: r.reply, source: r.source, dishes: r.dishes || [] }]);
    } catch (e) {
      setMsgs([...next, { role: "assistant", content: `⚠️ ${e.status === 404 ? "Server chưa có trợ lý AI (cần bản server v3)." : e.message}`, error: true }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="chat" style={compact ? { height: "100%" } : undefined}>
      <div className="chat-log" aria-live="polite">
        {!msgs.length && (
          <div className="muted small" style={{ padding: 8 }}>
            Hỏi nhanh về doanh thu, món bán chạy, kho, đặt bàn, đánh giá. Trợ lý đọc số liệu thật của nhà hàng.
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.role} ${m.error ? "err" : ""}`}>
            <Rich text={m.content} />
            {m.dishes?.length > 0 && (
              <div className="chips" style={{ marginTop: 6 }}>
                {m.dishes.map((d) => <span key={d.id} className="badge primary">{d.name} · {vnd(d.price)}</span>)}
              </div>
            )}
            {m.source && <div className="src">{m.source === "claude" ? "✨ Claude" : "⚙️ Luật dự phòng"}</div>}
          </div>
        ))}
        {busy && <div className="bubble assistant muted">Đang trả lời…</div>}
        <div ref={end} />
      </div>
      <div className="chips chat-sugg">
        {MANAGER_SUGGESTIONS.map((s) => <button key={s} className="chip" disabled={busy} onClick={() => send(s)}>{s}</button>)}
      </div>
      <form className="row chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input className="input grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="Hỏi trợ lý…" enterKeyHint="send" aria-label="Câu hỏi" />
        <button className="btn primary" disabled={busy || !text.trim()}>Gửi</button>
        {msgs.length > 0 && <button type="button" className="btn ghost" onClick={() => setMsgs([])} aria-label="Xoá hội thoại">🗑</button>}
      </form>
    </div>
  );
}
