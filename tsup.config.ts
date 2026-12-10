import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs", "iife"],
  globalName: "Clicker", // <script> build exposes window.Clicker.createClicker
  dts: true,
  clean: true,
  minify: true,
  target: "es2019",
});
