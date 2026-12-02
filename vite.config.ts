// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { unwasm } from "unwasm/plugin";

export default defineConfig({
  plugins: [
    { ...unwasm({ esmImport: false }), apply: "serve" },
    // Only the SSR pass; nitro bundles the result with its own wasm support (running both corrupts the module).
    { ...unwasm({ esmImport: true, lazy: false }), apply: "build", applyToEnvironment: (env: { name: string }) => env.name === "ssr" },
  ],
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
