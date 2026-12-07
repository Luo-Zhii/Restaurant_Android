import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const target = process.env.API_URL || "http://localhost:4000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    proxy: {
      "/api": target,
      "/uploads": target,
      "/socket.io": { target, ws: true },
    },
  },
  preview: { port: 5181, proxy: { "/api": target, "/uploads": target, "/socket.io": { target, ws: true } } },
  build: { outDir: "dist", chunkSizeWarningLimit: 900 },
});
