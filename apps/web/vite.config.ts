/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // The local API (apps/api). Same origin for the app, so no CORS.
    proxy: { "/api": "http://localhost:8787" },
  },
  test: {
    environment: "node",
  },
});
