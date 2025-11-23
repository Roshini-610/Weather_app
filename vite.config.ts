import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { createServer } from "./server";

export default defineConfig(({ mode }) => ({
  root: "./",  // Vite uses project root for index.html
  server: {
    host: "localhost",   // ✔ no external IP — fixes geolocation issue
    port: 5173,          // ✔ standard Vite port
    strictPort: true,    // prevents auto-changing to other ports
    fs: {
      allow: ["./", "./client", "./shared"],
      deny: [".env", ".env.", ".{crt,pem}", "*/.git/", "server/*"],
    },
  },

  build: {
    outDir: "dist/spa",
  },

  plugins: [
    react(),
    expressPlugin(),    // keep backend middleware inside Vite dev server
  ],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./client"),
      "@shared": path.resolve(__dirname, "./shared"),
    },
  },
}));

// ------- Express backend plugin ----------
function expressPlugin(): Plugin {
  return {
    name: "express-plugin",
    apply: "serve",
    configureServer(server) {
      const app = createServer();
      server.middlewares.use(app);
    },
  };
}
