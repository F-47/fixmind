import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const directory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(directory, "src") } },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.ts"],
    include: ["test/**/*.test.{ts,tsx}"],
    css: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/main.tsx", "src/lib/types.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "text", "html", "lcov"],
      reportsDirectory: "coverage",
      thresholds: { statements: 70, branches: 58, functions: 64, lines: 71 },
    },
  },
});
