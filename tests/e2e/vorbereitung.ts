import { execSync } from "node:child_process";

export default function vorbereitung() {
  execSync("npx tsx --conditions=react-server scripts/seed.ts", { stdio: "inherit" });
}
