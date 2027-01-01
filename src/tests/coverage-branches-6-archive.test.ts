/**
 * 覆盖率补充测试：files/archive/archive-security 的归档校验、冻结、复制与合并分支。
 *
 * zip 条目通过替换 node-stream-zip 的 async 构造器注入伪条目；目录树使用 os.tmpdir 下的
 * 真实小文件。属主写回被替换为计数桩，不执行真实 chown，不发起网络/进程。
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

interface ZipEntry {
  attr: number;
  name: string;
  size: number;
  compressedSize: number;
  isDirectory: boolean;
  encrypted?: boolean;
}

interface ArchiveSecurityModule {
  DEFAULT_ARCHIVE_SECURITY: ArchiveOptions;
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
  installIsolatedArchive(
    archivePath: string,
    destination: string,
    maxExpandedBytes: number,
    owner: unknown
  ): Promise<void>;
  mergeIsolatedTree(staging: string, destination: string, options: ArchiveOptions, owner?: unknown): Promise<void>;
}

interface NodeStreamZipModule {
  async: unknown;
}

interface OwnerModule {
  applyTrustedFileOwner(target: unknown, owner: unknown): Promise<void>;
}

const archive = api<ArchiveSecurityModule>("files/archive/archive-security");
const ownerModule = api<OwnerModule>("files/manager/resolve-owner-apply");
const originalApplyTrustedFileOwner = ownerModule.applyTrustedFileOwner;
const nodeStreamZip = requireCjs("node-stream-zip") as NodeStreamZipModule;
const originalZipAsync = nodeStreamZip.async;

const root = fs.mkdtempSync(path.join(os.tmpdir(), "fly-c2-archive-"));
let ownerCalls = 0;

const zipKinds = {
  file: 0o100000,
  directory: 0o040000,
  symlink: 0o120000,
  fifo: 0o010000,
  unknown: 0,
};

function entry(name: string, overrides: Partial<ZipEntry> = {}): ZipEntry {
  const isDirectory = overrides.isDirectory ?? name.endsWith("/");
  return {
    attr: (overrides.isDirectory === false ? zipKinds.file : zipKinds.file) << 16,
    name,
    size: 10,
    compressedSize: 10,
    isDirectory,
    ...overrides,
  };
}

function setFakeZip(entries: ZipEntry[], entriesCount: number = entries.length): void {
  nodeStreamZip.async = class FakeZip {
    readonly entriesCount = entriesCount;
    async entries(): Promise<Record<string, ZipEntry>> {
      const map: Record<string, ZipEntry> = {};
      entries.forEach((item, index) => {
        map[String(index)] = item;
      });
      return map;
    }
    async close(): Promise<void> {}
  };
}

function makeOptions(overrides: Partial<ArchiveOptions> = {}): ArchiveOptions {
  return {
    maxEntries: 100,
    maxExpandedBytes: 1024 * 1024,
    maxExpansionRatio: 200,
    ...overrides,
  };
}

function freshDir(name: string): string {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

beforeEach(() => {
  ownerCalls = 0;
  ownerModule.applyTrustedFileOwner = async (): Promise<void> => {
    ownerCalls += 1;
  };
  setFakeZip([]);
});

afterAll(() => {
  ownerModule.applyTrustedFileOwner = originalApplyTrustedFileOwner;
  nodeStreamZip.async = originalZipAsync;
  fs.rmSync(root, { recursive: true, force: true });
});

describe("覆盖率补充：archive-security inspectZipArchive", () => {
  it("校验选项并覆盖真实条目、目录与属性分类", async () => {
    const destination = freshDir("inspect-ok");
    await expect(archive.inspectZipArchive("archive.zip", destination, makeOptions({ maxEntries: 0 }))).rejects.toThrow(
      /invalid archive entry limit/
    );
    await expect(
      archive.inspectZipArchive("archive.zip", destination, makeOptions({ maxExpandedBytes: 0 }))
    ).rejects.toThrow(/invalid expanded size limit/);
    await expect(
      archive.inspectZipArchive("archive.zip", destination, makeOptions({ maxExpansionRatio: 0 }))
    ).rejects.toThrow(/invalid expansion ratio limit/);
    await expect(
      archive.inspectZipArchive("archive.zip", destination, makeOptions({ maxExpansionRatio: Number.NaN }))
    ).rejects.toThrow(/invalid expansion ratio limit/);

    setFakeZip([
      entry("a.txt"),
      entry("dir/", { isDirectory: true }),
      entry("zero.txt", { size: 0, compressedSize: 0 }),
      entry("back\\slash.txt"),
      entry("unknown-mode.bin", { attr: 0 }),
    ]);
    const result = await archive.inspectZipArchive("archive.zip", destination, makeOptions());
    expect(result.entryCount).toBe(5);
    expect(result.compressedBytes).toBe(40);

    setFakeZip([entry("a.txt"), entry("b.txt")]);
    await expect(archive.inspectZipArchive("archive.zip", destination, makeOptions({ maxEntries: 1 }))).rejects.toThrow(
      /archive entry limit exceeded/
    );

    setFakeZip([entry("a.txt")], 2);
    await expect(archive.inspectZipArchive("archive.zip", destination, makeOptions())).rejects.toThrow(
      /duplicate archive entry path/
    );
  });

  it("拒绝加密、符号链接、特殊类型、超限大小与压缩比", async () => {
    const destination = freshDir("inspect-unsafe");
    const inspect = async (items: ZipEntry[], options: ArchiveOptions = makeOptions()): Promise<void> => {
      setFakeZip(items);
      await expect(archive.inspectZipArchive("archive.zip", destination, options)).rejects.toThrow(/DMN-06:/);
    };
    await inspect([entry("encrypted.txt", { encrypted: true })]);
    await inspect([entry("link", { attr: zipKinds.symlink << 16 })]);
    await inspect([entry("pipe", { attr: zipKinds.fifo << 16 })]);
    await inspect([entry("big.txt", { size: 100, compressedSize: 100 })], makeOptions({ maxExpandedBytes: 50 }));
    await inspect([entry("ratio.txt", { size: 1000, compressedSize: 1 })], makeOptions({ maxExpansionRatio: 200 }));
    await inspect([entry("bad-compressed.txt", { compressedSize: -1 })]);
  });

  it("拒绝不安全路径、重复路径与路径类型冲突", async () => {
    const destination = freshDir("inspect-paths");
    const unsafeNames = [
      "",
      "bad\u0000name",
      "bad\u0001name",
      "/absolute",
      "//double",
      "C:\\drive",
      "a/./b",
      "a/../b",
      "a/b:c",
      "trailing.",
      "trailing ",
      "CON.txt",
      "nul",
      "COM1.txt",
      "LPT9",
      "./",
      "a//b",
    ];
    for (const name of unsafeNames) {
      setFakeZip([entry(name)]);
      await expect(archive.inspectZipArchive("archive.zip", destination, makeOptions())).rejects.toThrow(
        /unsafe archive entry path/
      );
    }

    setFakeZip([entry("dup.txt"), entry("dup.txt")]);
    await expect(archive.inspectZipArchive("archive.zip", destination, makeOptions())).rejects.toThrow(
      /duplicate archive entry path/
    );

    setFakeZip([entry("parent", { isDirectory: false }), entry("parent/child.txt")]);
    await expect(archive.inspectZipArchive("archive.zip", destination, makeOptions())).rejects.toThrow(
      /archive path type conflict/
    );
  });
});

describe("覆盖率补充：extracted tree, copy and install isolation", () => {
  it("assertExtractedTreeSafe 校验选项、目录扫描、限制与符号链接", async () => {
    const destination = freshDir("tree-destination");
    const staging = freshDir("tree-staging");
    fs.mkdirSync(path.join(staging, "nested"));
    fs.writeFileSync(path.join(staging, "nested", "file.txt"), "1234");
    fs.writeFileSync(path.join(staging, "top.txt"), "12");

    await expect(archive.assertExtractedTreeSafe(staging, destination, makeOptions({ maxEntries: 0 }))).rejects.toThrow(
      /invalid archive entry limit/
    );
    await expect(
      archive.assertExtractedTreeSafe(staging, destination, makeOptions({ maxExpandedBytes: 0 }))
    ).rejects.toThrow(/invalid expanded size limit/);
    await expect(archive.assertExtractedTreeSafe(staging, destination, makeOptions())).resolves.toBeUndefined();

    await expect(archive.assertExtractedTreeSafe(staging, destination, makeOptions({ maxEntries: 1 }))).rejects.toThrow(
      /archive entry limit exceeded/
    );
    await expect(
      archive.assertExtractedTreeSafe(staging, destination, makeOptions({ maxExpandedBytes: 2 }))
    ).rejects.toThrow(/expanded size limit exceeded/);

    fs.mkdirSync(path.join(staging, "link-dir"));
    fs.symlinkSync(path.join(staging, "top.txt"), path.join(staging, "link-dir", "link.txt"));
    await expect(archive.assertExtractedTreeSafe(staging, destination, makeOptions())).rejects.toThrow(
      /symbolic links are forbidden/
    );
  });

  it("copyArchiveSourceToIsolation 校验大小、目标存在与源符号链接", async () => {
    const sourceDir = freshDir("copy-source");
    const source = path.join(sourceDir, "source.bin");
    fs.writeFileSync(source, Buffer.alloc(70000, 1));
    const destinationDir = freshDir("copy-destination");
    const destination = path.join(destinationDir, "copied.bin");

    await expect(archive.copyArchiveSourceToIsolation(source, destination, 0)).rejects.toThrow(
      /invalid archive source size limit/
    );
    await expect(archive.copyArchiveSourceToIsolation(source, destination, 1)).rejects.toThrow(
      /archive source size limit exceeded/
    );

    await archive.copyArchiveSourceToIsolation(source, destination, 200000);
    expect(fs.statSync(destination).size).toBe(70000);
    await expect(archive.copyArchiveSourceToIsolation(source, destination, 200000)).rejects.toThrow(
      /destination entry already exists/
    );

    const link = path.join(sourceDir, "source-link.bin");
    fs.symlinkSync(source, link);
    await expect(
      archive.copyArchiveSourceToIsolation(link, path.join(destinationDir, "link.bin"), 200000)
    ).rejects.toThrow(/destination path is not a regular path/);

    const parentFile = path.join(sourceDir, "parent-file");
    fs.writeFileSync(parentFile, "x");
    await expect(
      archive.copyArchiveSourceToIsolation(source, path.join(parentFile, "child.bin"), 200000)
    ).rejects.toThrow(/destination path is not a regular path/);
  });

  it("installIsolatedArchive 覆盖限制、属主、成功与重复目标", async () => {
    const sourceDir = freshDir("install-source");
    const source = path.join(sourceDir, "archive.zip");
    fs.writeFileSync(source, "payload");
    const destinationDir = freshDir("install-destination");
    const destination = path.join(destinationDir, "installed.zip");

    await expect(archive.installIsolatedArchive(source, destination, 0, undefined)).rejects.toThrow(
      /invalid archive output size limit/
    );
    await expect(archive.installIsolatedArchive(source, destination, 1, undefined)).rejects.toThrow(
      /archive output size limit exceeded/
    );
    await archive.installIsolatedArchive(source, destination, 100, { uid: 1, gid: 1 });
    expect(fs.readFileSync(destination, "utf8")).toBe("payload");
    expect(ownerCalls).toBe(1);
    await expect(archive.installIsolatedArchive(source, destination, 100, undefined)).rejects.toThrow(
      /destination entry already exists/
    );
  });
});

describe("覆盖率补充：freezeCompressionSources", () => {
  it("校验选项、重复名称、禁止目录与符号链接源", async () => {
    const staging = freshDir("freeze-staging");
    const sourceDir = freshDir("freeze-sources");
    const first = path.join(sourceDir, "first.txt");
    const second = path.join(sourceDir, "second.txt");
    fs.writeFileSync(first, "1");
    fs.writeFileSync(second, "2");
    const nested = path.join(sourceDir, "nested");
    fs.mkdirSync(nested);
    fs.writeFileSync(path.join(nested, "inside.txt"), "3");
    const options = makeOptions();

    await expect(
      archive.freezeCompressionSources([first], staging, makeOptions({ maxEntries: 0 }), false)
    ).rejects.toThrow(/invalid archive entry limit/);
    await expect(
      archive.freezeCompressionSources([first], staging, makeOptions({ maxExpandedBytes: 0 }), false)
    ).rejects.toThrow(/invalid expanded size limit/);

    await expect(archive.freezeCompressionSources([nested], staging, options, false)).rejects.toThrow(
      /directory compression is disabled/
    );

    const duplicateDir = freshDir("freeze-duplicate");
    const duplicate = path.join(duplicateDir, "first.txt");
    fs.writeFileSync(duplicate, "dup");
    await expect(archive.freezeCompressionSources([first, duplicate], staging, options, false)).rejects.toThrow(
      /duplicate compression source name/
    );

    const link = path.join(sourceDir, "link.txt");
    fs.symlinkSync(first, link);
    await expect(archive.freezeCompressionSources([link], staging, options, false)).rejects.toThrow(
      /destination path is not a regular path/
    );
  });

  it("冻结文件、递归目录并覆盖条目/展开大小限制", async () => {
    const sourceDir = freshDir("freeze-source-ok");
    const first = path.join(sourceDir, "first.txt");
    const second = path.join(sourceDir, "second.txt");
    fs.writeFileSync(first, "1234");
    fs.writeFileSync(second, "56");
    const nested = path.join(sourceDir, "nested");
    fs.mkdirSync(nested);
    fs.writeFileSync(path.join(nested, "inside.txt"), "789");
    const options = makeOptions();

    const staging = freshDir("freeze-staging-ok");
    const files = await archive.freezeCompressionSources([first, second], staging, options, false);
    expect(files.entryCount).toBe(2);
    expect(files.expandedBytes).toBe(6);
    expect(files.stagedSources).toHaveLength(2);
    expect(fs.readFileSync(files.stagedSources[0]!, "utf8")).toBe("1234");

    const staging2 = freshDir("freeze-staging-dir");
    const dirResult = await archive.freezeCompressionSources([nested], staging2, options, true);
    expect(dirResult.entryCount).toBe(2);
    expect(fs.existsSync(path.join(dirResult.stagedSources[0]!, "inside.txt"))).toBe(true);

    const staging3 = freshDir("freeze-staging-limit");
    await expect(
      archive.freezeCompressionSources([first, second], staging3, makeOptions({ maxEntries: 1 }), false)
    ).rejects.toThrow(/archive entry limit exceeded/);
    const staging4 = freshDir("freeze-staging-size");
    await expect(
      archive.freezeCompressionSources([first], staging4, makeOptions({ maxExpandedBytes: 2 }), false)
    ).rejects.toThrow(/expanded size limit exceeded/);
  });
});

describe("覆盖率补充：mergeIsolatedTree", () => {
  it("校验选项、根重叠、目标根与父路径", async () => {
    const staging = freshDir("merge-validate-staging");
    const destination = freshDir("merge-validate-destination");
    await expect(archive.mergeIsolatedTree(staging, destination, makeOptions({ maxEntries: 0 }))).rejects.toThrow(
      /invalid archive entry limit/
    );
    await expect(archive.mergeIsolatedTree(staging, destination, makeOptions({ maxExpandedBytes: 0 }))).rejects.toThrow(
      /invalid expanded size limit/
    );
    await expect(
      archive.mergeIsolatedTree(staging, destination, makeOptions({ maxExpansionRatio: 0 }))
    ).rejects.toThrow(/invalid expansion ratio limit/);
    await expect(archive.mergeIsolatedTree(staging, staging, makeOptions())).rejects.toThrow(
      /staging and destination roots overlap/
    );
    await expect(archive.mergeIsolatedTree(staging, path.join(staging, "child"), makeOptions())).rejects.toThrow(
      /staging and destination roots overlap/
    );

    const stagingFile = path.join(staging, "file.txt");
    fs.writeFileSync(stagingFile, "x");
    await expect(archive.mergeIsolatedTree(staging, stagingFile, makeOptions())).rejects.toThrow(
      /staging and destination roots overlap|destination path is not a regular path/
    );
  });

  it("合并文件与目录、创建缺失目标、属主回调与已存在目录", async () => {
    const staging = freshDir("merge-ok-staging");
    fs.mkdirSync(path.join(staging, "dir"));
    fs.writeFileSync(path.join(staging, "dir", "nested.txt"), "nested");
    fs.writeFileSync(path.join(staging, "top.txt"), "top");
    const destination = path.join(root, "merge-ok-destination");
    await archive.mergeIsolatedTree(staging, destination, makeOptions(), { uid: 1, gid: 1 });
    expect(fs.readFileSync(path.join(destination, "top.txt"), "utf8")).toBe("top");
    expect(fs.readFileSync(path.join(destination, "dir", "nested.txt"), "utf8")).toBe("nested");
    expect(ownerCalls).toBeGreaterThan(0);

    const existing = freshDir("merge-existing-destination");
    fs.mkdirSync(path.join(existing, "dir"));
    await archive.mergeIsolatedTree(staging, existing, makeOptions());
    expect(fs.readFileSync(path.join(existing, "dir", "nested.txt"), "utf8")).toBe("nested");
    expect(fs.readFileSync(path.join(existing, "top.txt"), "utf8")).toBe("top");

    const noOwnerStaging = freshDir("merge-no-owner-staging");
    fs.writeFileSync(path.join(noOwnerStaging, "only.txt"), "x");
    const noOwnerDestination = path.join(root, "merge-no-owner-destination");
    await archive.mergeIsolatedTree(noOwnerStaging, noOwnerDestination, makeOptions());
    expect(fs.readFileSync(path.join(noOwnerDestination, "only.txt"), "utf8")).toBe("x");
  });

  it("拒绝已存在的文件、类型冲突与目标符号链接", async () => {
    const staging = freshDir("merge-conflict-staging");
    fs.mkdirSync(path.join(staging, "dir"));
    fs.writeFileSync(path.join(staging, "dir", "file.txt"), "x");
    fs.writeFileSync(path.join(staging, "top.txt"), "top");

    const fileConflict = freshDir("merge-file-conflict");
    fs.writeFileSync(path.join(fileConflict, "top.txt"), "existing");
    await expect(archive.mergeIsolatedTree(staging, fileConflict, makeOptions())).rejects.toThrow(
      /destination entry already exists/
    );

    const typeConflict = freshDir("merge-type-conflict");
    fs.writeFileSync(path.join(typeConflict, "dir"), "file");
    await expect(archive.mergeIsolatedTree(staging, typeConflict, makeOptions())).rejects.toThrow(
      /destination path is not a regular path|destination entry already exists/
    );

    const linkConflict = freshDir("merge-link-conflict");
    fs.symlinkSync(path.join(staging, "dir"), path.join(linkConflict, "dir"));
    await expect(archive.mergeIsolatedTree(staging, linkConflict, makeOptions())).rejects.toThrow(
      /destination path is not a regular path/
    );

    const destinationRootFile = path.join(root, "merge-root-file");
    fs.writeFileSync(destinationRootFile, "x");
    await expect(archive.mergeIsolatedTree(staging, destinationRootFile, makeOptions())).rejects.toThrow(
      /destination path is not a regular path/
    );
  });
});
