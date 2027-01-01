#!/usr/bin/env node
/**
 * check-architecture 自测：用隔离的临时项目验证门禁确实会读取 ESM 静态依赖并阻断违规。
 * 不依赖 vitest，不进入业务模块计数；由 ci.sh 第 2 步执行。
 */
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const GATE = path.join(__dirname, "check-architecture.cjs");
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

function write(root, rel, text) {
  const file = path.join(root, ...rel.split("/"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

function fixture(overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "arch-selftest-"));
  for (const category of CATEGORIES) fs.mkdirSync(path.join(root, "src", category), { recursive: true });
  write(root, "src/types.ts", "export type Placeholder = string;\n");
  write(root, "src/module-shapes.ts", "export type Shape = { value: string };\n");
  write(root, "package.json", JSON.stringify({ name: "arch-selftest", dependencies: { dockerode: "1.0.0" } }) + "\n");
  write(root, "architecture/cycles.baseline.json", JSON.stringify({ note: "selftest", groups: [] }) + "\n");
  write(root, "architecture/state.baseline.json", JSON.stringify({ note: "selftest", singletons: [] }) + "\n");

  const base = {
    "shared/base.ts": "export default { value: 1 };\n",
    "platform/base.ts": 'import sharedBase from "../shared/base.js";\nexport default { sharedBase };\n',
    "files/base.ts": 'import sharedBase from "../shared/base.js";\nexport default { sharedBase };\n',
  };
  for (const [rel, text] of Object.entries(base)) write(root, "src/" + rel, text);

  for (const [rel, text] of Object.entries(overrides)) {
    const target = path.join(root, "src", rel);
    if (text === null) fs.rmSync(target, { force: true });
    else write(root, "src/" + rel, text);
  }
  return root;
}

function runGate(root) {
  const result = spawnSync(process.execPath, [GATE, "--root=" + root], { encoding: "utf8" });
  return { status: result.status, output: (result.stdout || "") + (result.stderr || "") };
}

const cases = [
  {
    name: "合法分离：domain 只依赖 foundation",
    overrides: {},
    status: 0,
    expect: "[arch] OK",
  },
  {
    name: "阻断 ESM 静态循环依赖",
    overrides: {
      "files/a.ts": 'import b from "./b.js";\nexport default { b };\n',
      "files/b.ts": 'import a from "./a.js";\nexport default { a };\n',
    },
    status: 1,
    expect: "新增循环依赖",
  },
  {
    name: "阻断 foundation 反向依赖 domain",
    overrides: {
      "shared/leak.ts": 'import base from "../files/base.js";\nexport default { base };\n',
    },
    status: 1,
    expect: "基础层不得依赖",
  },
  {
    name: "阻断 domain 直接依赖受限外部 SDK",
    overrides: {
      "files/docker.ts": 'import dockerode from "dockerode";\nexport default { dockerode };\n',
    },
    status: 1,
    expect: "dockerode 只能出现在适配器范围",
  },
  {
    name: "阻断新增模块级可变共享状态",
    overrides: {
      "files/stateful.ts": "let counter = 0;\nexport default { counter };\n",
    },
    status: 1,
    expect: "新增共享可变状态 files/stateful:counter",
  },
  {
    name: "阻断模块级工厂单例",
    overrides: {
      "platform/factory.ts":
        "let __fly_exp_0;\nlet __fly_exp_1;\nlet __fly_exp_2;\n{\n  __fly_exp_0 = class Box {};\n  __fly_exp_1 = () => new __fly_exp_0();\n  __fly_exp_2 = __fly_exp_1();\n}\nconst __fly_api = {\n  default: __fly_exp_2,\n};\nexport default __fly_api;\n",
    },
    status: 1,
    expect: "新增共享可变状态 platform/factory:default#factory",
  },
  {
    name: "阻断模块级实例单例",
    overrides: {
      "platform/instance.ts":
        "let __fly_exp_0;\nlet __fly_exp_1;\n{\n  __fly_exp_0 = class Box {};\n  const instance = new __fly_exp_0();\n  __fly_exp_1 = instance;\n}\nconst __fly_api = {\n  default: __fly_exp_1,\n};\nexport default __fly_api;\n",
    },
    status: 1,
    expect: "新增共享可变状态 platform/instance:default#instance",
  },
  {
    name: "阻断直接构造的模块级实例",
    overrides: {
      "platform/direct-instance.ts":
        "let __fly_exp_0;\n{\n  __fly_exp_0 = new (class Box {})();\n}\nconst __fly_api = {\n  default: __fly_exp_0,\n};\nexport default __fly_api;\n",
    },
    status: 1,
    expect: "新增共享可变状态 platform/direct-instance:default#instance",
  },
  {
    name: "阻断模块级对象状态",
    overrides: {
      "platform/state.ts":
        "let __fly_exp_0;\n{\n  __fly_exp_0 = { count: 0 };\n}\nconst __fly_api = {\n  default: __fly_exp_0,\n};\nexport default __fly_api;\n",
    },
    status: 1,
    expect: "新增共享可变状态 platform/state:default#object",
  },
  {
    name: "阻断命名运行时导出",
    overrides: {
      "files/named.ts": "export const named = 1;\nexport default { named };\n",
    },
    status: 1,
    expect: "只允许默认导出",
  },
];

let failed = 0;
for (const testCase of cases) {
  const root = fixture(testCase.overrides);
  try {
    const result = runGate(root);
    const ok = result.status === testCase.status && result.output.includes(testCase.expect);
    if (!ok) {
      failed += 1;
      console.error(`[arch:selftest] FAIL ${testCase.name}`);
      console.error(`  expected status=${testCase.status}, contains=${JSON.stringify(testCase.expect)}`);
      console.error(`  actual status=${result.status}`);
      console.error(result.output.trim());
    } else {
      console.log(`[arch:selftest] OK ${testCase.name}`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
if (failed > 0) {
  console.error(`[arch:selftest] FAIL —— ${failed}/${cases.length} 用例失败`);
  process.exit(1);
}
console.log(`[arch:selftest] OK —— ${cases.length}/${cases.length} 用例通过`);
