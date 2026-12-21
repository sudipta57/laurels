import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const server = process.env.LAURELS_API ?? "http://localhost:3000";

export default defineConfig({
  base: "/app/",
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": server, "/c/": server, "/w/": server, "/widget.js": server, "/assets": server },
  },
});
