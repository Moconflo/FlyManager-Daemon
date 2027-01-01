/**
 * 独立依赖边界复核：与自研 arch:check 互为第二道门禁。
 * - 禁止运行时模块循环依赖；
 * - 禁止领域层反向依赖 interface/HTTP 层；
 * - 禁止基础层（shared/platform）反向依赖上层，组合根 daemon-bootstrap 例外。
 * 只分析参与架构门禁的业务模块目录；类型集中文件 types.ts 与测试目录不在此规则范围。
 */
"use strict";

module.exports = {
  forbidden: [
    {
      name: "no-circular",
      comment: "运行时模块循环依赖必须为 0（与 architecture/cycles.baseline.json 基线一致）。",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "domain-no-interface",
      comment: "领域层不得依赖 server/interface 层；路由与 HTTP 适配只能由组合根装配。",
      severity: "error",
      from: { path: "^src/(files|instances|containers|proxies|scheduling|security)/" },
      to: { path: "^src/server/" },
    },
    {
      name: "foundation-no-upper",
      comment: "基础层（shared/platform）不得反向依赖 domain/interface；platform/daemon-bootstrap 组合根例外。",
      severity: "error",
      from: { path: "^src/(shared|platform)/", pathNot: "^src/platform/daemon-bootstrap\\.ts$" },
      to: { path: "^src/(server|files|instances|containers|proxies|scheduling|security)/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    includeOnly: { path: "^src/(shared|platform|server|files|instances|containers|proxies|scheduling|security)/" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { extensions: [".ts", ".js"] },
  },
};
