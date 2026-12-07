// Máy chấm công công khai cho máy tính bảng ở quầy (đề 11, bản web):
// camera trước → MediaPipe FaceLandmarker kiểm 1 khuôn mặt, đủ gần, chớp mắt (blendshapes)
// + đọc QR thẻ nhân viên (BarcodeDetector, không có thì jsQR) → POST /api/attendance/scan.
import { useCallback, useEffect, useRef, useState } from "react";

const MP_VERSION = "0.10.14";
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MP_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const JSQR_URL = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/+esm";
const MIN_FACE_WIDTH = 0.22;   // bề rộng mặt / bề rộng khung
const BLINK_CLOSED = 0.5;      // blendshape eyeBlink ≥ 0.5 = nhắm
const BLINK_OPEN = 0.25;       // ≤ 0.25 = mở
const LIVE_WINDOW_MS = 12000;  // chớp mắt hợp lệ trong 12 giây
const RESET_MS = 4000;

const clock = () => new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

async function loadFaceLandmarker() {
  const vision = await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`);
  const files = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MP_MODEL, delegate },
    runningMode: "VIDEO",
    numFaces: 2,
    outputFaceBlendshapes: true,
  });
  try { return await vision.FaceLandmarker.createFromOptions(files, opts("GPU")); }
  catch { return vision.FaceLandmarker.createFromOptions(files, opts("CPU")); }
}

async function makeQrReader() {
  if ("BarcodeDetector" in window) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes("qr_code")) {
        const det = new window.BarcodeDetector({ formats: ["qr_code"] });
        return { kind: "BarcodeDetector", read: async (video) => (await det.detect(video))[0]?.rawValue || null };
      }
    } catch {}
  }
  const mod = await import(/* @vite-ignore */ JSQR_URL);
  const jsQR = mod.default || mod;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d", { willReadFrequently: true });
  return {
    kind: "jsQR",
    read: async (video) => {
      const w = 480, h = Math.round((video.videoHeight / video.videoWidth) * 480) || 360;
      c.width = w; c.height = h;
      ctx.drawImage(video, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      return jsQR(img.data, w, h, { inversionAttempts: "dontInvert" })?.data || null;
    },
  };
}

function snapshot(video) {
  const c = document.createElement("canvas");
  c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext("2d").drawImage(video, 0, 0);
  return new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
}

export default function Kiosk() {
  const video = useRef(null);
  const st = useRef({ landmarker: null, qr: null, stream: null, raf: 0, lastQr: 0, eyesWereOpen: false, liveAt: 0, qrText: null, qrAt: 0, sending: false, faceScore: 0, lastTs: -1 });
  const [phase, setPhase] = useState("loading"); // loading | ready | sending | result | error
  const [error, setError] = useState(null);
  const [check, setCheck] = useState({ faces: 0, near: false, live: false, qr: false });
  const [result, setResult] = useState(null);
  const [now, setNow] = useState(clock());
  const [engine, setEngine] = useState("");

  useEffect(() => { const t = setInterval(() => setNow(clock()), 1000); return () => clearInterval(t); }, []);

  const reset = useCallback(() => {
    Object.assign(st.current, { liveAt: 0, eyesWereOpen: false, qrText: null, qrAt: 0, sending: false });
    setCheck({ faces: 0, near: false, live: false, qr: false });
    setResult(null);
    setPhase("ready");
  }, []);

  const submit = useCallback(async () => {
    const s = st.current;
    if (s.sending) return;
    s.sending = true;
    setPhase("sending");
    try {
      const photo = await snapshot(video.current);
      const form = new FormData();
      form.append("qr_token", s.qrText);
      form.append("face_score", String(s.faceScore.toFixed(3)));
      form.append("photo", photo, "face.jpg");
      const r = await fetch("/api/attendance/scan", { method: "POST", body: form });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || `Lỗi ${r.status}`);
      setResult({ ok: true, ...data, at: new Date() });
    } catch (e) {
      setResult({ ok: false, error: e.message });
    }
    setPhase("result");
    setTimeout(reset, RESET_MS);
  }, [reset]);

  // Vòng lặp nhận diện
  const loop = useCallback(() => {
    const s = st.current;
    const v = video.current;
    s.raf = requestAnimationFrame(loop);
    if (!v || v.readyState < 2 || s.sending) return;
    const ts = performance.now();
    if (ts === s.lastTs) return;
    s.lastTs = ts;
    let faces = 0, near = false;
    if (s.landmarker) {
      const res = s.landmarker.detectForVideo(v, ts);
      faces = res.faceLandmarks?.length || 0;
      if (faces === 1) {
        const xs = res.faceLandmarks[0].map((p) => p.x);
        const width = Math.max(...xs) - Math.min(...xs);
        near = width >= MIN_FACE_WIDTH;
        const cat = Object.fromEntries((res.faceBlendshapes?.[0]?.categories || []).map((c) => [c.categoryName, c.score]));
        const blink = Math.min(cat.eyeBlinkLeft ?? 0, cat.eyeBlinkRight ?? 0);
        const open = Math.max(cat.eyeBlinkLeft ?? 1, cat.eyeBlinkRight ?? 1) <= BLINK_OPEN;
        if (open) s.eyesWereOpen = true;
        if (near && s.eyesWereOpen && blink >= BLINK_CLOSED) { s.liveAt = ts; s.eyesWereOpen = false; }
        // Độ tin cậy gửi server (≥ 0.5 mới nhận): theo độ lớn khuôn mặt
        s.faceScore = Math.min(0.99, 0.6 + width);
      } else s.eyesWereOpen = false;
    }
    const live = s.liveAt > 0 && ts - s.liveAt < LIVE_WINDOW_MS;
    if (s.qr && ts - s.lastQr > 350) {
      s.lastQr = ts;
      s.qr.read(v).then((t) => { if (t) { s.qrText = t; s.qrAt = performance.now(); } }).catch(() => {});
    }
    const qr = !!s.qrText && ts - s.qrAt < LIVE_WINDOW_MS;
    setCheck((c) => (c.faces === faces && c.near === near && c.live === live && c.qr === qr ? c : { faces, near, live, qr }));
    if (faces === 1 && near && live && qr) submit();
  }, [submit]);

  useEffect(() => {
    let cancelled = false;
    const s = st.current;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError({ title: "Trình duyệt không hỗ trợ camera", body: "Mở trang bằng Chrome/Edge/Safari bản mới, qua HTTPS hoặc localhost." });
        setPhase("error"); return;
      }
      try {
        s.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        const denied = ["NotAllowedError", "SecurityError", "PermissionDeniedError"].includes(e.name);
        const body = {
          NotFoundError: "Máy không có camera hoặc camera đang bị tắt.",
          NotReadableError: "Camera đang được ứng dụng khác dùng. Đóng ứng dụng đó rồi thử lại.",
          OverconstrainedError: "Camera không hỗ trợ độ phân giải yêu cầu.",
        }[e.name] || `Kiểm tra quyền camera của trang này và thử lại. (${e.name}: ${e.message})`;
        setError(denied
          ? { title: "Chưa được phép dùng camera", body: "Bấm biểu tượng ổ khoá trên thanh địa chỉ → cho phép Camera, rồi tải lại trang." }
          : { title: "Không mở được camera", body });
        setPhase("error"); return;
      }
      if (cancelled) return;
      video.current.srcObject = s.stream;
      await video.current.play().catch(() => {});
      try {
        const [lm, qr] = await Promise.all([loadFaceLandmarker(), makeQrReader()]);
        if (cancelled) { lm.close?.(); return; }
        s.landmarker = lm; s.qr = qr;
        setEngine(`MediaPipe ${MP_VERSION} · ${qr.kind}`);
      } catch (e) {
        setError({ title: "Không tải được bộ nhận diện", body: `Kiểm tra kết nối mạng (cần tải MediaPipe từ CDN). ${e.message || ""}` });
        setPhase("error"); return;
      }
      setPhase("ready");
      loop();
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(s.raf);
      s.stream?.getTracks().forEach((t) => t.stop());
      s.landmarker?.close?.();
    };
  }, [loop]);

  const steps = [
    [check.faces === 1, check.faces > 1 ? "Chỉ một người trước camera" : "Nhìn thẳng vào camera"],
    [check.near, "Lại gần hơn một chút"],
    [check.live, "Chớp mắt một lần"],
    [check.qr, "Đưa thẻ QR nhân viên vào khung"],
  ];

  return (
    <div className="kiosk">
      <header className="kiosk-head">
        <div><b>🍲 Bếp Ấm</b> · Máy chấm công</div>
        <div className="kiosk-clock">{now}</div>
      </header>
      <main className="kiosk-main">
        <div className="kiosk-cam">
          <video ref={video} playsInline muted autoPlay aria-label="Camera" />
          <div className={`kiosk-frame ${check.faces === 1 && check.near ? "ok" : ""}`} />
          {phase === "loading" && <div className="kiosk-overlay">Đang mở camera và tải bộ nhận diện…</div>}
          {phase === "sending" && <div className="kiosk-overlay">Đang chấm công…</div>}
          {phase === "result" && result && (
            <div className={`kiosk-overlay result ${result.ok ? (result.action === "out" ? "out" : "in") : "bad"}`} role="status">
              {result.ok ? (
                <>
                  <div className="big">{result.action === "out" ? "👋 RA CA" : "✅ VÀO CA"}</div>
                  <div className="name">{result.user?.full_name}</div>
                  <div>lúc {result.at.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</div>
                </>
              ) : (
                <>
                  <div className="big">❌ Không chấm được</div>
                  <div>{result.error}</div>
                </>
              )}
            </div>
          )}
          {phase === "error" && error && (
            <div className="kiosk-overlay bad" role="alert">
              <div className="big">📷 {error.title}</div>
              <div>{error.body}</div>
              <button className="btn" style={{ marginTop: 16 }} onClick={() => window.location.reload()}>Thử lại</button>
            </div>
          )}
        </div>
        <aside className="kiosk-steps">
          <h2>Chấm công</h2>
          <ol>
            {steps.map(([ok, label], i) => (
              <li key={i} className={ok ? "ok" : ""}><span>{ok ? "✓" : i + 1}</span>{label}</li>
            ))}
          </ol>
          <p className="small muted">Ảnh khuôn mặt được lưu làm bằng chứng chấm công. Quét lần đầu trong ngày là vào ca, lần sau là ra ca.</p>
          {engine && <p className="small muted">{engine}</p>}
        </aside>
      </main>
    </div>
  );
}
