import { packager } from "@electron/packager";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const { name, version } = read("package.json");
const title = "Discord Secure Setup Audit";
const stage = "out/stage";
mkdirSync(stage, { recursive: true });
for (const file of [
  "main.cjs",
  "preload.cjs",
  "app.js",
  "index.html",
  "style.css",
  "secure-setup.svg",
  "tdd-head.png",
])
  copyFileSync(join("dist", file), join(stage, file));
writeFileSync(
  join(stage, "package.json"),
  JSON.stringify({ name, version, productName: title, main: "main.cjs" }),
);
const [path] = await packager({
  dir: stage,
  out: "out/packages",
  name: title,
  appBundleId: "com.techdaddydigital.discordsetup",
  electronVersion: read("node_modules/electron/package.json").version,
  asar: true,
  overwrite: true,
  prune: false,
});
const exe =
  process.platform === "darwin"
    ? join(title + ".app", "Contents", "MacOS", title)
    : title + (process.platform === "win32" ? ".exe" : "");
writeFileSync("out/executable.txt", resolve(path, exe));
