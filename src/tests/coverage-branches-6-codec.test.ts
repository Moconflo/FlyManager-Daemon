/**
 * 覆盖率补充测试：files/archive/archive-codec 的参数校验、工具失败与回退分支。
 *
 * 外部归档工具通过替换 ProcessWrapper.prototype.start 与 child_process.execFile 模拟；
 * archive-security 的文件系统步骤与 is-zip-format 替换为记录桩，只使用临时目录保存中间目录。
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface ArchiveOptions {
  maxEntries: number;
  maxExpandedBytes: number;
  maxExpansionRatio: number;
  allowLegacyNonZipExtraction?: boolean;
}

interface ArchiveSecurityModule {
  assertExtractedTreeSafe(root: string, destination: string, options: ArchiveOptions): Promise<void>;
  copyArchiveSourceToIsolation(source: string, destination: string, maxBytes: number): Promise<void>;
  freezeCompressionSources(
    sources: string[],
    staging: string,
    options: ArchiveOptions,
    allowDirectories: boolean
  ): Promise<{ stagedSources: string[]; entryCount: number; expandedBytes: number }>;
  installIsolatedArchive(source: string, destination: string, maxBytes: number, owner: unknown): Promise<void>;
  inspectZipArchive(
    archivePath: string,
    destination: string,
    options: ArchiveOptions
  ): Promise<{ entryCount: number; expandedBytes: number; compressedBytes: number }>;
  mergeIsolatedTree(staging: string, destination: string, options: ArchiveOptions, owner?: unknown): Promise<void>;
}

interface IsZipFormatModule {
  isZipFormat(filePath: string): boolean;
  isMultiVolume(filePath: string): boolean;
  getFileExtension(filePath: string): string;
  check7zipStatus(): Promise<boolean>;
}

interface ProcessWrapperInstance {
  args: string[];
  code: string;
}

interface ProcessWrapperModule {
  ProcessWrapper: {
    prototype: {
      start(this: ProcessWrapperInstance): Promise<boolean>;
    };
  };
}

interface ExecFileCallback {
  (err: unknown, stdout: unknown, stderr: unknown): void;
}

interface ChildProcessModule {
  execFile(file: string, args: string[], options: unknown, callback: ExecFileCallback): void;
}

interface ConfigModule {
  createGlobalConfiguration(): {
    config: {
      archiveSecurity: ArchiveOptions;
    };
  };
}

interface ArchiveCodecModule {
  compress(
    filePath: string,
    items: string[],
    encoding: string,
    options?: { allowDirectories?: boolean; trustedOwner?: unknown },
    globalConfiguration?: unknown
  ): Promise<boolean>;
  decompress(
    value: string,
    filePath: string,
    code?: string,
    owner?: unknown,
    globalConfiguration?: unknown
  ): Promise<boolean>;
}

const archiveSecurity = api<ArchiveSecurityModule>("files/archive/archive-security");
const isZipFormatModule = api<IsZipFormatModule>("files/archive/is-zip-format");
const processWrapperModule = api<ProcessWrapperModule>("instances/lifecycle/start-error-process");
const configModule = api<ConfigModule>("platform/global-config");
const globalConfiguration = configModule.createGlobalConfiguration();
const childProcess = requireCjs("child_process") as ChildProcessModule;
const rawCodec = api<ArchiveCodecModule>("files/archive/archive-codec");
const codec: ArchiveCodecModule = {
  compress: (filePath, items, encoding, options) =>
    rawCodec.compress(filePath, items, encoding, options, globalConfiguration),
  decompress: (value, filePath, code, owner) => rawCodec.decompress(value, filePath, code, owner, globalConfiguration),
};

const originalArchive = {
  assertExtractedTreeSafe: archiveSecurity.assertExtractedTreeSafe,
  copyArchiveSourceToIsolation: archiveSecurity.copyArchiveSourceToIsolation,
  freezeCompressionSources: archiveSecurity.freezeCompressionSources,
  installIsolatedArchive: archiveSecurity.installIsolatedArchive,
  inspectZipArchive: archiveSecurity.inspectZipArchive,
  mergeIsolatedTree: archiveSecurity.mergeIsolatedTree,
};
const originalIsZip = {
  isZipFormat: isZipFormatModule.isZipFormat,
  isMultiVolume: isZipFormatModule.isMultiVolume,
  getFileExtension: isZipFormatModule.getFileExtension,
  check7zipStatus: isZipFormatModule.check7zipStatus,
};
const originalProcessStart = processWrapperModule.ProcessWrapper.prototype.start;
const originalExecFile = childProcess.execFile;
const originalArchiveSecurityConfig = globalConfiguration.config.archiveSecurity;

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fly-c2-codec-"));
const archivePath = path.join(root, "source.zip");
const destinationDir = path.join(root, "destination");
fs.mkdirSync(destinationDir, { recursive: true });

const state = {
  assertCalls: [] as unknown[][],
  copyCalls: [] as unknown[][],
  freezeCalls: [] as unknown[][],
  installCalls: [] as unknown[][],
  inspectCalls: [] as unknown[][],
  mergeCalls: [] as unknown[][],
  freezeResult: { stagedSources: [path.join(root, "staged.txt")], entryCount: 1, expandedBytes: 4 },
  assertThrows: false,
  copyThrows: false,
  freezeThrows: false,
  installThrows: false,
  inspectThrows: false,
  mergeThrows: false,
  isZip: (_filePath: string): boolean => true,
  isMultiVolume: (_filePath: string): boolean => false,
  fileExtension: ".zip",
  check7zip: async (): Promise<boolean> => true,
  isZipCalls: [] as string[],
  check7zipCalls: 0,
  startImpl: async (): Promise<boolean> => true,
  startCalls: [] as Array<{ args: string[]; code: string }>,
  execCalls: [] as Array<{ file: string; args: string[] }>,
  execErr: null as unknown,
  execStdout: "Everything is Ok" as unknown,
  execStderr: "" as unknown,
  allowLegacy: false,
};

function installStubs(): void {
  archiveSecurity.assertExtractedTreeSafe = async (
    rootPath: string,
    destination: string,
    options: ArchiveOptions
  ): Promise<void> => {
    state.assertCalls.push([rootPath, destination, options]);
    if (state.assertThrows) throw new Error("assert tree failed");
  };
  archiveSecurity.copyArchiveSourceToIsolation = async (
    source: string,
    destination: string,
    maxBytes: number
  ): Promise<void> => {
    state.copyCalls.push([source, destination, maxBytes]);
    if (state.copyThrows) throw new Error("copy failed");
  };
  archiveSecurity.freezeCompressionSources = async (
    sources: string[],
    staging: string,
    options: ArchiveOptions,
    allowDirectories: boolean
  ): Promise<{ stagedSources: string[]; entryCount: number; expandedBytes: number }> => {
    state.freezeCalls.push([sources, staging, options, allowDirectories]);
    if (state.freezeThrows) throw new Error("freeze failed");
    return state.freezeResult;
  };
  archiveSecurity.installIsolatedArchive = async (
    source: string,
    destination: string,
    maxBytes: number,
    owner: unknown
  ): Promise<void> => {
    state.installCalls.push([source, destination, maxBytes, owner]);
    if (state.installThrows) throw new Error("install failed");
  };
  archiveSecurity.inspectZipArchive = async (
    file: string,
    destination: string,
    options: ArchiveOptions
  ): Promise<{ entryCount: number; expandedBytes: number; compressedBytes: number }> => {
    state.inspectCalls.push([file, destination, options]);
    if (state.inspectThrows) throw new Error("inspect failed");
    return { entryCount: 1, expandedBytes: 4, compressedBytes: 4 };
  };
  archiveSecurity.mergeIsolatedTree = async (
    staging: string,
    destination: string,
    options: ArchiveOptions,
    owner?: unknown
  ): Promise<void> => {
    state.mergeCalls.push([staging, destination, options, owner]);
    if (state.mergeThrows) throw new Error("merge failed");
  };
  isZipFormatModule.isZipFormat = (filePath: string): boolean => {
    state.isZipCalls.push(filePath);
    return state.isZip(filePath);
  };
  isZipFormatModule.isMultiVolume = (filePath: string): boolean => state.isMultiVolume(filePath);
  isZipFormatModule.getFileExtension = (_filePath: string): string => state.fileExtension;
  isZipFormatModule.check7zipStatus = async (): Promise<boolean> => {
    state.check7zipCalls += 1;
    return await state.check7zip();
  };
  processWrapperModule.ProcessWrapper.prototype.start = function start(this: ProcessWrapperInstance): Promise<boolean> {
    state.startCalls.push({ args: [...this.args], code: this.code });
    return state.startImpl();
  };
  childProcess.execFile = (file: string, args: string[], _options: unknown, callback: ExecFileCallback): void => {
    state.execCalls.push({ file, args });
    callback(state.execErr, state.execStdout, state.execStderr);
  };
}

function installConfig(): void {
  globalConfiguration.config.archiveSecurity = {
    maxEntries: 100,
    maxExpandedBytes: 1024 * 1024,
    maxExpansionRatio: 200,
    allowLegacyNonZipExtraction: state.allowLegacy,
  };
}

function resetState(allowLegacy = false): void {
  state.assertCalls = [];
  state.copyCalls = [];
  state.freezeCalls = [];
  state.installCalls = [];
  state.inspectCalls = [];
  state.mergeCalls = [];
  state.freezeResult = { stagedSources: [path.join(root, "staged.txt")], entryCount: 1, expandedBytes: 4 };
  state.assertThrows = false;
  state.copyThrows = false;
  state.freezeThrows = false;
  state.installThrows = false;
  state.inspectThrows = false;
  state.mergeThrows = false;
  state.isZip = () => true;
  state.isMultiVolume = () => false;
  state.fileExtension = ".zip";
  state.check7zip = async (): Promise<boolean> => true;
  state.isZipCalls = [];
  state.check7zipCalls = 0;
  state.startImpl = async (): Promise<boolean> => true;
  state.startCalls = [];
  state.execCalls = [];
  state.execErr = null;
  state.execStdout = "Everything is Ok";
  state.execStderr = "";
  state.allowLegacy = allowLegacy;
  installConfig();
}

installStubs();

beforeEach(() => {
  resetState();
});

afterAll(() => {
  archiveSecurity.assertExtractedTreeSafe = originalArchive.assertExtractedTreeSafe;
  archiveSecurity.copyArchiveSourceToIsolation = originalArchive.copyArchiveSourceToIsolation;
  archiveSecurity.freezeCompressionSources = originalArchive.freezeCompressionSources;
  archiveSecurity.installIsolatedArchive = originalArchive.installIsolatedArchive;
  archiveSecurity.inspectZipArchive = originalArchive.inspectZipArchive;
  archiveSecurity.mergeIsolatedTree = originalArchive.mergeIsolatedTree;
  isZipFormatModule.isZipFormat = originalIsZip.isZipFormat;
  isZipFormatModule.isMultiVolume = originalIsZip.isMultiVolume;
  isZipFormatModule.getFileExtension = originalIsZip.getFileExtension;
  isZipFormatModule.check7zipStatus = originalIsZip.check7zipStatus;
  processWrapperModule.ProcessWrapper.prototype.start = originalProcessStart;
  childProcess.execFile = originalExecFile;
  globalConfiguration.config.archiveSecurity = originalArchiveSecurityConfig;
  fs.rmSync(root, { recursive: true, force: true });
});

describe("覆盖率补充：archive-codec compress", () => {
  it("校验非法名称、空源、输出与源相同", async () => {
    await expect(codec.compress(archivePath, ['bad"name'], "utf-8")).rejects.toThrow();
    await expect(codec.compress(archivePath, [], "utf-8")).rejects.toThrow();
    const samePath = path.join(root, "same.zip");
    await expect(codec.compress(samePath, [samePath], "utf-8")).rejects.toThrow(
      /archive output cannot also be a compression source/
    );
  });

  it("覆盖成功、空 stagedSources、工具返回 false、抛错、冻结/安装失败", async () => {
    await expect(codec.compress(archivePath, [path.join(root, "source.txt")], "utf-8")).resolves.toBe(true);
    expect(state.freezeCalls).toHaveLength(1);
    expect(state.assertCalls).toHaveLength(1);
    expect(state.installCalls).toHaveLength(1);
    expect(state.startCalls[0]?.args.join(" ")).toContain("--mode=1");

    state.freezeResult = { stagedSources: [], entryCount: 0, expandedBytes: 0 };
    await expect(codec.compress(archivePath, [path.join(root, "source.txt")], "utf-8")).rejects.toThrow();

    state.freezeResult = { stagedSources: [path.join(root, "staged.txt")], entryCount: 1, expandedBytes: 4 };
    state.startImpl = async (): Promise<boolean> => false;
    await expect(codec.compress(archivePath, [path.join(root, "source.txt")], "utf-8")).rejects.toThrow(
      /did not produce an archive/
    );

    state.startImpl = async (): Promise<boolean> => {
      throw new Error("process spawn failed");
    };
    await expect(codec.compress(archivePath, [path.join(root, "source.txt")], "utf-8")).rejects.toThrow(
      /process spawn failed/
    );

    state.startImpl = async (): Promise<boolean> => true;
    state.freezeThrows = true;
    await expect(codec.compress(archivePath, [path.join(root, "source.txt")], "utf-8")).rejects.toThrow(
      /freeze failed/
    );
    state.freezeThrows = false;
    state.installThrows = true;
    await expect(codec.compress(archivePath, [path.join(root, "source.txt")], "utf-8")).rejects.toThrow(
      /install failed/
    );
  });
});

describe("覆盖率补充：archive-codec decompress gating", () => {
  it("非 zip 默认禁用、legacy 可用性检查与传统提取成功", async () => {
    state.isZip = () => false;
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow(/7z\/RAR extraction is disabled/);

    resetState(true);
    state.isZip = () => false;
    state.check7zip = async (): Promise<boolean> => false;
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow(
      /legacy archive extractor is unavailable/
    );

    resetState(true);
    state.isZip = () => false;
    state.check7zip = async (): Promise<boolean> => true;
    await expect(codec.decompress(archivePath, destinationDir)).resolves.toBe(true);
    expect(state.assertCalls).toHaveLength(1);
    expect(state.mergeCalls).toHaveLength(1);

    state.execStdout = "ERRORS:\nplain";
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow();
  });

  it("zip 且 7zip 可用时提取失败回退到 golang zip；MultiVolume 与失败回退", async () => {
    await expect(codec.decompress(archivePath, destinationDir)).resolves.toBe(true);
    expect(state.startCalls).toHaveLength(0);

    state.execStdout = "ERRORS: broken";
    await expect(codec.decompress(archivePath, destinationDir)).resolves.toBe(true);
    expect(state.startCalls).toHaveLength(1);
    expect(state.startCalls[0]?.args.join(" ")).toContain("--mode=2");

    state.execStdout = "ERRORS: broken";
    state.isMultiVolume = () => true;
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow();

    state.isMultiVolume = () => false;
    state.startImpl = async (): Promise<boolean> => {
      throw new Error("zip tool failed");
    };
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow(/zip tool failed/);

    state.startImpl = async (): Promise<boolean> => true;
    state.check7zip = async (): Promise<boolean> => false;
    await expect(codec.decompress(archivePath, destinationDir)).resolves.toBe(true);

    state.check7zip = async (): Promise<boolean> => {
      throw new Error("check failed");
    };
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow(/check failed/);
  });

  it("7zip 提取失败且回退也失败时抛错；inspect/merge 失败", async () => {
    state.execStdout = "ERRORS: broken";
    state.startImpl = async (): Promise<boolean> => {
      throw new Error("fallback failed");
    };
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow(/fallback failed/);

    resetState();
    state.inspectThrows = true;
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow(/inspect failed/);

    resetState();
    state.mergeThrows = true;
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow(/merge failed/);
  });
});

describe("覆盖率补充：archive-codec 7zip 输出解析与错误分类", () => {
  it("解析不同 stdout 标记、对象形式与超长错误行", async () => {
    const stdoutCases: unknown[] = [
      "Everything is Ok",
      "ok first line\nok second line",
      "ERRORS:\nERROR: boom",
      "ERRORS:\nERROR: " + "x".repeat(150),
      "ERRORS:\nplain line",
      "Missing volume: file.001",
      "Data Error",
      "Open Errors",
      "Archives with Errors:",
      { stdout: "Everything is Ok", stderr: "warning text" },
    ];
    for (const stdout of stdoutCases) {
      state.execStdout = stdout;
      state.execStderr = "";
      state.execErr = null;
      await expect(codec.decompress(archivePath, destinationDir)).resolves.toBe(true);
    }

    state.execStdout = "Everything is Ok";
    state.execStderr = "some warning";
    await expect(codec.decompress(archivePath, destinationDir)).resolves.toBe(true);

    state.execStdout = "ok\nline";
    state.execStderr = "some warning";
    await expect(codec.decompress(archivePath, destinationDir)).resolves.toBe(true);
  });

  it("execFile 错误分类：错误对象及非 Error 值", async () => {
    const errors: unknown[] = [
      new Error("Missing volume"),
      new Error("timeout"),
      new Error("ENOENT"),
      new Error("Command failed"),
      new Error("unknown failure"),
      "string failure",
    ];
    for (const error of errors) {
      state.execErr = error;
      state.execStdout = "";
      state.execStderr = "";
      state.startImpl = async (): Promise<boolean> => true;
      await expect(codec.decompress(archivePath, destinationDir)).resolves.toBe(true);
    }
  });

  it("zip 判定在隔离副本上失败、legacy 提取失败与 callback 校验", async () => {
    const originalIsZip = state.isZip;
    state.isZip = (filePath: string): boolean => filePath === archivePath && originalIsZip(filePath);
    state.check7zip = async (): Promise<boolean> => false;
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow();

    resetState(true);
    state.isZip = () => false;
    state.check7zip = async (): Promise<boolean> => true;
    state.execErr = new Error("Command failed");
    state.startImpl = async (): Promise<boolean> => {
      throw new Error("fallback failed");
    };
    await expect(codec.decompress(archivePath, destinationDir)).rejects.toThrow(/解压/);

    await expect(codec.decompress('bad"path', destinationDir)).rejects.toThrow();
  });
});
