import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5180,
    strictPort: true,
    allowedHosts: [".cloudshell.dev"],
  },
  preview: {
    host: "0.0.0.0",
    port: 4180,
    strictPort: true,
  },
  build: {
    chunkSizeWarningLimit: 1200,
  },
});
