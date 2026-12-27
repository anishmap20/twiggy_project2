import { spawn } from "node:child_process";

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

const services = [
  { name: "API  ", color: "\x1b[33m", args: ["run", "dev:api"] },
  { name: "MCP  ", color: "\x1b[36m", args: ["run", "dev:mcp"] },
  { name: "AGENT", color: "\x1b[35m", args: ["run", "dev:agent", "--workspace=@twiggy/web"] },
  { name: "WEB  ", color: "\x1b[32m", args: ["run", "dev:web"] },
];

const reset = "\x1b[0m";
const children = [];

console.log("\n🔥 Starting Twiggy Platform (Commerce API :3001 | MCP :3002 | Genie Agent :3003 | Web :5173)...\n");

for (const svc of services) {
  const child = spawn(npmCmd, svc.args, {
    stdio: ["ignore", "pipe", "pipe"],
    shell: isWin,
  });
  children.push(child);

  const prefix = `${svc.color}[${svc.name}]${reset}`;
  child.stdout.on("data", (buf) => {
    for (const line of buf.toString().split(/\r?\n/)) {
      if (line.trim()) console.log(`${prefix} ${line}`);
    }
  });
  child.stderr.on("data", (buf) => {
    for (const line of buf.toString().split(/\r?\n/)) {
      if (line.trim()) console.error(`${prefix} ${line}`);
    }
  });
}

function shutdown() {
  for (const c of children) {
    try {
      c.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
