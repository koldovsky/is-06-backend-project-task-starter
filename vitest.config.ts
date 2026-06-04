import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  // Backend tests run in the Node environment and never touch CSS. Disable
  // PostCSS so Vitest doesn't try to load the Tailwind plugin (its native
  // binding is irrelevant here and can be missing on some local installs).
  css: { postcss: { plugins: [] } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    globals: false,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
});
