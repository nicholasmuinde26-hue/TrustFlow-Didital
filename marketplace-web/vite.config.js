import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, import.meta.dirname, "");
  return {
    // Served under /marketplace/ when the backend hosts all apps on one
    // domain; dev stays at the root.
    base: command === 'build' ? '/marketplace/' : '/',
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
    server: {
      port: 5174,
      proxy: {
        "/api/v1": {
          target: env.VITE_BACKEND_ORIGIN || "http://localhost:5000",
          changeOrigin: true,
        },
      },
    },
  };
});
