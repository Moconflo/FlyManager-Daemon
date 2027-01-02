import __fly_process_0 from "@flymanager/runtime-ports/process";
import type { ProcessPort } from "@flymanager/contracts/types";
import __fly_ext_1 from "events";
import __fly_ext_2 from "iconv-lite";
import __fly_ext_3 from "os";
import __fly_ext_4 from "path";
/**
 * 子进程包装器与进程终止工具（instances 模块）。
 */
import type { ChildProcess, SpawnOptions } from "node:child_process";

interface KillableProcess {
  kill(signal?: string | number): boolean;
}

interface ProcessErrMsg {
  timeoutErr: string;
  exitErr: string;
  startErr: string;
}

interface IconvLike {
  decode(buffer: Buffer, encoding: string): string;
  encode(content: string, encoding: string): Buffer;
}

interface OsLike {
  platform(): NodeJS.Platform;
}

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../platform/format-bounded-log.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const AppError = __fly_dep_0.AppError;

  const EventEmitter = __fly_ext_1;
  const iconv = __fly_ext_2 as unknown as IconvLike;
  const os = __fly_ext_3 as unknown as OsLike;
  const path = __fly_ext_4;
  const boundedLog = __fly_dep_1;

  class StartError extends Error {}

  function fallbackKill(processRef: KillableProcess, signal?: string): boolean {
    return signal ? processRef.kill(signal) : processRef.kill("SIGKILL");
  }

  function validatePid(value: unknown): string {
    const text = String(value);
    if (!/^[1-9]\d*$/.test(text)) throw new AppError("START_ERROR_PROCESS_ERROR", "Invalid process id");
    const numeric = Number(text);
    if (!Number.isSafeInteger(numeric)) throw new AppError("START_ERROR_PROCESS_ERROR", "Invalid process id");
    return String(numeric);
  }

  function killProcess(
    pid: unknown,
    processRef: KillableProcess,
    signal?: string,
    processPort: ProcessPort = __fly_process_0
  ): boolean {
    try {
      const safePid = validatePid(pid);
      const platform = os.platform();
      if (platform === "win32") {
        processPort.execFileSync("taskkill", ["/PID", safePid, "/T", "/F"]);
        return true;
      }
      if (platform === "linux") {
        processPort.execFileSync("kill", ["-s", "9", safePid]);
        return true;
      }
      return fallbackKill(processRef, signal);
    } catch {
      return fallbackKill(processRef, signal);
    }
  }

  class ProcessWrapper extends EventEmitter {
    processPort: ProcessPort;
    file: string;
    args: string[];
    cwd: string;
    timeout: number;
    code: string;
    option: SpawnOptions;
    errMsg: ProcessErrMsg = { timeoutErr: "task timeout!", exitErr: "task error!", startErr: "task start error!" };
    process: ChildProcess | undefined;
    pid: number | undefined;

    constructor(
      file: string,
      args: string[],
      cwd: string,
      timeout = 0,
      code = "utf-8",
      option: SpawnOptions = {},
      processPort: ProcessPort = __fly_process_0
    ) {
      super();
      this.file = file;
      this.args = args;
      this.cwd = cwd;
      this.timeout = timeout;
      this.code = code;
      this.option = option;
      this.processPort = processPort;
    }

    setErrMsg(errMsg: ProcessErrMsg): void {
      this.errMsg = errMsg;
    }

    start(): Promise<boolean> {
      return new Promise<boolean>((resolve, reject) => {
        const timerRef: { value: ReturnType<typeof setTimeout> | undefined } = { value: undefined };
        let settled = false;
        const safeResolve = (value: boolean): void => {
          if (!settled) {
            settled = true;
            if (timerRef.value) clearTimeout(timerRef.value);
            resolve(value);
          }
        };
        const safeReject = (err: unknown): void => {
          if (!settled) {
            settled = true;
            if (timerRef.value) clearTimeout(timerRef.value);
            reject(err);
          }
        };
        const child = this.spawnProcess();
        this.process = child;
        this.pid = child.pid;
        this.emit("start", child.pid);
        if (!child || !child.pid) {
          safeReject(new Error(this.errMsg.startErr));
          return;
        }
        child.on("error", (err: unknown) => safeReject(err instanceof Error ? err : new Error(this.errMsg.startErr)));
        this.bindOutput(child);
        child.on("exit", (code) => {
          this.handleExit(code);
          if (code === 0) safeResolve(true);
          else safeReject(new Error(this.errMsg.exitErr));
        });
        timerRef.value = this.createTimeoutTask(child, safeReject);
      });
    }

    getPid(): number | undefined {
      return this.process?.pid;
    }

    write(value: string): boolean | undefined {
      return this.process?.stdin?.write(iconv.encode(value, this.code));
    }

    kill(): void {
      if (this.process?.pid) {
        killProcess(this.process.pid, this.process, undefined, this.processPort);
      }
    }

    status(): boolean {
      return !!this.process?.exitCode;
    }

    exitCode(): number | null | undefined {
      return this.process?.exitCode;
    }

    spawnProcess(): ChildProcess {
      return this.processPort.spawn(this.file, this.args, {
        stdio: "pipe",
        windowsHide: true,
        cwd: path.normalize(this.cwd),
        ...this.option,
      });
    }

    bindOutput(child: ChildProcess): void {
      child.stdout?.on("data", (payload: Buffer) => this.emit("data", iconv.decode(payload, this.code)));
      child.stderr?.on("data", (payload: Buffer) => this.emit("data", iconv.decode(payload, this.code)));
    }

    createTimeoutTask(
      child: ChildProcess,
      safeReject: (err: unknown) => void
    ): ReturnType<typeof setTimeout> | undefined {
      if (!this.timeout) return undefined;
      return setTimeout(() => {
        if (child.pid && child.exitCode === null) {
          killProcess(child.pid, child, undefined, this.processPort);
          safeReject(new Error(this.errMsg.timeoutErr));
          return;
        }
        safeReject(new Error(this.errMsg.exitErr));
      }, this.timeout * 1000);
    }

    handleExit(code: number | null): void {
      try {
        this.emit("exit", code);
        this.destroy();
      } catch {
        // best-effort: 退出清理异常不阻断
      }
    }

    destroy(): void {
      try {
        for (const name of this.eventNames()) this.removeAllListeners(name);
        const processRef = this.process;
        for (const name of processRef?.stdout?.eventNames() || []) processRef?.stdout?.removeAllListeners(name);
        for (const name of processRef?.stderr?.eventNames() || []) processRef?.stderr?.removeAllListeners(name);
        for (const name of processRef?.eventNames() || []) processRef?.removeAllListeners(name);
        processRef?.stdout?.destroy();
        processRef?.stderr?.destroy();
        if (processRef && processRef.exitCode === null) {
          processRef.kill("SIGTERM");
          processRef.kill("SIGKILL");
        }
      } catch (err) {
        console.log(
          boundedLog.formatBoundedLogData(["[ProcessWrapper destroy() Error]", err], {
            maxBytes: 1200,
            maxChars: 1200,
          })
        );
      } finally {
        this.process = undefined;
      }
    }
  }

  __fly_exp_0 = StartError;
  __fly_exp_1 = ProcessWrapper;
  __fly_exp_2 = killProcess;
}
const __fly_api = {
  StartError: __fly_exp_0,
  ProcessWrapper: __fly_exp_1,
  killProcess: __fly_exp_2,
};
export default __fly_api;
