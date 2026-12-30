declare const process: { env: Record<string, string | undefined> };
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import app from "./pwa.js";
import { BRAND } from "./src/brand.ts";

const api = process.env.API ?? "http://127.0.0.1:8100";

export default defineConfig({
  plugins: [react(), app(BRAND)],
  server: {
    host: true,
    allowedHosts: true,
    proxy: {
      "/api": api,
      "/media": api,
      "/visit": api,
      "/ws": { target: api.replace("http", "ws"), ws: true },
    },
  },
  build: { target: "es2022", chunkSizeWarningLimit: 400 },
});
