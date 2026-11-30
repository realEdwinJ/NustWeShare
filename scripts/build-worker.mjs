import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";

let deploySha = process.env.NEXT_PUBLIC_DEPLOY_SHA;
if (!deploySha) {
  try {
    deploySha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    deploySha = "local";
  }
}

const bin = path.resolve(
  "node_modules",
  ".bin",
  process.platform === "win32" ? "opennextjs-cloudflare.cmd" : "opennextjs-cloudflare"
);
const result = spawnSync(bin, ["build"], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_DEPLOY_SHA: deploySha },
  shell: process.platform === "win32",
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
