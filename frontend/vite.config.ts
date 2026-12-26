import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The backend (FastAPI, GPU model, Ollama) runs on the lab server; the dev server only proxies to it.
// Set FRESHEYE_BACKEND to point at another backend, e.g. a local stand-in when the server is offline.
const BACKEND = process.env.FRESHEYE_BACKEND ?? "http://localhost:8200";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    proxy: {
      "/api": BACKEND,
      "/media": BACKEND,
    },
  },
});
