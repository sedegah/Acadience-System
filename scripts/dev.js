import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API_PORT = process.env.PORT || "4317";
const children = [];
let shuttingDown = false;

async function apiIsRunning() {
  try {
    const res = await fetch(`http://127.0.0.1:${API_PORT}/api/health`, {
      signal: AbortSignal.timeout(800),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function run(command, args, label) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, FORCE_COLOR: "1" },
  });
  children.push(child);
  child.on("exit", (code) => {
    if (shuttingDown) return;
    console.log(`[${label}] exited with code ${code ?? 0}`);
    shutdown(code ?? 0);
  });
  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 350).unref();
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

const alreadyRunning = await apiIsRunning();
if (alreadyRunning) {
  console.log(`Acadience API already available on http://localhost:${API_PORT}`);
} else {
  console.log("Starting Acadience API on port", API_PORT);
  run(process.execPath, ["server/index.js"], "api");
}

console.log("Starting Vite client on http://localhost:5173");
run(process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "--host"], "web");
