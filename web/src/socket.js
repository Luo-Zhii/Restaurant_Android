import { io } from "socket.io-client";
import { getToken } from "./api.js";

let socket = null;
export function getSocket() {
  if (!socket) socket = io({ auth: { token: getToken() }, transports: ["websocket", "polling"] });
  return socket;
}
export function closeSocket() {
  socket?.disconnect();
  socket = null;
}

// Âm báo đơn mới (WebAudio, không cần file)
let ctx = null;
export function unlockAudio() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return true;
  } catch { return false; }
}
export function ding() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [880, 1320].forEach((f, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + i * 0.18);
    g.gain.exponentialRampToValueAtTime(0.3, t + i * 0.18 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.3);
    o.connect(g).connect(ctx.destination);
    o.start(t + i * 0.18);
    o.stop(t + i * 0.18 + 0.32);
  });
}
