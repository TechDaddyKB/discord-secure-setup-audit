import { build } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("dist", { recursive: true });
for (const name of ["main", "preload"])
  await build({
    entryPoints: ["desktop/" + name + ".ts"],
    outfile: "dist/" + name + ".cjs",
    bundle: true,
    platform: "node",
    external: ["electron"],
  });
await build({
  entryPoints: ["src/app.tsx"],
  outfile: "dist/app.js",
  bundle: true,
  minify: true,
});
for (const file of [
  "src/index.html",
  "src/style.css",
  "docs/secure-setup.svg",
  "docs/tdd-head.png",
])
  cpSync(file, "dist/" + file.split("/")[1]);
