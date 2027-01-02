import __fly_random_0 from "@flymanager/runtime-ports/random";
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_process_0 from "@flymanager/runtime-ports/process";
import __fly_ext_1 from "events";
import __fly_ext_2 from "../../platform/file-system.js";
import __fly_ext_3 from "os";
import __fly_ext_4 from "path";
import __fly_ext_5 from "readline";
import type { ChildProcess } from "node:child_process";
import type * as NodeFsType from "node:fs";
import type { InstancePtyTarget } from "@flymanager/contracts/instance-targets";
import type { ClockPort, ProcessPort, RandomPort } from "@flymanager/contracts/types";
import type { FsExtraModule } from "../../module-shapes.js";

/** `shared/get-linux-system` 在本模块用到的面。 */
interface EmitterLike {
  eventNames(): (string | symbol)[];
  removeAllListeners(event?: string | symbol): void;
}

import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../shared/error-shape.js";
import __fly_dep_2 from "../../shared/app-error.js";
import __fly_dep_3 from "../lifecycle/start-error-process.js";
import __fly_dep_4 from "../../platform/pty-path-frpc.js";
import __fly_dep_5 from "../../platform/i18next-translate.js";
import __fly_dep_6 from "../../platform/log4js-max-log.js";
import __fly_dep_7 from "../../platform/summarize-for-log.js";
import __fly_dep_8 from "../../shared/get-linux-system.js";
import __fly_dep_9 from "../../shared/command-string-to.js";
import __fly_dep_10 from "../lifecycle/startup-error-assert.js";

/** `getRunAsUserParams` 的实际返回类型（见 shared/get-linux-system）。 */
type RunAsUserParams = Awaited<ReturnType<typeof __fly_dep_8.getRunAsUserParams>>;

let __fly_exp_0;
let __fly_exp_1;
{
  const asSignals = __fly_dep_0.asSignals;
  const parseJsonUnknown = __fly_dep_0.parseJsonUnknown;
  const asRecord = __fly_dep_0.asRecord;

  const rawErrorCode = __fly_dep_1.rawErrorCode;
  const AppError = __fly_dep_2.AppError;
  __fly_exp_0 = undefined;
  const EventEmitter = __fly_ext_1;
  const fsExtra = __fly_ext_2 as unknown as FsExtraModule;
  const utils = __fly_dep_3;
  const os = __fly_ext_3;
  const path = __fly_ext_4;
  const readline = __fly_ext_5;
  const paths = __fly_dep_4;
  const i18n = __fly_dep_5;
  const log = __fly_dep_6;
  const logSanitize = __fly_dep_7;
  const utils2 = __fly_dep_8;
  const commandStringToArray = __fly_dep_9;
  const startupErrorAssertModule = __fly_dep_10;
  class Utils extends Error {
    constructor(value: string) {
      super(value);
    }
  }
  class GoPtyProcessAdapter extends EventEmitter {
    process: ChildProcess;
    pid: number;
    pipeName: string;
    expectedUid: unknown;
    pipeInitialization: Promise<unknown>;
    pipeClient: ReturnType<typeof NodeFsType.createWriteStream> | undefined;
    clock: ClockPort;

    constructor(
      process2: ChildProcess,
      pid: number,
      pipeName: string,
      expectedUid: unknown,
      clock: ClockPort = __fly_clock_0
    ) {
      let stdout;
      let stderr;
      super();
      this.process = process2;
      this.pid = pid;
      this.pipeName = pipeName;
      this.expectedUid = expectedUid;
      this.clock = clock;
      if ((stdout = process2.stdout) !== null && stdout !== undefined) {
        stdout.on("data", (payload: Buffer) => this.emit("data", payload));
      }
      if ((stderr = process2.stderr) !== null && stderr !== undefined) {
        stderr.on("data", (payload2: Buffer) => this.emit("data", payload2));
      }
      process2.on("exit", (payload3: number | null) => this.emit("exit", payload3));
      this.pipeInitialization = this.initNamedPipe();
      // 提前挂接拒绝处理，避免调用方尚未 await ready() 时出现未处理拒绝；ready() 仍返回原始 Promise。
      void this.pipeInitialization.catch(() => undefined);
    }
    ready() {
      return this.pipeInitialization;
    }
    async initNamedPipe() {
      let fd;
      try {
        const oNONBLOCK =
          os.platform() === "linux"
            ? fsExtra.constants.O_WRONLY | fsExtra.constants.O_NOFOLLOW | fsExtra.constants.O_NONBLOCK
            : "w";
        fd = await this.openNamedPipe(oNONBLOCK);
        if (os.platform() === "linux") {
          const stat = await fsExtra.fstat(fd);
          const getuid2 = typeof process.getuid == "function" ? process.getuid() : undefined;
          const expectedUid2 = Number.isInteger(this.expectedUid) ? this.expectedUid : getuid2;
          if (!stat.isFIFO() || (expectedUid2 != null && Number(stat.uid) !== expectedUid2)) {
            await fsExtra.close(fd);
            fd = undefined;
            throw new AppError("PTY_PROCESS_ADAPTER_ERROR", "PTY control path must be an instance-owned FIFO");
          }
        }
        const writeStream = fsExtra.createWriteStream("", {
          fd: fd,
        });
        writeStream.on("close", () => {});
        writeStream.on("end", () => {});
        writeStream.on("error", (payload4: Error) => {
          log.default.error("Pipe error:", this.pipeName, payload4);
        });
        this.pipeClient = writeStream;
      } catch (pipeName2) {
        if (fd != null) {
          try {
            await fsExtra.close(fd);
          } catch (err) {
            /* best-effort: PTY 清理失败不阻断主流程 */
          }
        }
        throw new AppError(
          "PTY_PROCESS_ADAPTER_ERROR",
          (0, i18n.$t)("TXT_CODE_9d1d244f", {
            pipeName: pipeName2,
          })
        );
      }
    }
    async openNamedPipe(value5: string | number): Promise<number> {
      const text = this.clock.now() + 3000;
      while (true) {
        try {
          return await fsExtra.open(this.pipeName, value5);
        } catch (err2) {
          if (!["ENOENT", "ENXIO", "EBUSY"].includes(String(rawErrorCode(err2))) || this.clock.now() >= text) {
            throw err2;
          }
          await new Promise<void>((resolved: () => void) => setTimeout(resolved, 25));
        }
      }
    }
    resize(num: number, num2: number) {
      const num3 = 900;
      if (num > num3) {
        num = num3;
      }
      if (num2 > num3) {
        num2 = num3;
      }
      const json = JSON.stringify({
        width: Number(num),
        height: Number(num2),
      });
      const length = json.length;
      const alloc = Buffer.alloc(2);
      alloc.writeInt16BE(length, 0);
      const bufferCollection = Buffer.from([4, ...alloc, ...Buffer.from(json)]);
      this.writeToNamedPipe(bufferCollection);
    }
    writeToNamedPipe(value8: Buffer) {
      let pipeClient;
      if ((pipeClient = this.pipeClient) !== null && pipeClient !== undefined) {
        pipeClient.write(value8);
      }
    }
    write(value9: string | Buffer) {
      let stdin;
      if ((stdin = this.process.stdin) === null || stdin === undefined) {
        return undefined;
      } else {
        return stdin.write(value9);
      }
    }
    kill(flag2: string) {
      if (this.reportedProcessBelongsToInstance()) {
        return (0, utils.killProcess)(this.pid, this.process, flag2);
      } else if (flag2) {
        return this.process.kill(asSignals(flag2));
      } else {
        return this.process.kill("SIGKILL");
      }
    }
    reportedProcessBelongsToInstance() {
      if (os.platform() !== "linux" || !Number.isInteger(this.expectedUid)) {
        return true;
      }
      try {
        const fileSync = fsExtra.readFileSync("/proc/" + this.pid + "/status", "utf8");
        const match = String(fileSync).match(/^Uid:\s+(\d+)/m);
        return Boolean(match && Number(match[1]) === this.expectedUid);
      } catch (err3) {
        return false;
      }
    }
    async destroy() {
      let stdout2;
      let pipeClient2;
      let value12;
      let value13;
      this.clearEmitter(this);
      this.clearEmitter(this.process.stdout);
      this.clearEmitter(this.process.stderr);
      if (this.process) {
        for (const item of this.process.eventNames()) {
          if ((stdout2 = this.process.stdout) !== null && stdout2 !== undefined) {
            stdout2.removeAllListeners(item);
          }
        }
      }
      this.clearEmitter(this.pipeClient);
      if ((pipeClient2 = this.pipeClient) !== null && pipeClient2 !== undefined) {
        pipeClient2.destroy();
      }
      if ((value12 = this.process?.stdout) !== null && value12 !== undefined) {
        value12.destroy();
      }
      if ((value13 = this.process?.stderr) !== null && value13 !== undefined) {
        value13.destroy();
      }
      if (this.process?.exitCode === null) {
        this.process.kill("SIGTERM");
        this.process.kill("SIGKILL");
      }
      fsExtra.remove(this.pipeName, (value14: unknown) => {
        void value14;
      });
    }
    clearEmitter(flag3: EmitterLike | null | undefined) {
      if (flag3) {
        const emitter = flag3;
        for (const item2 of emitter.eventNames()) {
          emitter.removeAllListeners(item2);
        }
      }
    }
  }
  __fly_exp_0 = GoPtyProcessAdapter;
  class Utils2 extends startupErrorAssertModule.default {
    processPort: ProcessPort;
    override clock: ClockPort;
    random: RandomPort;

    constructor(
      processPort: ProcessPort = __fly_process_0,
      clock: ClockPort = __fly_clock_0,
      random: RandomPort = __fly_random_0
    ) {
      super(clock);
      this.processPort = processPort;
      this.clock = clock;
      this.random = random;
    }
    readPtySubProcessConfig(child: ChildProcess): Promise<{ pid: number }> {
      return new Promise((resolve2) => {
        const value16 = readline.createInterface({
          input: child.stdout!,
          crlfDelay: Infinity,
        });
        // eslint-disable-next-line prefer-const -- 在 handler 闭包内赋值
        let setTimeout2: ReturnType<typeof setTimeout> | undefined;
        let flag = false;
        const handler = (pid2: number) => {
          if (!flag) {
            flag = true;
            if (setTimeout2) {
              clearTimeout(setTimeout2);
            }
            value16.close();
            resolve2({
              pid: pid2,
            });
          }
        };
        value16.on("line", (filePath: string = "") => {
          try {
            const parsed = asRecord(parseJsonUnknown(filePath));
            const parsedPid = parsed == null ? undefined : parsed.pid;
            if (typeof parsedPid !== "number" || !Number.isSafeInteger(parsedPid) || parsedPid <= 0) {
              throw new AppError("PTY_PROCESS_ADAPTER_ERROR", "Invalid PTY process id");
            }
            handler(parsedPid);
          } catch (err4) {
            handler(0);
          }
        });
        setTimeout2 = setTimeout(() => handler(0), 3000);
      });
    }
    override async createProcess(value17: InstancePtyTarget): Promise<void> {
      this.assertStartable(value17);
      this.ensureWorkingDirectory(value17);
      log.default.info(
        (0, i18n.$t)("TXT_CODE_pty_start.startPty", {
          source: "",
        })
      );
      if (!(await this.redirectWhenPtyUnavailable(value17))) {
        return;
      }
      const ptyCommandList = this.ptyCommandList(value17);
      if (ptyCommandList.length === 0) {
        return value17.failure(new Utils((0, i18n.$t)("TXT_CODE_pty_start.cmdEmpty")));
      }
      const stat2 = await (0, utils2.getRunAsUserParams)(value17);
      const pipeName3 = this.createPipeName(stat2);
      const ptyParameters = this.ptyParameters(value17, ptyCommandList, pipeName3);
      this.writeStartLog(value17, ptyCommandList, ptyParameters, stat2);
      this.printRunAsHint(value17, stat2);
      const spawnPty = this.spawnPty(value17, ptyParameters, stat2);
      if (!spawnPty || !spawnPty.pid) {
        value17.println(
          "ERROR",
          (0, i18n.$t)("TXT_CODE_pty_start.pidErr", {
            startCommand: value17.config.startCommand,
            path: paths.PTY_PATH,
            params: JSON.stringify(ptyParameters),
          })
        );
        throw new Utils((0, i18n.$t)("TXT_CODE_pty_start.instanceStartErr"));
      }
      const ptySubProcessConfig = await this.readPtySubProcessConfig(spawnPty);
      const GoPtyProcessAdapter2 = new GoPtyProcessAdapter(
        spawnPty,
        ptySubProcessConfig.pid,
        pipeName3,
        stat2.uid,
        this.clock
      );
      if (spawnPty.exitCode !== null || GoPtyProcessAdapter2.pid == null || GoPtyProcessAdapter2.pid === 0) {
        value17.println(
          "ERROR",
          (0, i18n.$t)("TXT_CODE_pty_start.pidErr", {
            startCommand: value17.config.startCommand,
            path: paths.PTY_PATH,
            params: JSON.stringify(ptyParameters),
          })
        );
        await GoPtyProcessAdapter2.destroy();
        throw new Utils((0, i18n.$t)("TXT_CODE_pty_start.instanceStartErr"));
      }
      try {
        await GoPtyProcessAdapter2.ready();
      } catch (err5) {
        await GoPtyProcessAdapter2.destroy();
        throw err5;
      }
      value17.started(GoPtyProcessAdapter2);
      log.default.info(
        (0, i18n.$t)("TXT_CODE_pty_start.startSuccess", {
          instanceUuid: value17.instanceUuid,
          pid: ptySubProcessConfig.pid,
        })
      );
      value17.println("INFO", (0, i18n.$t)("TXT_CODE_pty_start.startEmulatedTerminal"));
      value17.println("INFO", (0, i18n.$t)("TXT_CODE_b50ffba8"));
    }
    assertStartable(value22: InstancePtyTarget) {
      if (!value22.config.startCommand || !value22.hasCwdPath() || !value22.config.ie || !value22.config.oe) {
        throw new Utils((0, i18n.$t)("TXT_CODE_pty_start.cmdErr"));
      }
    }
    ensureWorkingDirectory(value23: InstancePtyTarget) {
      const targetPath = value23.absoluteCwdPath();
      if (!fsExtra.existsSync(targetPath)) {
        fsExtra.mkdirpSync(targetPath);
      }
      if (!path.isAbsolute(path.normalize(targetPath))) {
        throw new Utils((0, i18n.$t)("TXT_CODE_pty_start.mustAbsolutePath"));
      }
    }
    async redirectWhenPtyUnavailable(value24: InstancePtyTarget): Promise<boolean> {
      return (
        !!fsExtra.existsSync(paths.PTY_PATH) ||
        (value24.println("ERROR", (0, i18n.$t)("TXT_CODE_pty_start.startErr")),
        (value24.config.terminalOption.pty = false),
        await value24.forceExecDefault?.(),
        await value24.execPreset("start"),
        false)
      );
    }
    ptyCommandList(value25: InstancePtyTarget) {
      const textParams = value25.parseTextParams(value25.config.startCommand);
      if (os.platform() === "win32") {
        return [textParams];
      } else {
        return (0, commandStringToArray.commandStringToArray)(textParams);
      }
    }
    createPipeName(stat3: RunAsUserParams) {
      let getuid;
      const v4 = this.random.uuid();
      if (os.platform() === "win32") {
        return "\\\\.\\pipe\\flymanager-" + v4;
      }
      const uid = stat3.uid;
      const gid = stat3.gid;
      if (
        typeof uid !== "number" ||
        typeof gid !== "number" ||
        !Number.isInteger(uid) ||
        !Number.isInteger(gid) ||
        uid <= 0 ||
        gid < 0
      ) {
        throw new Utils("PTY isolation requires a resolved non-root runAs UID/GID");
      }
      const tmpFlymanagerInstancePipe = "/tmp/flymanager-instance-pipe";
      fsExtra.mkdirSync(tmpFlymanagerInstancePipe, {
        recursive: true,
        mode: 457,
      });
      this.assertPipeDirectory(
        tmpFlymanagerInstancePipe,
        (getuid = process.getuid) === null || getuid === undefined ? undefined : getuid.call(process),
        false
      );
      const targetPath2 = tmpFlymanagerInstancePipe + "/uid-" + uid;
      if (!fsExtra.existsSync(targetPath2)) {
        fsExtra.mkdirSync(targetPath2, {
          mode: 448,
        });
        fsExtra.chownSync(targetPath2, uid, gid);
      }
      this.assertPipeDirectory(targetPath2, uid, true);
      return targetPath2 + "/pipe-" + v4;
    }
    assertPipeDirectory(targetPath3: string, value27: unknown, value28: boolean) {
      const stat4 = fsExtra.lstatSync(targetPath3);
      const value29 = value28 ? !!(stat4.mode & 63) : !!(stat4.mode & 18) || !(stat4.mode & 1);
      if (
        !stat4.isDirectory() ||
        stat4.isSymbolicLink() ||
        (value27 != null && Number(stat4.uid) !== value27) ||
        value29
      ) {
        throw new Utils("PTY isolation requires protected per-user pipe directories");
      }
    }
    ptyParameters(value30: InstancePtyTarget, value31: string[], value32: string) {
      return [
        "-size",
        value30.config.terminalOption.ptyWindowCol + "," + value30.config.terminalOption.ptyWindowRow,
        "-coder",
        value30.config.oe,
        "-dir",
        value30.absoluteCwdPath(),
        "-fifo",
        value32,
        "-cmd",
        JSON.stringify(value31),
      ];
    }
    writeStartLog(value33: InstancePtyTarget, value34: string[], value35: string[], value36: { runAsName?: unknown }) {
      log.default.info("----------------");
      log.default.info(
        (0, i18n.$t)("TXT_CODE_pty_start.sourceRequest", {
          source: "",
        })
      );
      log.default.info(
        (0, i18n.$t)("TXT_CODE_pty_start.instanceUuid", {
          instanceUuid: value33.instanceUuid,
        })
      );
      log.default.info(
        (0, i18n.$t)("TXT_CODE_pty_start.startCmd", {
          cmd: JSON.stringify((0, logSanitize.summarizeCommandForLog)(value34)),
        })
      );
      log.default.info(
        (0, i18n.$t)("TXT_CODE_pty_start.ptyPath", {
          path: paths.PTY_PATH,
        })
      );
      log.default.info(
        (0, i18n.$t)("TXT_CODE_pty_start.ptyParams", {
          param: JSON.stringify((0, logSanitize.summarizeCommandForLog)(value35)),
        })
      );
      log.default.info(
        (0, i18n.$t)("TXT_CODE_pty_start.ptyCwd", {
          cwd: value33.absoluteCwdPath(),
        })
      );
      log.default.info(
        (0, i18n.$t)("TXT_CODE_general_start.runAs", {
          user: value36.runAsName,
        })
      );
      log.default.info("----------------");
    }
    printRunAsHint(value37: InstancePtyTarget, value38: { isEnableRunAs?: boolean; runAsName?: unknown }) {
      if (value38.isEnableRunAs) {
        value37.println(
          "INFO",
          (0, i18n.$t)("TXT_CODE_ba09da46", {
            name: value38.runAsName,
          })
        );
      }
    }
    spawnPty(value39: InstancePtyTarget, value40: string[], value41: RunAsUserParams) {
      return this.processPort.spawn(paths.PTY_PATH, value40, {
        ...value41,
        cwd: path.dirname(paths.PTY_PATH),
        stdio: "pipe",
        windowsHide: true,
        env: value39.generateEnv(),
        detached: false,
      });
    }
  }
  __fly_exp_1 = Utils2;
}
const __fly_api = {
  GoPtyProcessAdapter: __fly_exp_0,
  default: __fly_exp_1,
};
export default __fly_api;
