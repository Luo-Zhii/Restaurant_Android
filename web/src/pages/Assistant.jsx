import AiChat from "../components/AiChat.jsx";

export default function Assistant() {
  return (
    <>
      <div className="page-head">
        <h1>Trợ lý AI</h1>
        <span className="small muted">Có ANTHROPIC_API_KEY thì dùng Claude, không có thì dùng luật dự phòng</span>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <AiChat mode="manager" />
      </div>
    </>
  );
}
