import { copyFile, rm } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function pagesSpaFallback(): Plugin {
  return {
    name: "pages-spa-fallback",
    async closeBundle() {
      await Promise.all(
        ["admin.html", "admin.js", "catalog.json", "shop.js", "style.css"]
          .map((file) => rm(`web-dist/${file}`, { force: true })),
      );
      if (process.env.GITHUB_ACTIONS === "true") {
        await copyFile("web-dist/index.html", "web-dist/404.html");
      }
    },
  };
}

export default defineConfig({
  base: process.env.GITHUB_ACTIONS === "true" ? "/3dprint/" : "/",
  plugins: [react(), pagesSpaFallback()],
  build: {
    outDir: "web-dist",
    emptyOutDir: true,
  },
});
