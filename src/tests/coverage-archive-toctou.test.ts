/**
 * 覆盖率补充：archive-security 的 TOCTOU 竞态、平台分支与零压缩比路径。
 *
 * 仅使用 os.tmpdir 下的小目录树与 node:fs/promises 的受控替身模拟快照后目录被替换；
 * 不发起网络/进程，不触碰真实属主。
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type * as NodeFsp from "node:fs/promises";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const fsp = requireCjs("node:fs/promises") as typeof NodeFsp;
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
  inspectZipArchive(
    archivePath: string,
    destination: string,
    options: ArchiveOptions
  ): Promise<{ entryCount: number; expandedBytes: number; compressedBytes: number }>;
  assertExtractedTreeSafe(root: string, destination: string, options: ArchiveOptions): Promise<void>;
  copyArchiveSourceToIsolation(source: string, destination: string, maxBytes: number): Promise<void>;
  freezeCompressionSources(
    sources: string[],
    staging: string,
    options: ArchiveOptions,
    allowDirectories: boolean
  ): Promise<{ stagedSources: string[]; entryCount: number; expandedBytes: number }>;
  mergeIsolatedTree(staging: string, destination: string, options?: ArchiveOptions, owner?: unknown): Promise<void>;
}

interface NodeStreamZipModule {
  async: unknown;
}
interface OwnerModule {
  applyTrustedFileOwner(target: unknown, owner: unknown): Promise<void>;
}

const archive = api<ArchiveSecurityModule>("files/archive/archive-security");
const ownerModule = api<OwnerModule>("files/manager/resolve-owner-apply");
const originalOwner = ownerModule.applyTrustedFileOwner;
const nodeStreamZip = requireCjs("node-stream-zip") as NodeStreamZipModule;
const originalZipAsync = nodeStreamZip.async;

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fly-archive-toctou-"));
let seq = 0;

function freshDir(name: string): string {
  const dir = path.join(root, name + "-" + ++seq);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function makeOptions(overrides: Partial<ArchiveOptions> = {}): ArchiveOptions {
  return { maxEntries: 100, maxExpandedBytes: 1024 * 1024, maxExpansionRatio: 200, ...overrides };
}
function fakeStat(
  base: string,
  overrides: {
    file?: boolean;
    dir?: boolean;
    symlink?: boolean;
    nlink?: number;
    ino?: number;
    dev?: number;
    size?: number;
  } = {}
): fs.Stats {
  const st = fs.statSync(base);
  return {
    ...st,
    nlink: overrides.nlink ?? st.nlink,
    ino: overrides.ino ?? st.ino,
    dev: overrides.dev ?? st.dev,
    size: overrides.size ?? st.size,
    isFile: () => overrides.file ?? st.isFile(),
    isDirectory: () => overrides.dir ?? st.isDirectory(),
    isSymbolicLink: () => overrides.symlink ?? st.isSymbolicLink(),
  } as unknown as fs.Stats;
}

type LstatResult = fs.Stats | "real" | "enoent";
function spyLstat(handler: (target: string, call: number) => LstatResult): { mockRestore(): void } {
  const original = fsp.lstat.bind(fsp);
  const counts = new Map<string, number>();
  return vi.spyOn(fsp, "lstat").mockImplementation((async (target: fs.PathLike) => {
    const key = String(target);
    const call = (counts.get(key) ?? 0) + 1;
    counts.set(key, call);
    const result = handler(key, call);
    if (result === "enoent") {
      throw Object.assign(new Error("ENOENT: no such file or directory, lstat '" + key + "'"), { code: "ENOENT" });
    }
    if (result === "real") return original(target as string);
    return result;
  }) as never);
}
function spyRealpath(handler: (target: string, call: number) => string | "real"): { mockRestore(): void } {
  const original = fsp.realpath.bind(fsp);
  const counts = new Map<string, number>();
  return vi.spyOn(fsp, "realpath").mockImplementation((async (target: fs.PathLike) => {
    const key = String(target);
    const call = (counts.get(key) ?? 0) + 1;
    counts.set(key, call);
    const result = handler(key, call);
    if (result === "real") return original(target as string);
    return result;
  }) as never);
}
function fakeHandle(stat: fs.Stats, readBytes = 0): fs.promises.FileHandle {
  return {
    stat: async () => stat,
    read: async () => ({ bytesRead: readBytes }),
    write: async () => ({ bytesWritten: 0 }),
    close: async () => undefined,
    sync: async () => undefined,
  } as unknown as fs.promises.FileHandle;
}
function spyOpen(handler: (target: string, call: number, flags: string | number) => fs.promises.FileHandle | "real"): {
  mockRestore(): void;
} {
  const original = fsp.open.bind(fsp);
  const counts = new Map<string, number>();
  return vi.spyOn(fsp, "open").mockImplementation((async (
    target: fs.PathLike,
    flags: string | number = "r",
    mode?: number
  ) => {
    const key = String(target);
    const call = (counts.get(key) ?? 0) + 1;
    counts.set(key, call);
    const result = handler(key, call, flags);
    if (result === "real") return original(target as string, flags as never, mode as never);
    return result;
  }) as never);
}

function withPlatform<T>(platform: NodeJS.Platform, run: () => Promise<T>): Promise<T> {
  const descriptor = Object.getOwnPropertyDescriptor(process, "platform")!;
  Object.defineProperty(process, "platform", { value: platform, configurable: true });
  return run().finally(() => {
    Object.defineProperty(process, "platform", descriptor);
  });
}

function setFakeZip(
  entries: Array<{ attr: number; name: string; size: number; compressedSize: number; isDirectory: boolean }>
): void {
  nodeStreamZip.async = class FakeZip {
    readonly entriesCount = entries.length;
    async entries(): Promise<Record<string, unknown>> {
      const map: Record<string, unknown> = {};
      entries.forEach((item, index) => (map[String(index)] = item));
      return map;
    }
    async close(): Promise<void> {}
  };
}

beforeEach(() => {
  ownerModule.applyTrustedFileOwner = async (): Promise<void> => undefined;
  setFakeZip([]);
});
afterAll(() => {
  ownerModule.applyTrustedFileOwner = originalOwner;
  nodeStreamZip.async = originalZipAsync;
  fs.rmSync(root, { recursive: true, force: true });
});

describe("覆盖率补充：archive-security TOCTOU/平台分支", () => {
  it("destination 中间路径为文件时在 callback8 拒绝", async () => {
    const staging = freshDir("intermediate-staging");
    fs.writeFileSync(path.join(staging, "f.txt"), "x");
    const base = freshDir("intermediate-base");
    const file = path.join(base, "file");
    fs.writeFileSync(file, "not-a-directory");
    await expect(archive.assertExtractedTreeSafe(staging, path.join(file, "child"), makeOptions())).rejects.toThrow(
      /destination path is not a regular path/
    );
  });

  it("staging 根在快照后变为符号链接/非目录时拒绝", async () => {
    const target = freshDir("root-target");
    fs.writeFileSync(path.join(target, "f.txt"), "x");
    const link = path.join(root, "root-link-" + ++seq);
    fs.symlinkSync(target, link);
    const destination = freshDir("root-dest");
    const base = path.join(target, "f.txt");
    let spy = spyLstat((p, call) => {
      if (p !== link) return "real";
      if (call === 1) return fakeStat(target, { dir: true, file: false, symlink: false });
      return fakeStat(base, { dir: false, file: false, symlink: true });
    });
    try {
      await expect(archive.assertExtractedTreeSafe(link, destination, makeOptions())).rejects.toThrow(
        /symbolic links are forbidden/
      );
    } finally {
      spy.mockRestore();
    }
    spy = spyLstat((p, call) => {
      if (p !== link) return "real";
      if (call === 1) return fakeStat(target, { dir: true, file: false, symlink: false });
      return fakeStat(base, { dir: false, file: true, symlink: false });
    });
    try {
      await expect(archive.assertExtractedTreeSafe(link, destination, makeOptions())).rejects.toThrow(
        /staging root is not a directory/
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("快照内硬链接被拒绝（assertExtractedTreeSafe）", async () => {
    const staging = freshDir("hardlink-staging");
    const source = path.join(staging, "f.txt");
    fs.writeFileSync(source, "x");
    const spy = spyLstat((p) => (p === source ? fakeStat(source, { nlink: 2 }) : "real"));
    try {
      await expect(archive.assertExtractedTreeSafe(staging, freshDir("hardlink-dest"), makeOptions())).rejects.toThrow(
        /hard links are forbidden/
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("压缩源文件复制时源/目标在打开后被替换或截断", async () => {
    const sourceDir = freshDir("copy-source");
    const source = path.join(sourceDir, "f.txt");
    fs.writeFileSync(source, "payload");
    const destination = path.join(freshDir("copy-dest"), "out.txt");
    // 源 lstat 与已打开句柄的 ino 不一致
    let spy = spyLstat((p) => (p === source ? fakeStat(source, { ino: fs.statSync(source).ino + 1 }) : "real"));
    try {
      await expect(archive.copyArchiveSourceToIsolation(source, destination, 1024)).rejects.toThrow(
        /source path changed during merge/
      );
    } finally {
      spy.mockRestore();
    }
    // 读返回 0 字节
    spy = spyOpen((p) => (p === source ? fakeHandle(fs.statSync(source), 0) : "real"));
    try {
      await expect(archive.copyArchiveSourceToIsolation(source, destination, 1024)).rejects.toThrow(
        /source path changed during merge/
      );
    } finally {
      spy.mockRestore();
    }
    // 目标文件 lstat 变为符号链接
    const destination2 = path.join(freshDir("copy-dest2"), "out.txt");
    spy = spyLstat((p) => (p === destination2 ? fakeStat(source, { symlink: true, file: false }) : "real"));
    try {
      await expect(archive.copyArchiveSourceToIsolation(source, destination2, 1024)).rejects.toThrow(
        /destination path changed during merge/
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("merge：目标目录创建后属性校验失败（callback16）", async () => {
    const staging = freshDir("owner-staging");
    const parent = freshDir("owner-parent");
    const destination = path.join(parent, "new-dest-" + ++seq);
    const spy = spyOpen((p) => (p === destination ? fakeHandle(fakeStat(parent, { dir: false, file: true })) : "real"));
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions(), { uid: 1 })).rejects.toThrow(
        /destination path changed before ownership assignment/
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("merge：staging 根在快照后变化/realpath 逃逸", async () => {
    const staging = freshDir("stage-change-staging");
    fs.writeFileSync(path.join(staging, "f.txt"), "x");
    const destination = freshDir("stage-change-dest");
    // callback8:1, callback13:2, callback17:3
    let spy = spyLstat((p, call) =>
      p === staging && call === 3 ? fakeStat(staging, { dir: false, file: true }) : "real"
    );
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
        /staging root changed during merge/
      );
    } finally {
      spy.mockRestore();
    }
    // callback13 realRoot realpath:1, callback17 staging realpath:2
    spy = spyRealpath((p, call) => (p === staging && call === 2 ? "/escape" : "real"));
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
        /staging root changed during merge/
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("merge：目标根/目录项在快照后变化与 realpath 逃逸", async () => {
    const staging = freshDir("dest-change-staging");
    fs.writeFileSync(path.join(staging, "f.txt"), "x");
    const destination = freshDir("dest-change-dest");
    // callback8:1, callback7:2, lstat stat17:3, callback17:4, callback18:5
    let spy = spyLstat((p, call) =>
      p === destination && call === 5 ? fakeStat(destination, { dir: false, file: true }) : "real"
    );
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
        /destination path is not a regular path/
      );
    } finally {
      spy.mockRestore();
    }
    // callback17（文件循环）:1, callback18->callback17:2, callback18 自身:3
    spy = spyRealpath((p, call) => (p === destination && call === 3 ? "/escape" : "real"));
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
        /destination path escaped destination root/
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("merge：目标父目录、目标根、mkdir 后根与目录项的非目录/符号链接", async () => {
    // 父目录在 callback8 后变为非目录
    {
      const staging = freshDir("parent-staging");
      const parent = freshDir("parent-base");
      const destination = path.join(parent, "dest-" + ++seq);
      const spy = spyLstat((p, call) =>
        p === parent && call === 2 ? fakeStat(parent, { dir: false, file: true }) : "real"
      );
      try {
        await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
          /destination path is not a regular path/
        );
      } finally {
        spy.mockRestore();
      }
    }
    // 已存在目标目录在 stat16 变为符号链接（callback8:1, stat16:2）
    {
      const staging = freshDir("stat16-staging");
      fs.writeFileSync(path.join(staging, "f.txt"), "x");
      const destination = freshDir("stat16-dest");
      const spy = spyLstat((p, call) =>
        p === destination && call === 2 ? fakeStat(destination, { symlink: true, dir: false }) : "real"
      );
      try {
        await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
          /destination path is not a regular path/
        );
      } finally {
        spy.mockRestore();
      }
    }
    // 目标不存在：callback8/callback7 ENOENT（1/2），mkdir 后 lstat（3）非目录
    {
      const staging = freshDir("stat17-staging");
      const parent = freshDir("stat17-parent");
      const destination = path.join(parent, "dest-" + ++seq);
      const spy = spyLstat((p, call) => {
        if (p !== destination) return "real";
        if (call <= 2) return "enoent";
        return fakeStat(parent, { dir: false, file: true });
      });
      try {
        await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
          /destination path is not a regular path/
        );
      } finally {
        spy.mockRestore();
      }
    }
    // 目标目录项 mkdir 后变为符号链接：callback14 ENOENT:1，merge lstat:2
    {
      const staging = freshDir("destdir-staging");
      fs.mkdirSync(path.join(staging, "sub"));
      const destination = freshDir("destdir-dest");
      const destSub = path.join(destination, "sub");
      const spy = spyLstat((p, call) => {
        if (p !== destSub) return "real";
        if (call === 1) return "enoent";
        return fakeStat(destination, { symlink: true, dir: false });
      });
      try {
        await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
          /destination path is not a regular path/
        );
      } finally {
        spy.mockRestore();
      }
    }
  });

  it("merge：目标根 mkdir 非 EEXIST 错误传播", async () => {
    const staging = freshDir("eacces-staging");
    const parent = freshDir("eacces-parent");
    fs.chmodSync(parent, 0o500);
    const destination = path.join(parent, "new-" + ++seq);
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
        /EACCES|permission/i
      );
    } finally {
      fs.chmodSync(parent, 0o700);
    }
  });

  it("merge：源文件在合并阶段 realpath 逃逸 staging 根", async () => {
    const staging = freshDir("merge-source-escape-staging");
    const source = path.join(staging, "f.txt");
    fs.writeFileSync(source, "x");
    const destination = freshDir("merge-source-escape-dest");
    // callback13 遍历时 source realpath:1（真实），merge 阶段:2（逃逸）
    const spy = spyRealpath((p, call) => (p === source && call === 2 ? "/escape" : "real"));
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(/escaped staging/);
    } finally {
      spy.mockRestore();
    }
  });

  it("freeze：staging 根、符号链接/特殊源、硬链接、目录快照变化与目录逃逸", async () => {
    // staging 根在 callback8 后变为非目录：lstat staging:1=callback8,2=检查
    {
      const staging = freshDir("freeze-root");
      const spy = spyLstat((p, call) =>
        p === staging && call === 2 ? fakeStat(staging, { dir: false, file: true }) : "real"
      );
      try {
        await expect(archive.freezeCompressionSources([], staging, makeOptions(), true)).rejects.toThrow(
          /compression staging root is not a directory/
        );
      } finally {
        spy.mockRestore();
      }
    }
    // 源 lstat：callback8:1, 585:2, handler3 callback8:3, handler3 lstat:4
    for (const mode of ["symlink", "special"] as const) {
      const sourceDir = freshDir("freeze-source-" + mode);
      const source = path.join(sourceDir, "f.txt");
      fs.writeFileSync(source, "x");
      const staging = freshDir("freeze-stage-" + mode);
      const spy = spyLstat((p, call) => {
        if (p !== source || call < 4) return "real";
        return mode === "symlink"
          ? fakeStat(source, { symlink: true, file: false, dir: false })
          : fakeStat(source, { file: false, dir: false, symlink: false });
      });
      try {
        await expect(archive.freezeCompressionSources([source], staging, makeOptions(), false)).rejects.toThrow(
          mode === "symlink" ? /symbolic links are forbidden/ : /special compression sources are forbidden/
        );
      } finally {
        spy.mockRestore();
      }
    }
    // 硬链接
    {
      const sourceDir = freshDir("freeze-hardlink");
      const source = path.join(sourceDir, "f.txt");
      fs.writeFileSync(source, "x");
      const spy = spyLstat((p) => (p === source ? fakeStat(source, { nlink: 2 }) : "real"));
      try {
        await expect(
          archive.freezeCompressionSources([source], freshDir("freeze-hardlink-stage"), makeOptions(), false)
        ).rejects.toThrow(/hard links are forbidden/);
      } finally {
        spy.mockRestore();
      }
    }
    // 目录快照：lstat sourceDir: callback8:1, 585:2, handler3 callback8:3, 516:4, 562:5, 578:6
    for (const callIndex of [5, 6] as const) {
      const sourceDir = freshDir("freeze-dir-" + callIndex);
      const staging = freshDir("freeze-dir-stage-" + callIndex);
      const spy = spyLstat((p, call) => {
        if (p !== sourceDir) return "real";
        if (call === callIndex) return fakeStat(sourceDir, { dir: false, file: true });
        return "real";
      });
      try {
        await expect(archive.freezeCompressionSources([sourceDir], staging, makeOptions(), true)).rejects.toThrow(
          /compression source directory changed during snapshot/
        );
      } finally {
        spy.mockRestore();
      }
    }
    // 目录内文件 realpath 逃逸
    {
      const sourceDir = freshDir("freeze-escape");
      const child = path.join(sourceDir, "f.txt");
      fs.writeFileSync(child, "x");
      const staging = freshDir("freeze-escape-stage");
      const spy = spyRealpath((p) => (p === child ? "/escape" : "real"));
      try {
        await expect(archive.freezeCompressionSources([sourceDir], staging, makeOptions(), true)).rejects.toThrow(
          /compression source escaped selected directory/
        );
      } finally {
        spy.mockRestore();
      }
    }
  });

  it("零压缩条目按无限压缩比处理；merge 使用默认安全选项", async () => {
    setFakeZip([{ attr: 0o100000 << 16, name: "zero.txt", size: 0, compressedSize: 0, isDirectory: false }]);
    const destination = freshDir("zero-dest");
    const result = await archive.inspectZipArchive("archive.zip", destination, makeOptions());
    expect(result).toEqual({ entryCount: 1, expandedBytes: 0, compressedBytes: 0 });

    const staging = freshDir("default-options-staging");
    fs.writeFileSync(path.join(staging, "f.txt"), "x");
    const dest = freshDir("default-options-dest");
    await archive.mergeIsolatedTree(staging, dest);
    expect(fs.readFileSync(path.join(dest, "f.txt"), "utf8")).toBe("x");
  });

  it("win32 平台：inspect/压缩源名大小写归一化", async () => {
    await withPlatform("win32", async () => {
      setFakeZip([
        { attr: 0o100000 << 16, name: "A.txt", size: 1, compressedSize: 1, isDirectory: false },
        { attr: 0o100000 << 16, name: "a.txt", size: 1, compressedSize: 1, isDirectory: false },
      ]);
      await expect(
        archive.inspectZipArchive("archive.zip", freshDir("win32-inspect-dest"), makeOptions())
      ).rejects.toThrow(/duplicate archive entry path/);

      const srcDir = freshDir("win32-src");
      const upper = path.join(srcDir, "A.txt");
      const lower = path.join(srcDir, "a.txt");
      fs.writeFileSync(upper, "1");
      fs.writeFileSync(lower, "2");
      await expect(
        archive.freezeCompressionSources([upper, lower], freshDir("win32-stage"), makeOptions(), false)
      ).rejects.toThrow(/duplicate compression source name/);
    });
  });
  it("lstat 非 ENOENT 错误直接传播；目标 open EEXIST 与非 EEXIST 错误", async () => {
    const staging = freshDir("lstat-error-staging");
    const destination = freshDir("lstat-error-dest");
    const original = fsp.lstat.bind(fsp);
    const lstatSpy = vi.spyOn(fsp, "lstat").mockImplementation((async (target: fs.PathLike) => {
      const key = String(target);
      if (key === staging) throw Object.assign(new Error("EACCES: lstat"), { code: "EACCES" });
      return original(target as string);
    }) as never);
    try {
      await expect(archive.assertExtractedTreeSafe(staging, destination, makeOptions())).rejects.toThrow(/EACCES/);
    } finally {
      lstatSpy.mockRestore();
    }

    const sourceDir = freshDir("open-error-source");
    const source = path.join(sourceDir, "f.txt");
    fs.writeFileSync(source, "payload");
    const destDir = freshDir("open-error-dest");
    const existing = path.join(destDir, "existing.txt");
    fs.writeFileSync(existing, "old");
    await expect(archive.copyArchiveSourceToIsolation(source, existing, 1024)).rejects.toThrow(
      /destination entry already exists/
    );

    const failedDest = path.join(destDir, "failed.txt");
    const realOpen = fsp.open.bind(fsp);
    const openSpy = vi.spyOn(fsp, "open").mockImplementation((async (
      target: fs.PathLike,
      flags: string | number = "r",
      mode?: number
    ) => {
      if (String(target) === failedDest) throw Object.assign(new Error("EACCES: open"), { code: "EACCES" });
      return realOpen(target as string, flags as never, mode as never);
    }) as never);
    try {
      await expect(archive.copyArchiveSourceToIsolation(source, failedDest, 1024)).rejects.toThrow(/EACCES/);
    } finally {
      openSpy.mockRestore();
    }
  });

  it("merge：多目录排序比较器执行，chmod 失败被 best-effort 吞掉", async () => {
    const staging = freshDir("sort-staging");
    fs.mkdirSync(path.join(staging, "b"));
    fs.mkdirSync(path.join(staging, "a"));
    fs.writeFileSync(path.join(staging, "a", "1.txt"), "1");
    fs.writeFileSync(path.join(staging, "b", "2.txt"), "2");
    const parent = freshDir("sort-parent");
    const destination = path.join(parent, "new-" + ++seq);
    const chmodSpy = vi.spyOn(fsp, "chmod").mockRejectedValueOnce(new Error("chmod denied"));
    try {
      await archive.mergeIsolatedTree(staging, destination, makeOptions());
    } finally {
      chmodSpy.mockRestore();
    }
    expect(fs.readFileSync(path.join(destination, "a", "1.txt"), "utf8")).toBe("1");
    expect(fs.readFileSync(path.join(destination, "b", "2.txt"), "utf8")).toBe("2");
  });
});
