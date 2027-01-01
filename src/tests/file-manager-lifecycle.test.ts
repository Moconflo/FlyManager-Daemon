import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
interface FileListPage {
  page: number;
  pageSize: number;
  total: number;
  items: Array<{ name: string }>;
}
interface FileManagerApi {
  mkdir(...args: unknown[]): Promise<unknown>;
  newFile(...args: unknown[]): Promise<unknown>;
  writeFile(...args: unknown[]): Promise<unknown>;
  readFile(...args: unknown[]): Promise<string>;
  writeEditableFile(...args: unknown[]): Promise<unknown>;
  readEditableFile(...args: unknown[]): Promise<string>;
  list(...args: unknown[]): Promise<FileListPage>;
  cd(...args: unknown[]): void;
  rename(...args: unknown[]): Promise<unknown>;
  copy(...args: unknown[]): Promise<unknown>;
  move(...args: unknown[]): Promise<unknown>;
  check(...args: unknown[]): boolean;
  checkPath(...args: unknown[]): boolean;
  isRegularFile(...args: unknown[]): boolean;
  chmod(...args: unknown[]): Promise<unknown>;
  parseChmodMode(...args: unknown[]): number;
  createWriteStream(
    ...args: unknown[]
  ): Promise<{ end(data: string): void; once(event: string, cb: () => void): void }>;
  openFileForRead(...args: unknown[]): Promise<{ absolutePath: string; handle: { close(): Promise<void> } }>;
  copyForPaste(...args: unknown[]): Promise<string>;
  delete(...args: unknown[]): Promise<boolean>;
  deleteWithPolicy(...args: unknown[]): Promise<boolean>;
  deleteWithStoppedInstanceLease(...args: unknown[]): Promise<boolean>;
  zip(...args: unknown[]): Promise<unknown>;
  unzip(...args: unknown[]): Promise<unknown>;
  isAbsolutePathForbidden(...args: unknown[]): boolean;
}
interface FileManagerCtor {
  new (
    topPath?: string,
    code?: string,
    global?: boolean,
    owner?: unknown,
    globalConfiguration?: unknown
  ): FileManagerApi;
  checkFileName(value: string): boolean;
  isFileForbidden(name: string, target: string, rules: string[]): boolean;
}
const runtime = requireCjs("./dist/ts/runtime.js") as { createIsolatedTestLoader(): (spec: string) => unknown };
const req = runtime.createIsolatedTestLoader();
const mod = req("files/manager/file-manager") as { default: FileManagerCtor };
const RawFileManager = mod.default;
const globalConfiguration = (
  req("platform/global-config") as { createGlobalConfiguration(): unknown }
).createGlobalConfiguration();
class FileManager extends RawFileManager {
  constructor(topPath?: string, code?: string, global?: boolean, owner?: unknown) {
    super(topPath, code, global, owner, globalConfiguration);
  }
}

function makeManager(): { fm: FileManagerApi; root: string } {
  const tmpRoot = path.join(process.cwd(), "tmp");
  fs.mkdirSync(tmpRoot, { recursive: true });
  const root = fs.mkdtempSync(path.join(tmpRoot, "fm-"));
  const fm = new FileManager(root);
  return { fm, root };
}

describe("FileManager 真实文件生命周期", () => {
  it("创建目录/文件、读写、列表、改名、复制、移动、删除", async () => {
    const { fm, root } = makeManager();
    try {
      await fm.mkdir("docs");
      await fm.newFile("docs/a.txt");
      await fm.writeFile("docs/a.txt", "hello");
      expect(await fm.readFile("docs/a.txt")).toBe("hello");
      await fm.writeEditableFile("docs/a.txt", "edit");
      expect(await fm.readEditableFile("docs/a.txt")).toBe("edit");
      fm.cd("docs");
      const listed = await fm.list(0, 10);
      expect(listed.items.some((item: { name: string }) => item.name === "a.txt")).toBe(true);
      expect(listed.total).toBeGreaterThan(0);
      fm.cd("..");
      await fm.rename("docs/a.txt", "docs/b.txt");
      await fm.copy("docs/b.txt", "docs/c.txt");
      expect(await fm.readFile("docs/c.txt")).toBe("edit");
      await fm.move("docs/c.txt", "docs/d.txt");
      expect(await fm.readFile("docs/d.txt")).toBe("edit");
      expect(fm.check("docs/d.txt")).toBe(true);
      expect(fm.isRegularFile("docs/d.txt")).toBe(true);
      await fm.chmod("docs/d.txt", "600", false);
      await fm.delete("docs/b.txt");
      expect(fm.check("docs/b.txt")).toBe(false);
      expect(await fm.deleteWithStoppedInstanceLease("docs/d.txt")).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("禁止路径/危险路径/非法 chmod 会被拒绝", async () => {
    const { fm, root } = makeManager();
    try {
      await fm.mkdir("safe");
      expect(fm.checkPath("../outside")).toBe(false);
      expect(() => fm.parseChmodMode("9x")).toThrow();
      expect(FileManager.checkFileName("a/b")).toBe(false);
      expect(FileManager.checkFileName("ok.txt")).toBe(true);
      expect(FileManager.isFileForbidden("x", "/a/x", [])).toBe(false);
      expect(FileManager.isFileForbidden("x", "/a/x", ["x"])).toBe(true);
      expect(fm.isAbsolutePathForbidden("/a/x")).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("FileManager 目录与高级路径", () => {
  it("目录复制、移动、递归 chmod、分页、写入流、openFileForRead", async () => {
    const { fm, root } = makeManager();
    try {
      await fm.mkdir("d1");
      await fm.mkdir("d1/sub");
      await fm.newFile("d1/f1.txt");
      await fm.writeFile("d1/f1.txt", "one");
      await fm.newFile("d1/sub/f2.txt");
      await fm.writeFile("d1/sub/f2.txt", "two");
      await fm.copy("d1", "d2");
      expect(fm.check("d2/sub/f2.txt")).toBe(true);
      await fm.move("d2", "d3");
      expect(fm.check("d3/sub/f2.txt")).toBe(true);
      await fm.chmod("d3", "700", true);
      fm.cd("d3");
      const page = await fm.list(0, 1, "f1");
      expect(page.page).toBe(0);
      expect(page.pageSize).toBe(1);
      fm.cd("..");
      const stream = await fm.createWriteStream("d3/stream.txt");
      stream.end("stream");
      await new Promise<void>((resolve) => stream.once("finish", () => resolve()));
      expect(await fm.readFile("d3/stream.txt")).toBe("stream");
      const opened = await fm.openFileForRead("d3/f1.txt");
      expect(opened.absolutePath.endsWith("f1.txt")).toBe(true);
      await opened.handle.close();
      const pasted = await fm.copyForPaste("d3/f1.txt", "d3/paste.txt");
      expect(pasted.endsWith("paste.txt")).toBe(true);
      await fm.deleteWithPolicy("d3/paste.txt", false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("FileManager 压缩/解压", () => {
  it("zip 后 unzip 还原文件", async () => {
    const { fm, root } = makeManager();
    try {
      await fm.mkdir("src");
      await fm.newFile("src/a.txt");
      await fm.writeFile("src/a.txt", "zip-me");
      await fm.zip("archive.zip", ["src"], "utf-8");
      expect(fm.check("archive.zip")).toBe(true);
      await fm.mkdir("out");
      await fm.unzip("archive.zip", "out", "utf-8");
      expect(await fm.readFile("out/src/a.txt")).toBe("zip-me");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
