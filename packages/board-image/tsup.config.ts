import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig } from "tsup";

const excalidraw = path.dirname(createRequire(import.meta.url).resolve("@excalidraw/excalidraw"));

export default defineConfig([
  {
    entry: ["src/index.ts", "src/child.ts"],
    format: ["esm"],
    dts: { entry: "src/index.ts", compilerOptions: { ignoreDeprecations: "6.0" } },
    clean: true,
    external: ["jsdom", "@napi-rs/canvas", "./exporter.js"],
    onSuccess: async () => {
      fs.cpSync(path.join(excalidraw, "fonts"), "dist/fonts", { recursive: true });
    },
  },
  {
    // Excalidraw imports CommonJS modules in a way that Node refuses, so it is bundled. That also
    // keeps React out of what the server installs.
    entry: ["src/exporter.ts"],
    format: ["esm"],
    platform: "browser",
    noExternal: [/.*/],
    external: ["@excalidraw/mermaid-to-excalidraw"],
    minify: true,
    define: { "process.env.NODE_ENV": '"production"', "import.meta.env": "{}" },
    esbuildOptions(options) {
      options.conditions = ["production"];
    },
  },
]);
