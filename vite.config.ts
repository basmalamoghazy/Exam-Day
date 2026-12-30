import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// "./" lets the built site work from any folder or host.
export default defineConfig({ base: "./", plugins: [react()], optimizeDeps: { include: ["onnxruntime-web/wasm"] }, worker: { format: "es" } });
