import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      // The live build's tab says "Air Ledger", not "Air Ledger (beta)" (review B9).
      name: "live-title",
      transformIndexHtml: (html) =>
        mode === "live"
          ? html.replace("<title>Air Ledger (beta)</title>", "<title>Air Ledger</title>")
          : html,
    },
  ],
  test: { environment: "jsdom" },
}));
