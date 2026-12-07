// Socket.IO: phòng "kitchen" (màn bếp/admin), "order:<id>" (khách theo dõi đơn), "user:<id>"
import { verify } from "../auth.js";

let io = null;

export function initRealtime(server) {
  io = server;
  io.on("connection", (socket) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    let user = null;
    try { user = token ? verify(token) : null; } catch {}
    if (user) {
      socket.join(`user:${user.id}`);
      if (user.role !== "customer") socket.join("kitchen");
    }
    socket.on("watch-order", (id) => socket.join(`order:${Number(id)}`));
    socket.on("unwatch-order", (id) => socket.leave(`order:${Number(id)}`));
  });
}

export function emitOrder(event, order) {
  if (!io) return;
  io.to("kitchen").emit(event, order);
  io.to(`order:${order.id}`).emit("order:updated", order);
  if (order.customer_id) io.to(`user:${order.customer_id}`).emit("order:updated", order);
}

export function emitKitchen(event, payload) {
  io?.to("kitchen").emit(event, payload);
}
