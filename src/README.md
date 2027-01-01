# daemon TypeScript 工程（src/）

daemon 源码目录（**唯一的 TS 源码**）。部署运行入口为编译产物 `dist/ts/runtime.js`：

- `types.ts` / `module-shapes.ts` / `config.ts` / `runtime.ts`：公共类型契约（仅依赖 `node:*` 类型）/ 第三方 SDK 形状别名 / 入口 / 运行时（递归扫描 `dist/ts`，typed 优先）
- `../ARCHITECTURE.md`（ADR-001 ~ ADR-031）：业务模块目录、分层与依赖方向、契约与校验、共享状态、错误处理、发布纪律
- `../architecture/*.baseline.json`：循环依赖、共享单例与类型断言基线（含手写 as）；`../scripts/check-architecture.cjs`：架构门禁 R1–R8（含模块行数 ≤1,000；`npm run arch:check`）；`../scripts/check-empty-catch.cjs`：空 catch 审计（`npm run catch:check`）
- **9 个业务模块目录**（共 158 个模块，文件名即模块标识符，如 `platform/daemon-bootstrap.ts`）：
  `instances`（45：实例生命周期/命令/PTY/控制路由/输出日志）、`files`（32：文件管理/归档/上传下载/文件事件与路由）、
  `containers`（12：容器运行时与 Docker 适配）、`proxies`（5：代理池服务/配置/验证/socket 事件）、
  `scheduling`（4：定时任务/快速安装/Steam 工具）、`security`（12：鉴权/会话/密码学/访问控制）、
  `server`（2：Koa 装配与路由注册表）、`platform`（19：引导/配置/持久化/日志/本地化/系统指标）、
  `shared`（23：通用数据结构/协议与响应基础/错误码与脱敏/运行时指标/错误形状提取/OS 工具）；模块间用 `require("<业务模块>/<模块名>")` 引用，无需注册表；
  不设跨模块 re-export 聚合出口。`files` 与 `instances` 进一步按子域拆分（共 11 个子域）：
  `files/{manager,archive,upload,download,api}`、`instances/{lifecycle,commands,pty,output,control,query}`，
  specifier 为 `<业务模块>/<子域>/<模块名>`（最多三段）
- `tests/` + 根目录 `../vitest.config.mjs`：Vitest 离线单元/集成测试（905 用例 / 64 个测试文件：真实进程+socket 生命周期、实例配置密封、healthz/运行时指标、协议/上传/URL/压缩包模糊测试、socket 信封校验、拆分模块/路由覆盖率测试、低分支热点覆盖率测试、分支补充测试 `coverage-branches-*.test.ts`）
- `tests/e2e/` + 根目录 `../vitest.e2e.config.mjs`：真实环境 E2E（11 用例 / 5 文件：真实 Docker 容器、FlyManager Docker 生命周期、SOCKS4/SOCKS5/HTTP CONNECT/HTTPS 代理 + TLS、真实 DNS、并发负载）；`npm run test:e2e`，默认 CI 排除；见 `../docs/E2E-TESTING.md`
- `../docs/EMPTY-CATCH-AUDIT.md`：空 catch 审计说明（42 处均标注 `best-effort:` 原因；`npm run catch:check`）
- `../scripts/coverage.cjs`：nyc 覆盖率门禁（statements 78 / branches 73 / functions 76 / lines 78）

> P1 新增：`GET /healthz`（ok/uptime/instances/errors）；`deploy.sh health|watchdog`；`src/types.ts` 领域接口。
- `tsconfig.json`（根）：Project References 聚合 `core` / `app` / `tests`；`src/tsconfig.json` 聚合 core/app；`src/tsconfig.core.json` 负责 `types.ts`/`module-shapes.ts`/`module-contracts.generated.ts`/`shared/**`/`platform/**`（排除组合根 `daemon-bootstrap.ts`）；`src/tsconfig.app.json` 负责业务域、`server/**`、`runtime.ts`/`config.ts` 与组合根，并引用 core；`src/tsconfig.tests.json` 引用 core/app。`npm run typecheck:refs` 验证完整引用图。
- `tsconfig.strict.json` / `tsconfig.check.json`：严格检查 / CI `--noEmit` 检查（覆盖全部 `src/**/*.ts`，包括 tests）。
- 构建/类型检查使用 TypeScript **7.1.1-rc**（`typescript-native` alias，`target`/`lib` = **ES2026**；Android 由官方 `@typescript/typescript-android-arm64` 平台包提供）；ESLint 使用 `typescript@5.9.3`（devDependency，typescript-eslint 尚不支持 TS7 API，`tsconfig.eslint.json` 取该工具链支持的最高档 `ESNext`）。两类配置均已移除 `esModuleInterop`/`allowSyntheticDefaultImports`，不再为 CJS 默认导入提供隐式互操作。
- 构建：`build:ts` 直接执行 `tsc -b`（保留增量信息，不再每次 `clean`）；需要干净产物时使用 `build:ts:clean`，`deploy.sh` 就地构建即调用后者。
- ESLint：type-aware，`no-explicit-any`/`no-floating-promises`/`no-misused-promises`/`await-thenable`/`consistent-type-imports`/`no-unsafe-*`（五条）全为 error，**无 bulk suppressions**；no-unsafe 存量已全量清零（2026-12-13），规则进主配置。typed require 迁移后显式 `any` 为 0；`WebpackRequire` 为显式泛型 `require<T>(spec)`（默认 unknown），由 `types.ts` 注释 + `webpack-require.contract.test.ts` 编译期锁绑定（见 ADR-022），无 `namespace`。业务模块禁止 `module.exports`/`createRequire`（ESLint `no-restricted-syntax`；仅装载器 `runtime.ts` 与测试豁免）；模块间依赖注入仍由 `runtime.ts` 的自研 require 运行时承载。
- `../scripts/module-contracts.manifest.json` → `src/module-contracts.generated.ts`：158 个模块的集中公共契约；`contracts:check` 校验 manifest↔生成文件，`contracts:runtime-check` 在构建后校验每个契约顶层必选成员（含 `default` 互操作面）与 `default` 一层必选成员均在真实导出上存在。
- `../ci.sh`：架构/契约门禁 → ESLint（含 no-unsafe-*）→ any 口径 grep → Prettier check → tsc `--noEmit` → strict → Project References → build+test+coverage → 运行时契约形状 → webpack 构建+smoke → smoke → 负例（10 步）
- `../scripts/install-hooks.cjs`：安装 Husky 风格 pre-commit + lint-staged（兼容「包根为 git 根」与「daemon/ 为 git 根」两种布局）

> webpack 可选构建：`npm run build:webpack`（先 tsc 再打包为 `dist/daemon.webpack.cjs`）。

说明：模块按业务能力组织在 9 个业务模块目录下；第三方 SDK 形状别名集中在 `module-shapes.ts`；架构约束见 `../ARCHITECTURE.md`，本地执行 `npm run arch:check` 校验。
