/**
 * 覆盖率补充：files/archive/archive-security 的特殊条目与目标类型冲突分支。
 *
 * 使用 os.tmpdir 下的真实小文件/目录；Unix socket 仅用于制造特殊文件条目，
 * 监听器在用例结束后立即关闭，不访问网络、不执行 chown。
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as net from "node:net";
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
interface ArchiveModule {
  assertExtractedTreeSafe(root: string, destination: string, options: ArchiveOptions): Promise<void>;
  mergeIsolatedTree(staging: string, destination: string, options?: ArchiveOptions, owner?: unknown): Promise<void>;
}

const archive = api<ArchiveModule>("files/archive/archive-security");
const fsp = requireCjs("node:fs/promises") as {
  realpath(target: string): Promise<string>;
  mkdir(target: string, options?: { recursive?: boolean; mode?: number }): Promise<unknown>;
};
const root = fs.mkdtempSync(path.join(os.tmpdir(), "a-"));

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function makeOptions(overrides: Partial<ArchiveOptions> = {}): ArchiveOptions {
  return { maxEntries: 100, maxExpandedBytes: 1024 * 1024, maxExpansionRatio: 200, ...overrides };
}

function freshDir(name: string): string {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

describe("覆盖率补充：archive-security 特殊条目", () => {
  it("Unix socket 等特殊条目被拒绝", async () => {
    const staging = freshDir("s");
    const destination = freshDir("socket-destination");
    fs.writeFileSync(path.join(staging, "plain.txt"), "x");
    const socketPath = path.join(staging, "s.sock");
    const server = net.createServer();
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, () => resolve());
    });
    try {
      await expect(archive.assertExtractedTreeSafe(staging, destination, makeOptions())).rejects.toThrow(
        /special extracted entries are forbidden/
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("源文件覆盖目标目录时拒绝类型冲突", async () => {
    const staging = freshDir("merge-file-over-dir-staging");
    fs.writeFileSync(path.join(staging, "top.txt"), "source");
    const destination = freshDir("merge-file-over-dir-destination");
    fs.mkdirSync(path.join(destination, "top.txt"));
    await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
      /destination path is not a regular path/
    );
  });

  it("merge：目标目录不可写时 mkdir EACCES 直接传播", async () => {
    const staging = freshDir("merge-eacces-staging");
    fs.mkdirSync(path.join(staging, "sub"));
    fs.writeFileSync(path.join(staging, "sub", "file.txt"), "x");
    const destination = freshDir("merge-eacces-destination");
    fs.chmodSync(destination, 0o500);
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
        /EACCES|permission/i
      );
    } finally {
      fs.chmodSync(destination, 0o700);
    }
  });

  it("merge：目标目录项为符号链接时拒绝", async () => {
    const staging = freshDir("merge-dest-symlink-staging");
    fs.mkdirSync(path.join(staging, "sub"));
    fs.writeFileSync(path.join(staging, "sub", "file.txt"), "x");
    const destination = freshDir("merge-dest-symlink-destination");
    const outside = freshDir("merge-dest-symlink-outside");
    fs.symlinkSync(outside, path.join(destination, "sub"));
    await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
      /destination path is not a regular path/
    );
  });

  it("merge：目标目录 realpath 逃逸被拒绝", async () => {
    const staging = freshDir("merge-dest-dir-escape-staging");
    fs.mkdirSync(path.join(staging, "sub"));
    fs.writeFileSync(path.join(staging, "sub", "file.txt"), "x");
    const destination = freshDir("merge-dest-dir-escape-destination");
    const destSub = path.join(destination, "sub");
    const original = fsp.realpath.bind(fsp);
    const spy = vi
      .spyOn(fsp, "realpath")
      .mockImplementation(async (target: string) => (target === destSub ? "/escape" : original(target)));
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
        /destination path escaped destination root/
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("merge：源文件 realpath 逃逸 staging 根被拒绝", async () => {
    const staging = freshDir("merge-source-escape-staging");
    const sourceFile = path.join(staging, "file.txt");
    fs.writeFileSync(sourceFile, "x");
    const destination = freshDir("merge-source-escape-destination");
    const original = fsp.realpath.bind(fsp);
    const spy = vi
      .spyOn(fsp, "realpath")
      .mockImplementation(async (target: string) => (target === sourceFile ? "/escape" : original(target)));
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(/escaped staging/);
    } finally {
      spy.mockRestore();
    }
  });

  it("merge：目标根并发创建 EEXIST 时继续使用已存在目录", async () => {
    const staging = freshDir("merge-eexist-staging");
    fs.writeFileSync(path.join(staging, "file.txt"), "x");
    const destination = path.join(root, "merge-eexist-missing-" + Date.now());
    const originalMkdir = fsp.mkdir.bind(fsp);
    const spy = vi
      .spyOn(fsp, "mkdir")
      .mockImplementation(async (target: string, options?: { recursive?: boolean; mode?: number }) => {
        if (target === destination) {
          fs.mkdirSync(target);
          throw Object.assign(new Error("EEXIST: " + target), { code: "EEXIST" });
        }
        return originalMkdir(target, options);
      });
    try {
      await archive.mergeIsolatedTree(staging, destination, makeOptions());
      expect(fs.existsSync(path.join(destination, "file.txt"))).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("merge：目标文件 realpath 逃逸被拒绝", async () => {
    const staging = freshDir("merge-dest-file-escape-staging");
    fs.writeFileSync(path.join(staging, "file.txt"), "x");
    const destination = freshDir("merge-dest-file-escape-destination");
    const destFile = path.join(destination, "file.txt");
    const original = fsp.realpath.bind(fsp);
    const spy = vi
      .spyOn(fsp, "realpath")
      .mockImplementation(async (target: string) => (target === destFile ? "/escape" : original(target)));
    try {
      await expect(archive.mergeIsolatedTree(staging, destination, makeOptions())).rejects.toThrow(
        /destination path escaped destination root/
      );
    } finally {
      spy.mockRestore();
    }
  });
});
