import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

function versionShown(): string {
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  try {
    const released = git("tag", "--points-at", "HEAD").split("\n").includes(`v${version}`);
    // Untracked files do not count: the publish workflow writes its release notes into the checkout before it builds.
    const changed = git("status", "--porcelain", "--untracked-files=no").trim() !== "";
    return released && !changed ? version : `${version}-dev`;
  } catch {
    return version;
  }
}

export default defineConfig({
  plugins: [react()],
  define: { __DTG_VERSION__: JSON.stringify(versionShown()) },
  // The dev server serves the bundle's files flat under /ui/.
  base: "/ui/",
  build: {
    outDir: "dist/ui",
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: "ui/main.tsx",
      output: {
        entryFileNames: "dtg-ui.js",
        chunkFileNames: "[name]-[hash].js",
        assetFileNames: (asset: { names: string[] }) => (asset.names[0]?.endsWith(".css") ? "dtg-ui[extname]" : "[name][extname]"),
      },
    },
  },
});
