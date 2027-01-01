/**
 * 覆盖率补充：scheduling/steam-cmd 的下载安全校验、流错误清理与初始化分支。
 *
 * axios/fs-extra 通过 require.cache 替换为内存替身；文件管理器与日志、路径模块使用
 * 独立模块根目录替身。所有工作目录均为 os.tmpdir 下的临时目录。
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import axiosModule from "axios";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Readable } from "node:stream";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const realDist = path.join(process.cwd(), "dist", "ts");
const targetSpec = "scheduling/steam-cmd";
const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "c2-steam-cmd-root-"));
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "c2-steam-cmd-work-"));
const originalCwd = process.cwd();
process.chdir(workDir);
const libDir = path.join(workDir, "lib");
const archivePath = path.join(libDir, "tmp_steamcmd.zip");

function writeModule(spec: string, source: string): void {
  const file = path.join(fixtureRoot, ...spec.split("/")) + ".js";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, source, "utf8");
}

const targetFile = path.join(fixtureRoot, ...targetSpec.split("/")) + ".js";
fs.mkdirSync(path.dirname(targetFile), { recursive: true });
fs.symlinkSync(path.join(realDist, ...targetSpec.split("/")) + ".js", targetFile);
const fileSystemAdapter = path.join(fixtureRoot, "platform", "file-system.js");
fs.mkdirSync(path.dirname(fileSystemAdapter), { recursive: true });
fs.symlinkSync(path.join(realDist, "platform", "file-system.js"), fileSystemAdapter);

writeModule(
  "shared/app-error",
  String.raw`
class AppError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
export default { AppError: AppError };
`
);
writeModule(
  "platform/pty-path-frpc",
  String.raw`
export default {
  STEAM_CMD_PATH: "/steam/cmd",
  SYSTEM_TYPE: "linux",
  WINDOWS_STEAM_CMD_URL: "https://steam.example/steamcmd.zip"
};
`
);
writeModule(
  "platform/log4js-max-log",
  String.raw`
const state = { infos: [], warns: [], errors: [] };
export default {
  state: state,
  default: {
    info: function () { state.infos.push(Array.prototype.slice.call(arguments)); },
    warn: function () { state.warns.push(Array.prototype.slice.call(arguments)); },
    error: function () { state.errors.push(Array.prototype.slice.call(arguments)); }
  }
};
`
);
writeModule(
  "files/manager/file-manager",
  String.raw`
import * as stream from "node:stream";
const state = {
  constructs: [],
  deletes: [],
  createCalls: [],
  unzips: [],
  written: [],
  deleteError: null,
  createError: null,
  unzipError: null
};
class FakeFileManager {
  constructor() { state.constructs.push(Array.prototype.slice.call(arguments)); }
  async delete(target) {
    state.deletes.push(target);
    if (state.deleteError) throw state.deleteError;
  }
  async createWriteStream(target) {
    state.createCalls.push(target);
    if (state.createError) throw state.createError;
    return new stream.Writable({
      write: function (chunk, encoding, callback) {
        state.written.push(Buffer.from(chunk));
        callback();
      }
    });
  }
  async unzip(archive, target, code) {
    state.unzips.push({ archive: archive, target: target, code: code });
    if (state.unzipError) throw state.unzipError;
  }
}
export default { state: state, default: FakeFileManager };
`
);

interface FakeStat {
  isSymbolicLink(): boolean;
  isFile(): boolean;
  isDirectory(): boolean;
  nlink: number;
}

interface FsExtraState {
  mkdirCalls: Array<{ target: string; options: unknown }>;
  lstatByPath: Map<string, FakeStat>;
  existing: Set<string>;
  chmodCalls: Array<{ target: string; mode: number }>;
  removeCalls: string[];
}
interface FsExtraFake {
  mkdirSync(target: string, options?: unknown): void;
  lstatSync(target: string): FakeStat;
  existsSync(target: string): boolean;
  chmod(target: string, mode: number): Promise<void>;
  remove(target: string): Promise<void>;
}

const fsState: FsExtraState = {
  mkdirCalls: [],
  lstatByPath: new Map(),
  existing: new Set(),
  chmodCalls: [],
  removeCalls: [],
};
const fakeFsExtra: FsExtraFake = {
  mkdirSync(target, options): void {
    fsState.mkdirCalls.push({ target, options });
  },
  lstatSync(target): FakeStat {
    const stat = fsState.lstatByPath.get(target);
    if (!stat) throw Object.assign(new Error("ENOENT: " + target), { code: "ENOENT" });
    return stat;
  },
  existsSync(target): boolean {
    return fsState.existing.has(target);
  },
  chmod(target, mode): Promise<void> {
    fsState.chmodCalls.push({ target, mode });
    return Promise.resolve();
  },
  remove(target): Promise<void> {
    fsState.removeCalls.push(target);
    return Promise.resolve();
  },
};

interface AxiosResponseLike {
  headers: Record<string, string | string[] | undefined>;
  data: Readable;
}
interface AxiosState {
  calls: Array<Record<string, unknown>>;
  handler: ((config: Record<string, unknown>) => Promise<AxiosResponseLike>) | null;
}
const axiosState: AxiosState = { calls: [], handler: null };
const fakeAxios = async (config: Record<string, unknown>): Promise<AxiosResponseLike> => {
  axiosState.calls.push(config);
  if (!axiosState.handler) throw new Error("no axios handler configured");
  return await axiosState.handler(config);
};

const axiosRequestSpy = vi
  .spyOn(axiosModule, "request")
  .mockImplementation(fakeAxios as unknown as typeof axiosModule.request);
const requireCache = requireCjs.cache as unknown as Record<string, unknown>;
const fsExtraPath = requireCjs.resolve("fs-extra");
const originalFsExtraCache = requireCache[fsExtraPath];
requireCache[fsExtraPath] = {
  id: fsExtraPath,
  filename: fsExtraPath,
  loaded: true,
  exports: fakeFsExtra,
  children: [],
  paths: [],
};

const req = runtime.createIsolatedTestLoader({ entry: targetSpec }, fixtureRoot);

interface SteamModule {
  MAX_STEAM_CMD_ARCHIVE_BYTES: number;
  prepareSteamArchivePath(): string;
  downloadSteam(url: string, globalConfiguration?: unknown, httpClient?: unknown): Promise<string>;
  initSteamCmd(globalConfiguration?: unknown, httpClient?: unknown): Promise<void>;
}
interface FileManagerMockModule {
  state: {
    constructs: unknown[][];
    deletes: string[];
    createCalls: string[];
    unzips: Array<{ archive: string; target: string; code: string }>;
    written: Buffer[];
    deleteError: Error | null;
    createError: Error | null;
    unzipError: Error | null;
  };
}

const steam = req(targetSpec) as SteamModule;
const globalConfiguration = { config: { maxZipFileSize: 200, archiveSecurity: {} } };
const rawDownloadSteam = steam.downloadSteam;
steam.downloadSteam = (url: string) => rawDownloadSteam(url, globalConfiguration, axiosModule);
const rawInitSteamCmd = steam.initSteamCmd;
steam.initSteamCmd = () => rawInitSteamCmd(globalConfiguration, axiosModule);
const pathsModule = req("platform/pty-path-frpc") as {
  STEAM_CMD_PATH: string;
  SYSTEM_TYPE: string;
  WINDOWS_STEAM_CMD_URL: string;
};
const logModule = req("platform/log4js-max-log") as {
  state: { infos: unknown[][]; warns: unknown[][]; errors: unknown[][] };
};
const fileManagerModule = req("files/manager/file-manager") as FileManagerMockModule;
const managerState = fileManagerModule.state;

afterAll(() => {
  process.chdir(originalCwd);
  axiosRequestSpy.mockRestore();
  if (originalFsExtraCache === undefined) delete requireCache[fsExtraPath];
  else requireCache[fsExtraPath] = originalFsExtraCache;
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
  fs.rmSync(workDir, { recursive: true, force: true });
});

beforeEach(() => {
  fsState.mkdirCalls.length = 0;
  fsState.lstatByPath.clear();
  fsState.existing.clear();
  fsState.chmodCalls.length = 0;
  fsState.removeCalls.length = 0;
  axiosState.calls.length = 0;
  axiosState.handler = null;
  logModule.state.infos.length = 0;
  logModule.state.warns.length = 0;
  logModule.state.errors.length = 0;
  managerState.constructs.length = 0;
  managerState.deletes.length = 0;
  managerState.createCalls.length = 0;
  managerState.unzips.length = 0;
  managerState.written.length = 0;
  managerState.deleteError = null;
  managerState.createError = null;
  managerState.unzipError = null;
  pathsModule.STEAM_CMD_PATH = "/steam/cmd";
  pathsModule.SYSTEM_TYPE = "linux";
  pathsModule.WINDOWS_STEAM_CMD_URL = "https://steam.example/steamcmd.zip";
  fsState.lstatByPath.set(libDir, makeStat({ directory: true }));
});

function makeStat(options: { symlink?: boolean; file?: boolean; directory?: boolean; nlink?: number }): FakeStat {
  return {
    nlink: options.nlink ?? 1,
    isSymbolicLink: () => options.symlink === true,
    isFile: () => options.file === true,
    isDirectory: () => options.directory === true,
  };
}

function streamResponse(
  headers: Record<string, string | string[] | undefined> = {},
  data: Readable = Readable.from([Buffer.from("payload")])
): AxiosResponseLike {
  return { headers, data };
}

describe("覆盖率补充：steam-cmd downloadSteam", () => {
  it("目录与非安全归档路径拦截", async () => {
    fsState.lstatByPath.set(libDir, makeStat({ symlink: true, directory: true }));
    await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(
      /SteamCMD archive directory is not safe/
    );
    fsState.lstatByPath.set(libDir, makeStat({ directory: false }));
    await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(
      /SteamCMD archive directory is not safe/
    );

    fsState.lstatByPath.set(libDir, makeStat({ directory: true }));
    fsState.existing.add(archivePath);
    axiosState.handler = async () => streamResponse({});
    const unsafeStats = [
      makeStat({ symlink: true, file: true }),
      makeStat({ file: false }),
      makeStat({ file: true, nlink: 2 }),
    ];
    for (const stat of unsafeStats) {
      fsState.lstatByPath.set(archivePath, stat);
      await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(
        /SteamCMD archive path is not safe/
      );
    }
    expect(managerState.deletes).toHaveLength(0);
  });

  it("content-length 缺失/数组/空值/非法/超限", async () => {
    const headersList: Array<Record<string, string | string[] | undefined>> = [
      {},
      { "content-length": "" },
      { "content-length": ["8"] },
    ];
    for (const headers of headersList) {
      axiosState.handler = async () => streamResponse(headers);
      await expect(steam.downloadSteam("https://steam.example/a.zip")).resolves.toBe(archivePath);
    }

    axiosState.handler = async () => streamResponse({ "content-length": "abc" });
    await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(/invalid content length/);

    for (const value of ["134217729", "999999999999999999999"]) {
      axiosState.handler = async () => streamResponse({ "content-length": value });
      await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(
        /exceeds its download size limit/
      );
    }
    expect(fsState.chmodCalls).toHaveLength(3);
    expect(managerState.written.reduce((total, chunk) => total + chunk.length, 0)).toBeGreaterThan(0);
  });

  it("成功下载、覆盖已有归档并调用 chmod", async () => {
    axiosState.handler = async () => streamResponse({ "content-length": "7" });
    await expect(steam.downloadSteam("https://steam.example/a.zip")).resolves.toBe(archivePath);
    expect(fsState.mkdirCalls[0]).toEqual({
      target: libDir,
      options: { recursive: true, mode: 448 },
    });
    expect(managerState.written.map((chunk) => chunk.toString("utf8")).join("")).toBe("payload");
    expect(fsState.chmodCalls).toEqual([{ target: archivePath, mode: 493 }]);

    managerState.written.length = 0;
    managerState.deletes.length = 0;
    fsState.existing.add(archivePath);
    fsState.lstatByPath.set(archivePath, makeStat({ file: true }));
    await expect(steam.downloadSteam("https://steam.example/b.zip")).resolves.toBe(archivePath);
    expect(managerState.deletes).toEqual([path.relative(workDir, archivePath)]);
  });

  it("axios/流/创建写入器失败时清理并传播原错误", async () => {
    axiosState.handler = async () => {
      throw new Error("network down");
    };
    await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(/network down/);
    expect(managerState.deletes).toHaveLength(0);

    axiosState.handler = async () => ({
      headers: {},
      data: new Readable({
        read(): void {
          this.destroy(new Error("download stream failed"));
        },
      }),
    });
    await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(/download stream failed/);
    expect(managerState.deletes).toHaveLength(1);
    expect(logModule.state.warns).toHaveLength(0);

    managerState.deletes.length = 0;
    managerState.deleteError = new Error("cleanup failed");
    axiosState.handler = async () => ({
      headers: {},
      data: new Readable({
        read(): void {
          this.destroy(new Error("download stream failed"));
        },
      }),
    });
    await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(/download stream failed/);
    expect(managerState.deletes).toHaveLength(1);
    expect(logModule.state.warns).toHaveLength(1);

    managerState.deleteError = null;
    managerState.createError = new Error("create writer failed");
    axiosState.handler = async () => streamResponse({});
    await expect(steam.downloadSteam("https://steam.example/a.zip")).rejects.toThrow(/create writer failed/);
    expect(managerState.deletes).toHaveLength(1);
  });

  it("单块数据超过 128MB 上限时拒绝并清理半成品", async () => {
    managerState.createError = null;
    axiosState.handler = async () => ({
      headers: {},
      data: Readable.from([Buffer.alloc(134217729, 1)]),
    });
    await expect(steam.downloadSteam("https://steam.example/big.zip")).rejects.toThrow(
      /exceeds its download size limit/
    );
    expect(managerState.deletes).toHaveLength(1);
  });

  it("字符串分块按 encoding 计长并写入", async () => {
    managerState.written.length = 0;
    axiosState.handler = async () => ({
      headers: { "content-length": "3" },
      data: Readable.from(["abc"]),
    });
    await expect(steam.downloadSteam("https://steam.example/str.zip")).resolves.toBe(archivePath);
    expect(Buffer.concat(managerState.written).toString("utf8")).toBe("abc");
  });
});

describe("覆盖率补充：steam-cmd initSteamCmd", () => {
  async function initWith(win32: boolean, cmdPathExists: boolean, failDownload = false): Promise<void> {
    pathsModule.SYSTEM_TYPE = win32 ? "win32" : "linux";
    if (cmdPathExists) fsState.existing.add(pathsModule.STEAM_CMD_PATH);
    if (failDownload) {
      axiosState.handler = async () => {
        throw new Error("download failed");
      };
    } else {
      axiosState.handler = async () => streamResponse({});
    }
    await steam.initSteamCmd();
  }

  it("已安装、非 Windows 与 Windows 下载三路", async () => {
    await initWith(true, true);
    expect(axiosState.calls).toHaveLength(0);
    expect(logModule.state.errors).toHaveLength(0);
    expect(managerState.unzips).toHaveLength(0);

    fsState.existing.clear();
    fsState.mkdirCalls.length = 0;
    await initWith(false, false);
    expect(axiosState.calls).toHaveLength(0);
    expect(fsState.mkdirCalls).toHaveLength(0);

    fsState.existing.clear();
    fsState.mkdirCalls.length = 0;
    fsState.chmodCalls.length = 0;
    managerState.unzips.length = 0;
    fsState.removeCalls.length = 0;
    await initWith(true, false);
    expect(axiosState.calls).toHaveLength(1);
    expect(axiosState.calls[0]?.url).toBe("https://steam.example/steamcmd.zip");
    expect(managerState.unzips).toEqual([{ archive: archivePath, target: "lib", code: "utf-8" }]);
    expect(fsState.removeCalls).toEqual([archivePath]);
    expect(managerState.constructs).toContainEqual([process.cwd(), "utf-8", true, undefined, globalConfiguration]);
  });

  it("Windows 下载失败被记录而不抛出", async () => {
    await initWith(true, false, true);
    expect(logModule.state.errors).toHaveLength(1);
    expect(String(logModule.state.errors[0]?.[0])).toContain("Steam command line tool download failed");
  });
});
