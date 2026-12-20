import { spawn } from "node:child_process";

const procs = [
  spawn("npx", ["vite", "build", "--watch"], { stdio: "inherit" }),
  spawn("npx", ["tsx", "watch", "src/server/main.ts"], { stdio: "inherit" }),
];
const stop = () => {
  for (const p of procs) p.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

