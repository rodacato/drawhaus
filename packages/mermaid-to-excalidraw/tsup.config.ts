import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/node/index.ts", "src/node/worker.ts"],
  format: ["esm"],
  dts: { compilerOptions: { ignoreDeprecations: "6.0" } },
  clean: true,
  sourcemap: true,
  external: ["@excalidraw/mermaid-to-excalidraw", "mermaid", "pele", "jsdom", "@drawhaus/helpers"],
});
