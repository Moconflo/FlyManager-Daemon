import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const SRC_DIR = path.join(process.cwd(), "src");
const CATEGORIES = [
  "shared",
  "platform",
  "server",
  "files",
  "instances",
  "containers",
  "proxies",
  "scheduling",
  "security",
];

describe("源码目录结构", () => {
  it("模块源码均为 TypeScript（src 下无 .js 文件）", () => {
    const jsFiles: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".js")) jsFiles.push(full);
      }
    };
    walk(SRC_DIR);
    expect(jsFiles).toHaveLength(0);
  });

  it("9 个业务模块目录共 168 个模块，目录与文件名均为语义化 kebab-case", () => {
    let count = 0;
    const walk = (dir: string, depth: number): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          expect(depth).toBeLessThan(2);
          expect(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.name)).toBe(true);
          walk(full, depth + 1);
          continue;
        }
        if (!entry.name.endsWith(".ts")) continue;
        const name = entry.name.slice(0, -3);
        expect(/^\d+$/.test(name)).toBe(false);
        expect(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)).toBe(true);
        count += 1;
      }
    };
    for (const category of CATEGORIES) {
      const dir = path.join(SRC_DIR, category);
      expect(fs.existsSync(dir)).toBe(true);
      walk(dir, 0);
    }
    expect(count).toBe(168);
  });

  it("模块通过 specifier 直接寻址（无集中注册表文件）", () => {
    expect(fs.existsSync(path.join(SRC_DIR, "registry.ts"))).toBe(false);
    expect(fs.existsSync(path.join(SRC_DIR, "registry.js"))).toBe(false);
  });

  it("入口/运行时/配置/类型文件存在", () => {
    for (const name of [
      "types.ts",
      "module-shapes.ts",
      "config.ts",
      "runtime.ts",
      "tsconfig.json",
      "tsconfig.strict.json",
    ]) {
      expect(fs.existsSync(path.join(SRC_DIR, name))).toBe(true);
    }
  });
});
