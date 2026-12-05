// Keeps the keeper alive. If the child exits for any reason (RPC outage,
// transport error, crash), wait a few seconds and start it again.
//
// Usage:
//   npx tsx scripts/keeper-supervisor.ts >> keeper.log 2>> keeper.err.log
import { spawn } from "node:child_process";
import fs from "node:fs";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function once(): Promise<void> {
  const args = [
    "tsx",
    // Local runs read .env; hosted platforms inject real env vars instead.
    ...(fs.existsSync(".env") ? ["--env-file=.env"] : []),
    "scripts/keeper.ts",
    ...process.argv.slice(2),
  ];
  // Windows cannot spawn `npx.cmd` directly without a shell.
  const child =
    process.platform === "win32"
      ? spawn("cmd.exe", ["/c", "npx", ...args], {
          stdio: "inherit",
          cwd: process.cwd(),
        })
      : spawn("npx", args, { stdio: "inherit", cwd: process.cwd() });

  await new Promise<void>((resolve) => {
    child.on("error", (err) => {
      console.error(`[supervisor] failed to start keeper: ${err.message}`);
      resolve();
    });
    child.on("exit", (code, signal) => {
      console.error(
        `[supervisor] keeper exited code=${code ?? "null"} signal=${signal ?? "null"}`,
      );
      resolve();
    });
  });
}

async function main() {
  // `--once` is a diagnostic mode: run it once and exit, don't loop.
  const onceMode = process.argv.includes("--once");
  do {
    await once();
    if (!onceMode) await sleep(5_000);
  } while (!onceMode);
}

main().catch((e) => {
  console.error(`[supervisor] fatal: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
