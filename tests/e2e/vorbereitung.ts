import { execSync } from "node:child_process";

export default function vorbereitung() {
  execSync("npx tsx scripts/seed.ts", { stdio: "inherit" });
}
