import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { constants } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const projectDir = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);

const help = `Nexus Manga - development server

Usage: npm run dev -- [options]
  -p, --port <number>      Starting port (default: PORT or 3001)
  -H, --hostname <host>    Bind address (default: 127.0.0.1)
      --webpack           Use Webpack instead of Turbopack
  -h, --help              Show this help

If a port is occupied, try the next port (up to 20 ports).
To connect the existing API, set NEXUS_API_URL in .env.local or your shell.
Example: NEXUS_API_URL=http://127.0.0.1:3000/api/v1
The default API is http://localhost:3000/api/v1. This script only starts the frontend.
Use npm run dev:next -- <options> for other Next.js CLI options.
`;

async function findPort(start, hostname) {
  for (let port = start; port < start + 20 && port <= 65535; port++) {
    const available = await new Promise((resolve, reject) => {
      const server = createServer();
      server.once("error", (error) => {
        if (error.code === "EADDRINUSE") resolve(false);
        else reject(error);
      });
      server.listen({ port, host: hostname, exclusive: true }, () => {
        server.close((error) => (error ? reject(error) : resolve(true)));
      });
    });
    if (available) return port;
  }
  throw new Error(`No free port found starting at ${start}. Choose --port.`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      port: { type: "string", short: "p" },
      hostname: { type: "string", short: "H" },
      webpack: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }

  const rawPort = values.port ?? process.env.PORT ?? "3001";
  const startingPort = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || startingPort < 1 || startingPort > 65535) {
    throw new Error("Port must be an integer between 1 and 65535.");
  }
  const hostname = values.hostname ?? "127.0.0.1";
  if (!hostname.trim()) throw new Error("Hostname must not be empty.");

  let nextBin;
  try {
    nextBin = require.resolve("next/dist/bin/next");
  } catch {
    throw new Error("Dependencies are missing. Run npm ci first.");
  }

  const port = await findPort(startingPort, hostname);
  if (port !== startingPort) {
    console.log(`Port ${startingPort} is occupied; using ${port}.`);
  }
  console.log(`Project: ${projectDir}`);
  console.log("API: http://localhost:3000/api/v1 (override with NEXUS_API_URL).");
  console.log(`App: http://${hostname}:${port}`);

  const args = [nextBin, "dev", "--port", String(port), "--hostname", hostname];
  if (values.webpack) args.push("--webpack");
  const child = spawn(process.execPath, args, {
    cwd: projectDir,
    stdio: "inherit",
    env: {
      ...process.env,
      PORT: String(port),
    },
  });
  const onInterrupt = () => child.kill("SIGINT");
  const onTerminate = () => child.kill("SIGTERM");
  process.on("SIGINT", onInterrupt);
  process.on("SIGTERM", onTerminate);
  try {
    process.exitCode = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) => {
        resolve(code ?? 128 + (constants.signals[signal] ?? 1));
      });
    });
  } finally {
    process.off("SIGINT", onInterrupt);
    process.off("SIGTERM", onTerminate);
  }
}

main().catch((error) => {
  const detail = ["EPERM", "EACCES"].includes(error.code)
    ? "Cannot open a local port: this environment denied permission."
    : error.message;
  console.error(`Nexus Manga: ${detail}`);
  process.exitCode = 1;
});
