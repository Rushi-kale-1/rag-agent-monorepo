import fs from "node:fs";
import path from "node:path";
import pino from "pino";
import pretty from "pino-pretty";

// Next.js may initialize this module in multiple development contexts.
function createLogger() {
  const directory = path.join(process.cwd(), "logs");
  fs.mkdirSync(directory, { recursive: true });
  for (const name of fs.readdirSync(directory)) {
    const match = /^ui-(\d+)\.log$/.exec(name);
    if (!match) continue;
    try {
      process.kill(Number(match[1]), 0);
    } catch (error) {
      if (error.code === "ESRCH") fs.rmSync(path.join(directory, name), { force: true });
    }
  }
  const logPath = path.join(directory, `ui-${process.pid}.log`);
  const fd = fs.openSync(logPath, "a", 0o600);
  const file = pino.destination({ dest: fd, sync: true });
  const consoleStream = pretty({ destination: 2, colorize: process.stderr.isTTY, translateTime: "SYS:standard", ignore: "pid,hostname" });
  const logger = pino({ base: { service: "ui" } }, pino.multistream([{ stream: file }, { stream: consoleStream }]));
  process.once("exit", () => {
    file.flushSync();
    fs.closeSync(fd);
    fs.rmSync(logPath, { force: true });
  });
  return logger;
}

const logger = globalThis.__ragAgentLogger || (globalThis.__ragAgentLogger = createLogger());
export default logger;
