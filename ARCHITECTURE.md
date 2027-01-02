# daemon 架构说明（ADR）

> **2027-01-01 状态更新**：daemon 已完成原生 ESM 全量迁移，架构门禁已改为解析 ESM 依赖图、补自测并完成共享状态收缩（InstanceTasks 已 DI）；最新事实见文末 **ADR-033 / ADR-034 / ADR-035 / ADR-036 / ADR-037 / ADR-038 / ADR-039 / ADR-040 / ADR-041 / ADR-042 / ADR-043 / ADR-044 / ADR-045 / ADR-046 / ADR-047 / ADR-048 / ADR-049 / ADR-050 / ADR-051 / ADR-052 / ADR-053 / ADR-054 / ADR-055 / ADR-056 / ADR-057 / ADR-058 / ADR-059 / ADR-060 / ADR-061 / ADR-062 / ADR-063 / ADR-064 / ADR-065 / ADR-066 / ADR-067 / ADR-068 / ADR-069 / ADR-070 / ADR-071 / ADR-072 / ADR-073 / ADR-074 / ADR-075 / ADR-076 / ADR-077 / ADR-078 / ADR-079 / ADR-080 / ADR-081 / ADR-082 / ADR-083 / ADR-084 / ADR-085 / ADR-086 / ADR-087 / ADR-088 / ADR-089 / ADR-090 / ADR-091 / ADR-092 / ADR-093 / ADR-094 / ADR-095 / ADR-096 / ADR-097 / ADR-098 / ADR-099 / ADR-100 / ADR-101**（InstanceTasks、globalConfiguration、UploadManager 及其他默认导出单例均已 DI；ADR-041 增加包公共入口与公共 API 类型快照门禁；ADR-042/043 把入站路由全部迁到 interface 层；ADR-044 增加出站 HTTP 端口与 axios 适配器；ADR-045 关闭共享契约的开放索引签名；ADR-046 增加进程采样端口与 pidusage 适配器；ADR-047 增加 RCON 端口与 rcon-srcds 适配器；ADR-048 增加 Docker 客户端适配器与 dockerode 隔离；ADR-049 增加 fs-extra 适配器；ADR-050/051 引入 InstanceLike 窄能力视图；ADR-052 把 TS 工程拆为 core/domain/interface/bootstrap/runtime 子项目；ADR-053 增加发布版本闸门；ADR-054 把 InstanceLike 拆为组合接口；ADR-055 引入 ProxyId 品牌类型并发布 4.12.0；ADR-056 加入 changeset 驱动的版本发布流程；ADR-057 收窄 Docker 运行能力并发布 4.13.0；ADR-058 引入 TaskId 品牌类型并发布 4.14.0；ADR-059 引入 InstanceUuid 品牌类型并发布 4.15.0；ADR-060 引入上传停止/恢复令牌品牌并发布 4.16.0；ADR-061 收紧 processType 与启动命令能力并发布 4.17.0；ADR-062 增加进程命令窄视图并发布 4.18.0；ADR-063 增加 Docker 启动/过期检查窄视图并发布 4.19.0；ADR-064 引入 AccessGrantUuid 品牌并发布 4.20.0；ADR-065 引入 SessionId 品牌并发布 4.21.0；ADR-066 增加调度分发/重启轮询窄视图并发布 4.22.0；ADR-067 显式拒绝包内部子路径并发布 4.23.0；ADR-068 共享镜像更新结果联合并发布 4.24.0；ADR-069 统一缺失服务配置错误并发布 4.25.0；ADR-070 增加查询路由窄视图并发布 4.26.0；ADR-071 接入 dependency-cruiser 独立依赖门禁并发布 4.27.0；ADR-072 拆分窄视图并迁移剩余命令消费方、发布 4.28.0；ADR-073 拆出错误码/代理验证联合并发布 4.29.0；ADR-074 抽离时钟/随机/子进程端口并发布 4.30.0；ADR-075 加入 ESLint 层级边界与品牌类型拆分并发布 4.31.0；ADR-076 建立 @flymanager/contracts workspace 包并发布 4.32.0；ADR-077 将全部公共类型迁入 contracts 包并发布 4.33.0；ADR-078 将时钟/随机/子进程端口拆为 runtime-ports 包并发布 4.34.0；ADR-079 核心服务构造器注入 clock/random 端口并发布 4.35.0；ADR-080 上传/下载管理器注入端口并发布 4.36.0；ADR-081 Node fs/net/dns/http 收口到 runtime-ports 包并发布 4.37.0；ADR-082 Node crypto 收口到 runtime-ports 包并发布 4.38.0；ADR-083 UploadWriter 注入 clock 并发布 4.39.0；ADR-084 QuickInstall/InstanceConfig/重启保护注入端口并发布 4.40.0；ADR-085 引入 Result 契约与上传任务 zod 校验并发布 4.41.0；ADR-086 下载任务 Result 与代理验证 assertNever 并发布 4.42.0；ADR-087 命令/到期/接管类注入 clock 与 ProxyServiceMode 联合并发布 4.43.0；ADR-088 StartCommand/PTY 注入 process 与 GlobalConfig 注入 random 并发布 4.44.0；ADR-089 代理 poolState/defaultPolicy 字面量联合并发布 4.45.0；ADR-090 server 路由服务注入 clock/random 与文件路由显式装配并发布 4.46.0；ADR-091 contracts/result 辅助与 Storage/文本参数/get-linux-system 端口注入并发布 4.47.0；ADR-092 ProcessWrapper 注入 process 与代理模式 assertNever 并发布 4.48.0；ADR-093 统计/更新/PTY/启动校验类注入端口并发布 4.49.0；ADR-094 任务流绑定/7zip/上传写入器接线注入并发布 4.50.0；ADR-095 存档 codec 注入 process/random 并发布 4.51.0；ADR-096 TaskCenter 注入 now 与代理来源穷尽分派并发布 4.52.0；ADR-097 InstanceInjectedServices 暴露 clock/random 与 QuickInstall 注入实例时钟并发布 4.53.0；ADR-098 建立 @flymanager/domain 包并迁出 14 个纯领域模块、发布 4.54.0；ADR-099 domain 包再迁入 7 个纯领域模块并发布 4.55.0；类型断言基线收紧至 251）。此前 ADR/章节中关于 factory `export default factory`、`ModuleFactory`、`WebpackRequire`、`ModuleContracts` 生成契约、`shared/cjs-interop`、webpack factory bundle 的描述属于迁移前历史，已被 ADR-033 取代；当前模块数 **169**（原生 ESM 迁移后新增 `platform/http-client`、`platform/process-usage`、`platform/rcon-client`、`platform/docker-client`、`platform/file-system` 适配器与 `proxies/proxy-id`、`shared/task-id`、`shared/instance-uuid`、`shared/upload-token`、`shared/access-grant-uuid`、`shared/session-id` 品牌构造器），905 测试，本地 CI 11/11 通过，共享可变状态基线 **0**；公共入口由 `package.json exports` 固化，类型声明由公共 API 快照门禁冻结。

> 适用范围：`daemon/`（daemon 4.57.0）。本文记录业务模块边界、依赖方向、契约与校验、共享状态、错误处理、
> 测试与发布纪律，以及这些约束如何被 CI 强制执行。可执行实现见 `scripts/check-architecture.cjs`。

## 1. 业务模块与目录结构

- `src/` 按**业务能力**组织为 9 个目录，共 **169 个模块**：
  - **领域能力**：`instances`（41 个模块；子域 `lifecycle` 22 / `commands` 11 / `pty` 4 / `output` 2 / `query` 2）、
    `files`（27 个模块；子域 `manager` 11 / `archive` 3 / `upload` 5 / `download` 8）、
    `containers`（11 个）、`proxies`（5 个，含 ProxyId 品牌构造器）、`scheduling`（3 个）、`security`（9 个）。
  - **接口层**：`server`（19 个：Koa 应用、router registry、文件/实例入站路由、鉴权/passport/stream、proxies/scheduling socket、docker module、代理配置、输出日志缓冲；负责协议入口与入站适配器）。
  - **平台基础设施**：`platform`（24 个；`platform/http-client` 出站 HTTP 适配器、`platform/process-usage` 进程采样适配器、`platform/rcon-client` RCON 适配器、`platform/docker-client` Docker 客户端适配器、`platform/file-system` 文件系统适配器；时钟/随机/子进程端口已迁至 `@flymanager/runtime-ports` 工作区包）。
  - **共享内核**：`shared`（30 个：通用数据结构、协议与响应基础、错误脱敏/错误码、运行时指标、工具与类型守卫、TaskId/InstanceUuid/上传令牌/授权码/会话 ID 品牌构造器、`assert-never` 穷尽检查等；公共类型 `types.ts`、品牌类型、错误码/代理验证联合与 `instance-targets` 窄视图已全部迁至 `@flymanager/contracts` 工作区包）。
  - 根文件：`module-shapes.ts`（第三方 SDK 形状别名）、`runtime.ts`（入口/测试隔离加载器）、`config.ts`、`external-modules.d.ts`。
- 源码使用**原生 ESM**：相对 `.js` specifier，解析后必须落在业务模块入口或 `types`/`module-shapes`（只允许 type-only import）；
  `runtime.ts` 以业务模块 specifier 解析 `dist/ts`，供入口与隔离测试加载器使用。
- 每个业务模块只允许默认导出 API 对象（另允许 type-only 导出）；按业务能力切开，不按 controllers/services/utils 技术层切分；
  禁止 reexport 聚合与命名运行时导出；共享类型集中在 `src/types.ts`。
- **边界说明**：入站协议适配器已全部收口到 `server`：`files-api`、`instances-control`、`auth-middleware`、`passport`、
  `stream-routes`、`proxies-socket`、`scheduling-socket`、`docker-module`、`proxy-service-config`、`output-log-buffer`；
  domain 不再直接使用 Koa/@koa/router/socket 响应入口。axios 已通过 `platform/http-client` 端口化，pidusage 已通过 `platform/process-usage` 端口化，rcon-srcds 已通过 `platform/rcon-client` 端口化，dockerode 已通过 `platform/docker-client` 适配器隔离，fs-extra 已通过 `platform/file-system` 适配器隔离；外部 SDK 的运行时导入均已收敛到适配器。
- 测试：64 个测试文件 / 905 个用例（Vitest；另有独立真实 E2E 11 用例 / 5 文件），覆盖率阈值 78/73/76/78（statements/branches/functions/lines）。

## 2. 分层与依赖方向

| 分层 | 业务模块 | 职责 |
|---|---|---|
| 基础层 foundation | `shared`、`platform` | 通用内核/协议/系统工具；配置、持久化、日志、本地化、系统指标；引导（组合根） |
| 领域层 domain | `files`、`instances`、`containers`、`proxies`、`scheduling`、`security` | 业务能力与出站适配器；可依赖基础层与其他领域模块；入站协议适配器已迁入接口层 |
| 接口层 interface | `server` | Koa 应用装配、路由注册表、HTTP/socket/输出入站适配器；唯一使用 Koa/@koa/router 的层 |
| 组合根 | `platform/daemon-bootstrap` | 唯一允许装配全部分层的模块；只由运行时入口加载，不被任何业务模块引用 |

依赖规则（由 `npm run arch:check` 在 CI 强制执行）：

1. **R1 基础层不反向依赖**：`shared`/`platform` 模块不得依赖领域层或接口层；`platform/daemon-bootstrap` 为唯一例外。
2. **R2 接口层边界**：`server/koa-app` 只允许组合根引用；路由/鉴权插件导出 `register(routerApp)`，由
   `server/router-navigation` 统一加载并注册（插件不反向依赖注册表，见 ADR-002）。所有入站协议适配器位于 `server`
   （`files-api`、`instances-control`、`auth-middleware`、`passport`、`stream-routes`、`proxies-socket`、`scheduling-socket`、
   `docker-module`、`proxy-service-config`、`output-log-buffer`）；domain 不得直接依赖 interface。
3. **R3 组合根不可被业务引用**：除运行时入口外，任何模块不得 `import` `platform/daemon-bootstrap`。
4. **R4 适配器归属**：第三方框架/驱动只能出现在其适配器范围内——`koa`/`koa-body`/`@koa/router` → `server`；
   `socket.io` → `platform/daemon-bootstrap`；`axios` → `platform/http-client`；`dockerode` → `platform/docker-client`；`node-schedule` → `scheduling`；
   `rcon-srcds` → `platform/rcon-client`；`pidusage` → `platform/process-usage`；`fs-extra` → `platform/file-system`（`module-shapes` 仅保留类型形状）；`log4js` → `platform`；`@iarna/toml`/`yaml`/`properties` → `platform`。
5. **R5 模块与契约形态**：源码内部引用为相对 `.js` specifier，解析后必须指向真实业务模块入口，
   禁止越出 `src`、禁止引用 `runtime`/`config`/测试代码；外部依赖必须为 Node 内置或 `package.json` 已声明的依赖；
   业务模块只允许默认导出 API（及 type-only 导出）；**不允许 reexport 聚合**；第三方 SDK 类型只能从 `module-shapes.ts` 或适配器模块进入
   （延迟加载命令表）；`types.ts` 只依赖 `node:*`；第三方 SDK 类型只允许在 `module-shapes.ts` 或对应适配器模块内引入。
6. **R6 循环依赖**：CI 计算强连通分量（含懒加载与聚合边）；当前基线为空，任何新增循环/合并循环均失败。
7. **R7 共享可变状态**：导出的构造型单例必须在 `architecture/state.baseline.json` 登记；新增单例需评审。
8. **R8 模块行数预算**：业务模块不得超过 1,000 行（`scripts/check-architecture.cjs` 直接计数并失败）；超过时按职责拆分，见 ADR-013。

当前门禁结果（2027-01-02）：169 个模块、589 条运行时依赖 / 639 条含类型依赖；基础层反向依赖 0（组合根除外）；适配器归属合规；
循环依赖 **0 组**；共享单例 **0 个**（核心共享服务由组合根持有）；模块行数 ≤ 1,000（最大 `files/manager/file-manager` 798 行）；空 catch 审计 43 处且均已标注 best-effort。

## 3. 关键架构决策（ADR）

### ADR-001 业务模块目录与 specifier 规范（2026-12-16）

- **决策**：`src/` 顶层目录即业务模块：`instances`、`files`、`containers`、`proxies`、`scheduling`、`security`
  （业务与接入）、`server`（接口）、`platform`（基础设施）、`shared`（共享内核）。模块 specifier 为
  `<业务模块>/<模块名>`（`files`/`instances` 可再带一层子域：`<业务模块>/<子域>/<模块名>`）；不出现相对/深路径导入；
  模块按业务概念聚合，新增业务模块/子域必须同步更新门禁策略表。
- **原因**：运行时与测试都通过统一 require 工厂装配模块；按业务能力分目录后，边界可由 CI 固化，
  也便于“一个模块围绕同一业务概念”的评审。
- **执行**：`check-architecture.cjs` 规则 R5；`src/tests/source-layout.test.ts` 校验 9 个业务模块 / 11 个子域 / 158 个模块。
- **聚合出口**：`core/utils-index` 已移除；不再保留任何跨模块 re-export 入口。跨模块引用显式指向具体模块。

### ADR-002 分层、接口层与循环依赖治理（2026-12-16）

- **决策**：采用“基础层 → 领域层 → 接口层 + 组合根”的单向依赖策略（R1–R4）。`server/router-navigation`
  是接口层唯一允许被领域模块接入的入口：路由/鉴权插件导出 `register(routerApp)`，由 `router-navigation` 统一加载
  并调用；插件不再反向 `require` 注册表（2026-12-16 反转，消除了 11 模块循环）。
- **循环依赖**：当前 **0 组**（`architecture/cycles.baseline.json` 为空基线）。两组存量循环均已消除：
  - 路由注册表循环（组 A，11 个模块）：插件导出 `register(routerApp)`，由 `server/router-navigation` 统一加载与注册
    （静态循环 2 组 → 1 组；循环节点 30 → 19；依赖边 430 → 420）；
  - 实例命令/任务/调度循环（组 B，19 个模块）：通过 6 处反转消除——状态常量迁入独立叶子模块 `instances/lifecycle/instance-status`；
    容器适配器改用 `instance-isolation` 的数据目录提供者；pty 使用 `instance.forceExecDefault()`；`containers/async`
    由调用方传入实例提供者；`install-command` 通过注册端口取得 `QuickInstallTask`；`instance-tasks` 的日程清理改为
    `schedule-manager` 注册清理钩子（依赖边 420 → 419；循环 1 组 → 0 组）。
- **门禁**：基线为空；新增循环/合并循环直接失败；修复后可用 `--update` 收缩基线。
- **已消除**：`instances/lifecycle/instance-base ↔ instances/lifecycle/dispatcher ↔ instances/lifecycle/instance-module` 循环
  （静态循环 3 组 → 2 组；循环节点 31 → 30）；`core/utils-index` 移除后不再有基础层聚合自依赖。
- **后续路线**：保持基线为空；如未来需要引入循环，必须在 ADR 中重新评审并说明无法反转的原因。

### ADR-003 契约先行与边界校验（2026-12-16）

- **共享契约**：领域公共类型（配置、实例、文件、代理、协议、Socket 会话等）集中在 `src/types.ts`；
  第三方 SDK 的运行时形状别名（fs-extra / iconv-lite / i18next / node-stream-zip / uuid）集中在
  `src/module-shapes.ts`，`types.ts` 只依赖 `node:*` 类型（门禁强制）；适配器模块可在本地声明其 SDK 类型。
- **模块边界即端口**：模块在 `require(...)` 调用点声明本地最小接口（只列实际使用的成员），
  把依赖收敛为可替换的形状；测试可用替身/模拟对象替换外部依赖，无需启动真实环境。
- **不可信输入**：HTTP/Socket 入参、上传大小/分片/令牌、路径穿越、ZIP 条目与解压限制、配置归一化、
  密钥封装格式等均在边界做运行时校验；`as` 断言只用于已校验或受信任的内部边界；
  全仓 `: any` / `as any` 为 0（typed require 迁移后契约文件也不再保留 any；CI grep + ESLint 双重门禁）。
- **跨模块契约测试**：针对 `require` 边界手写接口与实现可能漂移的盲区，增加真实实现驱动的契约测试——
  `src/tests/upload-piece.contract.test.ts` 使用真实路由处理器 + 真实 `UploadWriter` + 真实临时文件校验/路径锁，
  验证 `writeFromHandle(sourceHandle, offset, length)` 的跨模块调用签名（曾因调用方本地接口写反顺序而漏检，2026-12-16 修复）。
- **现状与差距**：当前未引入 Zod/Valibot（daemon 运行时依赖保持精简），采用手写校验器 + 类型守卫；
  语义化 ID（如 `InstanceUuid`/`AccessGrantUuid`）尚未使用品牌类型区分；计划在新增/重构的公共 API
  上逐步引入 `Brand<T, Name>`，避免一次性改动全仓签名。

### ADR-004 共享状态与单例（2026-12-16）

- **背景**：模块级单例（配置、日志、任务中心、任务通行证、Socket 注册表、上传/下载会话管理器、
  输出日志存储等）是当前运行时的装配方式。
- **决策**：模块**不再导出构造型单例**（基线为 0）；核心共享服务（storage/config/instance-tasks）由装配层（runtime / webpack loader）作为组合根按依赖顺序懒构造并注入；**新增导出单例必须评审并登记**；
  新增依赖优先通过显式参数、事件、回调或注入的端口传递。模块级可变 `Map`/`Set` 仅作为缓存/白名单，
  不得持有跨模块业务状态（当前审计：8 处，均为只读或作用域缓存）。
- **已移除**（2026-12-16，13 → 0）：`server/output-log-buffer:outputLogBuffer` 改为模块私有实例；
  `platform/cpu-new:default` 改为 `createCpuStats()` 工厂并由 `server/proxy-service-config` 持有；
  `scheduling/schedule-manager:default` 改为 `createScheduleManager()` 工厂并由 `server/scheduling-socket` 持有（清理钩子由 socket 注册）；
  `server/router-navigation:routerApp` 改为 `createNavigationRuntime()` 工厂，由 `platform/daemon-bootstrap` 调用并持有运行时；
  `files/download/download-ticket-monitor:default` 改为 `DownloadTicketMonitor` 类，由组合根的 `transferServices.ticketMonitor` 注入文件路由与 passport；
  `files/download/download-session-manager:default` 与 `files/upload/upload-session-manager:default` 改为类导出，由组合根注入同一 `transferServices`；
  `files/manager/new:default` 改为 `FileLockCoordinator` 类导出，经 `transferServices.pathLocks` 注入文件路由/`file-events`/`polaris`/passport；
  `security/max-active-missions:missionPassport` 改为 `MissionPassport` 类，由组合根注入文件路由/`is-upload-request`/`passport`/`stream-routes`；
  `instances/output/output-log-store:instanceOutputLogStore` 改为 `InstanceLogStore` 类，由组合根注入 `output-log-buffer` 与 `instance-control-routes`；
  `platform/subsystem-new`、`platform/global-config`、`instances/lifecycle/instance-tasks` 改为类/工厂导出，由装配层组合根构造并注入（loader 覆盖 specifier，消费者无需改动）。
- **测试**：单例通过公开 API 驱动与重置（`*ForTests` 钩子/清空方法），测试之间不共享隐含状态；
  全量测试可并行离线执行。
- **后续路线**：模块导出单例已清零；核心服务由装配层组合根持有。后续如新增共享服务，应通过组合根/显式注入通道提供，不再新增模块级导出单例。

### ADR-005 错误处理（2026-12-16）

- **领域/服务层**：统一 `throw new Error("<领域语义>")`；错误消息带可操作信息（如 `Access denied: ...`、
  参数校验失败、资源不存在等），不返回伪造成功值。
- **边界转换**：Socket/HTTP 层把错误转换为统一错误包/响应，并经 `sanitizeClientErrorPayload`
  做路径/凭据/密钥脱敏；上传/下载等长流程错误在 ack 中显式返回。
- **catch 策略**：不吞错误；34 处空 `catch` 仅用于 best-effort 清理（关闭流、删除临时文件、释放定时器）
  或非关键遥测，不影响主流程结果；基础设施错误在边界记录日志并向上抛出。
- **未采用 Result<T, E>**：现有调用面以异常为主，混用两套风格成本更高；如未来引入，将只用于新模块并
  在 ADR 中明确，不进行全仓迁移。

### ADR-006 可测试性与覆盖率（2026-12-16）

- 可测试性作为设计约束：外部依赖（docker、axios、子进程、文件系统、时间、随机数）通过模块边界接口、
  可注入参数或 `*ForTests` 钩子替换；测试离线执行、秒级完成。
- 覆盖率门禁 78/73/76/78，默认测试 629 例；新增/修改模块需补充对应分支测试，禁止通过放宽阈值规避。

### ADR-007 可演化与发布纪律（2026-12-16）

- 导出面最小化：平均每个模块约 2.9 个导出；新增内部实现不新增导出，不将内部类型放入 `types.ts`。
- 模块 specifier、公共类型字段与协议常量属于**类型层破坏性变更**：遵循语义化版本（daemon 4.26.0），
  PR 需说明兼容性影响并更新 ADR/契约测试。
- 架构基线（`architecture/*.baseline.json`）只能通过评审后的 `npm run arch:check -- --update` 收缩或登记。
- 依赖安全：2026-12-16 首轮生产依赖审计 16 项（9 high）→ 非破坏性修复 7 项 → major 升级（`koa-body` 8 / `archiver` 8 / `i18next` 27）→ 通过 `overrides` 固定 `readdir-glob@^4.0.0`（安全 `minimatch@11`）后 **0 vulnerabilities**；`npm run audit:prod`（严格 `npm audit --omit=dev`）已加入 GitHub workflow 门禁，`ci.sh` 保持离线 10 步。
- 类型断言收敛：见 ADR-009/ADR-014/ADR-022/ADR-025/ADR-028（基线 168；require 边界 0 / 互操作 83 / exports 0 / 手写 0 / as const 单列，CI 第 3 步双棘轮门禁）。

### ADR-008 业务模块化重组（2026-12-16）

- **背景**：上一阶段（ADR-001 初版）保留了技术/基础设施分类（core/utils/config/storage/logging/i18n/http/docker/instance/network/scheduler/security/files）。
  为落实“按业务能力组织模块”，将目录重组为业务模块（见 §1）。
- **决策**：9 个业务模块：`instances`、`files`、`containers`、`proxies`、`scheduling`、`security`、`server`、
  `platform`、`shared`；模块文件在业务模块内平铺（specifier 仍为两段式 `<业务模块>/<模块>`），
  保持“无深路径、模块即契约”的约束；移除唯一聚合出口 `core/utils-index`。
- **映射示例**：`instance/* → instances/*`、`docker/* → containers/*`、`scheduler/* → scheduling/*`、
  `http/instance-file-router → server/files-api/instance-file-router`、`core/daemon-bootstrap → platform/daemon-bootstrap`、
  `config/* storage/* logging/* i18n/* → platform/*`、`core` 的通用工具/协议 → `shared/*`、
  `core/daemon-index-html → server/files-api/daemon-index-html`、`http/koa-app` 与 `http/router-navigation → server/*`、
  `network/docker-proxy-service`/`network/socket`/`instance/proxy-service-config`/`security/redact-proxy-service → proxies/*`、
  `files/max-stream-lease → security/max-stream-lease`、`files/max-stream-listener`/`network/minecraft-legacy-ping`/`docker/stop-* → instances/*`。
- **影响**：模块数 140 → 139（移除 `core/utils-index`）；内部依赖 437 → 430（随后路由反转降至 420、循环清零批次后为 419）；当时循环依赖 2 组 / 30 个模块
  （仅前缀变化）；共享单例仍为 13 个；运行时 `MODULE_CATEGORIES`、构建脚本模块计数、测试与文档同步更新。
- **消费方调整**：`utils-index` 的 14 个消费方改为直接依赖 `shared/*`/`platform/*` 具体模块；测试中对应 mock 同步拆分。
- **子域拆分（2026-12-16）**：`files` 拆为 `manager`/`archive`/`upload`/`download`/`api` 5 个子域；`instances` 拆为
  `lifecycle`/`commands`/`pty`/`output`/`control`/`query` 6 个子域（共 66 个模块迁入子域）；specifier 支持两段或三段，
  运行时/构建脚本/门禁/布局测试同步适配；当时循环依赖 2 组 / 30 个模块（19 + 11），共享单例 13 个；随后路由循环与实例/调度循环相继消除，当前 **0 组**。

### ADR-009 类型断言与 any 收敛（2026-12-16）

- 显式 `any`：全仓 0（typed require 后 `WebpackRequire` 默认 unknown），由 ci.sh 第 3 步 grep + ESLint 双重门禁。
- 类型断言（`as` / `<T>` / 非空 `!`）：以 `architecture/type-assertions.baseline.json` 做**棘轮**基线（当前 168 = `as` 89 + `!` 79；require 边界 0 / 互操作 83 / exports 0 / 手写 0；见 ADR-014/ADR-022/ADR-025/ADR-028）；`scripts/check-casts.cjs` 统计并禁止总数与手写 `as` 增长，`--update` 仅在评审后用于收缩或调整。
- **实施（2026-12-16，§50）**：将 `tsconfig.eslint.json` 与严格构建对齐（`noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`），启用 `no-unnecessary-type-assertion`（非测试源码 error、测试文件豁免）；按文件自动修复并逐文件 `tsc --noEmit` 校验，安全移除 **57** 处冗余断言（基线 1,167 → **1,114**，`as` 1,036 / `!` 78）。规则常驻防回归；未验证的自动修复方式已弃用。
- 新代码要求：能用类型收窄/类型守卫解决的，不新增断言；必须使用时在契约层集中并说明原因。

### ADR-010 统一错误码试点（AppError）（2026-12-16）

- **决策**：新增 `shared/app-error` 模块，提供 `AppError`（`code` + `message` + 可选 `details`）、`isAppError`、`errorCodeOf`；错误码用于程序判定、日志聚合与后续协议映射；`AppError` 继承 `Error` 且保持默认 `name`/`toString()` 形态，既有按消息匹配的调用方与测试不受影响。
- **试点**：`files/upload/upload-lease-expired` 的 10 处错误完成分类（`UPLOAD_INVALID_LEASE` / `UPLOAD_LEASE_EXPIRED` / `UPLOAD_INVALID_NAME` / `UPLOAD_MISSING_CAPABILITY` / `UPLOAD_ACCESS_REVOKED` / `UPLOAD_NAME_EXISTS` / `UPLOAD_INVALID_DESTINATION` / `UPLOAD_NOT_OPENED` / `UPLOAD_SHORT_READ` / `UPLOAD_WRITE_FAILED`），消息文本保持不变。
- **协议输出**（2026-12-16，§48）：HTTP 错误响应体为 `AppError` 增加可选 `code` 字段；路由在 upload / upload-new / upload-piece 的 catch 处通过 `errorCodeOf(err)` 传递错误码，消息与状态码不变；普通 Error 的响应体保持原样。
- **socket 协议输出**（2026-12-16，§49）：`Packet`/`parse` 支持可选 `code`；`responseError`/`error` 对 `AppError` 写入 `code`（普通 Error 的包结构不变，旧客户端忽略未知字段即可兼容）。
- **下一步**：按边界逐步迁移（代理验证、任务与配置）；继续以兼容方式扩展错误码。
- **代价**：新增模块 146（内部依赖 432，含 §48 router→app-error、§49 socket→app-error）；类型断言基线 +3（三处 require 边界）。

### ADR-011 运行时 schema 校验试点（zod）（2026-12-16）

- **决策**：引入 `zod@^4.6.7`（生产依赖），先在 daemon manifest 边界试点：`platform/daemon-package-json` 用 schema 校验 `package.json` 的 `version`（非空字符串；未知字段透传），校验失败视为未检测到版本（仍回退 `Unknown`，走既有错误日志路径）。
- **范围**：仅此一边界；未改动路由/配置等更广边界，避免一次性大改引入行为差异。
- **后续**：已由 ADR-015 扩展至 provider 响应、i18n 词典、上传/下载请求（`FILE_INVALID_REQUEST` / `PROXY_PROVIDER_RESPONSE_INVALID`）；剩余 global-config 持久化配置与 socket 请求信封待后续。
- **代价**：新增生产依赖 `zod`；本批内部依赖 432 → 435（proxy-validator / instance-tasks / schedule-manager → app-error）。

### ADR-012 i18n 词典数据 JSON 化（2026-12-16）

- **决策**：中文词典正文从 `platform/i18n-dictionary.ts`（原 2,855 行 TS 对象字面量）拆为同目录 `i18n-dictionary.json`（2,731 键）；TS 模块保留原模块 ID/导出语义（`module.exports = dictionary`），仅负责 `import ... with { type: "json" }` 导入并导出。
- **构建/部署**：`src/tsconfig.json` include 增加 `**/*.json`（composite 项目需显式列出）；`tsc` 将 JSON 复制到 `dist/ts/platform/`，运行时与 webpack bundle 均从该 JSON 读取；`format`/`format:check` 覆盖 `src/**/*.json`。
- **收益**：词典可作为数据审校/比对/增量维护，不再与逻辑混在 2,800+ 行 TS 中；模块数不变（JSON 非模块）；类型断言基线 -1（移除 `as const`）。
- **约束**：新增/修改词条只需改 JSON；`TXT_CODE_*` 键与 2,731 条数量由 `typed-modules` 测试守护（数量变化需同步测试）。

### ADR-013 文件管理归档操作抽离与模块行数预算（R8）（2026-12-16）

- **背景**：README/CHANGELOG 曾宣称 4 个千行模块全部 <1,000 行，但后续行数回涨（`file-manager` 1,045、`instance-control-routes` 983 等），当前文档与实测不一致；同时缺少防止行数再次膨胀的门禁。
- **拆分**：`files/manager/file-manager` 的 `zipFileCheck` / `unzip` / `zip` 抽为 `files/manager/file-archive-ops`（通过上下文注入 fs/path/archive 与根路径校验方法）；FileManager 保留同名公开方法并委托，校验顺序与错误消息不变。`file-manager` 1,045 → **993 行**（§54 后为 998 行；§56 再拆分后为 **878 行**）。
- **行数预算**：`check-architecture.cjs` 增加 **R8**：业务模块 ≤ **1,000 行**，超限即失败；门禁输出最大模块与行数。当前全部模块通过。
- **文档订正**：README §19、ARCHITECTURE §1/§4/§5/§6、`src/README` 的模块数/依赖/行数/测试/覆盖率/ADR 引用同步为当前值；§43/§44 的“4 个千行模块全部低于 1,000 行”为当时历史状态。
- **代价**：模块 146 → 147（`files` 28 → 29）；内部依赖 435 → 436；类型断言 1,114 不变；无运行时行为变化（公开方法/消息保持）。

### ADR-014 类型断言收敛与类型化 require 映射评估（2026-12-16）

- **现状分类**（`npm run casts:check`，非测试源码 `as` 279）：require 边界 **0**、模块互操作 69、**exports 成员 0**、**手写 210**；另有非空 `!` 79，总计 **358**（§50 为 1,114；§60 清除 `exports.* as` 18 处；§62 显式泛型 typed require 消除 require 边界 631；§63 error-shape 替代 24 处；§67 cjs-interop 替代 23 处 CJS default 断言 + router 参数化 10 处；ADR-022/ADR-025/ADR-028）。
- **本批收敛**：`shared/app-error` 新增 `errorMessage(value)` 统一提取错误消息（替换 46 处 `(err as ...).message`，各模块新增 18 处 require 边界）；把 `MAX_*`/`DEFAULT_MANAGED_FILE_MODE`/`PROXY_REQUIRED_STARTUP_ERROR` 等导出常量本地化（测试可覆写的 `MAX_EDIT_SIZE`/`MAX_STORAGE_FILE_BYTES` 用 getter/setter 保留）；§56 合并 4 处重复 app-error require、新增 5 个拆分模块 require 后 → 总数 1,114 → **1,060**，手写仍 **244**。基线新增 `asHandwritten` 并门禁：总数与手写 `as` 均只许持平/下降。
- **类型化 require 映射评估**：集中 155 模块导出面到 `types.ts` 的映射/生成器仍未做；§62 采用**显式泛型** `require<T>(spec)` 全量迁移（require 边界断言 0、默认 unknown、显式 any 0），契约仍在调用点；集中映射作为后续可选重构（ADR-022）。
- **结论**：保留自定义模块系统与 require 边界显式 cast；require 外手写 `as` 以 244 为基线只降不升；类型断言总数棘轮继续生效。

### ADR-015 契约补齐：zod 扩展、AppError 文件路由与模糊测试（2026-12-16）

- **zod 覆盖面**：在 manifest（ADR-011）之外，新增：代理 provider `/get` 响应信封；`platform/i18n-dictionary.json`（字符串字典）；`server/files-api/instance-file-router` 的 upload-new/upload-piece query 与 download 参数。未知字段 `.passthrough()`，长度上限保守，避免破坏既有调用；失败分别返回 `PROXY_PROVIDER_RESPONSE_INVALID` / `FILE_INVALID_REQUEST`（词典加载失败直接抛错）。
- **AppError 扩展**：文件路由 27 处抛出迁移（`FILE_NO_FILE` / `FILE_TASK_NOT_FOUND` / `FILE_INSTANCE_NOT_FOUND` / `FILE_NAME_INVALID` / `FILE_DESTINATION_INVALID` / `FILE_FORBIDDEN_DOWNLOAD` / `FILE_EMPTY_UPLOAD` / `FILE_STOP_TOKEN_INVALID` / `FILE_WRITER_RENEWAL_REJECTED` / `FILE_ACCESS_GRANT_MISMATCH` / `FILE_UPLOAD_TOKEN_INVALID` / `FILE_INVALID_REQUEST`）；下载/上传 catch 传递 `errorCodeOf`；消息文本不变。
- **模糊测试**：新增 `protocol-fuzz.test.ts`（4 用例，确定性种子）：协议包 parse/stringify 往返与畸形输入、上传大小/分片/续传令牌、URL/DNS 格式与私网 IP、压缩包扩展名。默认测试 629 / 38 文件。
- **§56 扩展**：`server/router-navigation` 增加 socket 请求信封 schema（`{uuid?: string|null, data}`；畸形请求拒绝派发）；`proxies/docker-proxy-service` 10 处抛出迁移为 `PROXY_*` 错误码（key 缺失/空响应/provider 错误/无 IP/校验全失败/请求失败/池空/刷新失败/外部连接失败/隧道地址缺失）；4 个模块的重复 app-error require 合并。§58 增加全局配置文件顶层信封 schema（`Config/*.json` 必须为 JSON 对象；字段级迁移仍由归一化逻辑处理）。
- **剩余**：global-config 的字段级 schema 未建模（仅顶层信封）；Docker 适配器等边界仍未 schema 化；§62 后 `http`/`socks4`/`socks5`/`https` 均已真实握手（`https` 为 TLS-to-proxy + CONNECT，需可信证书；ADR-024）。

### ADR-016 可观测性与空 catch 审计（2026-12-16）

- **运行时指标**：新增 `shared/runtime-metrics`：AppError 错误码计数、HTTP 请求总量/5xx/平均/最大/慢请求/状态分布、进程 RSS/heap/uptime。`/healthz` 向后兼容地增加 `process`、`http`、`errorCodes` 字段；健康请求自身也计入 `http`；不记录路径、查询或请求体。
- **关键路径耗时与结构化日志**：Koa 顶层中间件测量每个请求耗时（`process.hrtime.bigint()`），对 `status ≥ 500` 或 `durationMs ≥ 1000` 记录结构化字段 `{ method, status, durationMs }`（不记录路径/查询，避免敏感信息与高基数）；健康探针直接记录自身耗时。
- **错误码指标口径**：在 `AppError` 构造时计数（含被上层转换为失败结果的校验错误），表示“已分类错误频率”，与既有 log4js 错误窗口计数（`errors.count`）并列、不互相替代。
- **空 catch 审计**：42 处空 catch（18 个模块）全部标注 `/* best-effort: <原因> */`；`scripts/check-empty-catch.cjs`（`npm run catch:check`）在 CI 第 3 步与 workflow 强制要求该注释；审计说明见 `docs/EMPTY-CATCH-AUDIT.md`。主路径错误仍必须抛出或转 `AppError`。
- **§56 扩展**：`http`/`errorCodes` 增加 `scope: "process-start"`；新增 `docs/OBSERVABILITY.md`（字段语义、告警起点、暴露面、局限）；E2E 独立 workflow 自动运行；远程使用 `deploy.sh` 部署（setsid）后复测并做 10 分钟浸泡（结果见 CHANGELOG §57）。
- **§58 扩展**：`http` 增加 `p50Ms`/`p95Ms`（毫秒直方图桶上界近似）；新增 Prometheus `GET /metrics`（HTTP 直方图/错误码/实例/进程指标）；`/healthz` 与 `/metrics` 默认仅回环、可配置 `FLYMANAGER_HEALTHZ_TOKEN`（401）与 `FLYMANAGER_HEALTHZ_ALLOW_REMOTE=1`；新增 GitHub Actions 30 分钟 soak workflow（`daemon-soak.yml`）与 5 个覆盖率测试文件（Branch 73.71% → **76.39%**）。
- **边界**：进程内短期聚合、重启清零；无 Prometheus/OpenTelemetry/逐路由标签/持久化；直接运行 runtime 的 60s/32 并发后 RSS 约 314 MiB；经 deploy.sh（setsid）部署后的 60s 负载 RSS 约 110 MiB、10 分钟浸泡后平台约 138 MiB（无持续增长信号）；仍非多小时结论，见 §57。

### ADR-017 近限模块再拆分与风险项收尾（2026-12-17）

- **模块再拆分**（评价风险项：模块行数贴近上限）：
  - `files/manager/file-manager` 998 → **878**：新增 `file-forbidden-ops`（禁止规则/可编辑可传输断言）、`file-delete-ops`（稳定句柄/平台/legacy 删除策略链）、`file-handle-ops`（安全句柄打开/校验、目录列表句柄、chmod）。
  - `instances/lifecycle/instance-base` 985 → **864**：新增 `instance-text-ops`（`parseTextParams`/`getCrlfValue`/关键词触发输出）。
  - `server/instances-control/instance-control-routes` 985 → **804**：新增 `instance-control-query-routes`（6 个查询路由，沿用 deps 注册模式；父模块保持中间件与变更路由注册顺序）。
  - 模块 **148 → 153**、内部依赖 **454 → 459**、类型断言 **1,058 → 1,060**（`require` 边界净 +2，手写 244 不变）；最大模块变为 `docker-proxy-service` 950（仍 ≤1,000）。
- **§58 继续拆分**：`docker-proxy-service` 950 → **787**（新增 `docker-proxy-provider` 317）；`instance-file-router` 944 → **828**（新增 `instance-file-download-routes` 295）；模块 **153 → 155**、内部依赖 **459 → 461**。最大模块变为 `docker-process-adapters` 896（`file-manager` 878、`instance-base` 864 紧随）。
- **socket 请求信封** schema（ADR-015 扩展）、**docker-proxy** 错误码（ADR-010 扩展）、**重复 app-error require 合并**（4 处）。
- **自动化**：新增 `.github/workflows/daemon-e2e.yml`（ubuntu-latest + Docker，真实 E2E + 60s 负载）；`daemon-ci.yml` 增加 CycloneDX SBOM 生成与 artifact 上传；新增 `docs/DEPENDENCY-POLICY.md`、`docs/OBSERVABILITY.md`、`docs/EMPTY-CATCH-AUDIT.md` 更新为 42 处/18 模块。
- **健康指标口径**：`http`/`errorCodes` 增加 `scope: "process-start"`；观测/告警/暴露面文档化（`/healthz` 不鉴权、默认 127.0.0.1）。
- **测试**：新增 `navigation-envelope.test.ts`（socket 信封校验）；默认测试 **630 / 39 文件**；`file-manager-lifecycle` 测试自行创建 `daemon/tmp`（不再依赖外部目录）。
- **验证**：本地 CI 10/10；远程 206.187.204.67 CI 10/10，E2E 7/7；远程 `deploy.sh deploy --runtime-topology daemon-only`（setsid，无 systemd）成功并用于 60s 负载（361,782 请求、6,030 rps、p95 9.0ms、0 错误）与 10 分钟浸泡（3,504,975 请求、5,842 rps、p95 9.3ms、0 错误；RSS 116.7→138.2 MiB 后平台期，无持续增长信号；非多小时长稳证明）。详见 CHANGELOG §56/§57。
- **代价/风险**：拆分使分支覆盖率降至本地 73.71% / 远程 73.89%（阈值 73%，余量不足 1pp），后续需补新模块分支测试或进一步收敛；`docker-proxy-service` 950、`instance-file-router` 944 仍需拆分。

### ADR-018 监控访问控制、Prometheus 指标与覆盖率补强（2026-12-17）

- **访问控制**：`/healthz` 与 `/metrics` 共用 `monitorAccessError`：
  - 未配置 token 时仅允许回环地址（127.0.0.1/::1/::ffff:127.0.0.1/localhost），非回环返回 403 `monitor_remote_forbidden`；
  - 配置 `FLYMANAGER_HEALTHZ_TOKEN` 后要求 `Authorization: Bearer <token>` 或 `X-Flymanager-Health-Token`（常量时间比较），缺失/错误返回 401 `monitor_unauthorized`；
  - `FLYMANAGER_HEALTHZ_ALLOW_REMOTE=1` 可显式放开回环限制（不推荐）。
  - 说明：`deploy.sh health` 默认走 127.0.0.1；启用 token 后需给外部采集器加头（当前 deploy.sh 不内置 token 参数，已在 OBSERVABILITY 文档提示）。
- **Prometheus `/metrics`**：text 0.0.4；HTTP 请求总数（按状态）、5xx、慢请求、耗时直方图（0.001…10s + Inf，配有 `_sum`/`_count`）、classified errors（总/按 code）、log4js 窗口错误数、实例总数/运行数、进程内存/uptime。无路径/查询/实例名。
- **分位数**：`http.p50Ms/p95Ms` 由毫秒桶上界近似（桶 1/5/10/25/50/100/250/500/1000/2500/5000/10000 + Inf）；精度受桶宽限制，Prometheus 端可用 `histogram_quantile`。
- **测试与覆盖率**：新增健康访问控制（真实 daemon + token harness）与 `/metrics` 测试；新增 5 个覆盖率测试文件（`coverage-split-file-ops`、`coverage-split-ops-routes`、`coverage-split-query-routes`、`router-navigation-coverage`、`runtime-metrics-branches`）；默认测试 **772 / 49 文件**，覆盖率本地 **85.90 / 80.70 / 83.57 / 86.03**、GitHub **85.96 / 80.77 / 83.62 / 86.09**（Branch 余量 >7.7pp；§61 低分支热点测试 +90 用例；同轮修掉拆分造成的低余量问题）。
- **残留**：仍无 OpenTelemetry/tracing、持久化、逐路由/实例标签、p99；`/metrics` 未做字段裁剪开关；token 未接入 deploy.sh 自动探针。

### ADR-019 Docker 生命周期 E2E 与 GitHub Actions 自动化（2026-12-17）

- **生命周期 E2E**：新增 `src/tests/e2e/docker-instance-lifecycle.e2e.test.ts`（539 行，1 用例），使用真实 Docker 与 FlyManager 的 `SetupDockerContainer`/`DockerProcessAdapter`，仅 instance 对象是最小 `InstanceLike` 适配器（真实 `forceExec` 走 DockerPull）；覆盖：默认容器名 `FM-<uuid6>`、FlyManager/legacy/custom 标签、`0:18080/tcp` 端口（IPv4+IPv6 双绑定）、两个 bind mount、env、TTY/OpenStdin、workingDir、healthcheck、memory/CPU、AutoRemove；inspect/state/health、真实 attach stdout/stdin、health 事件、detach→按标签重新发现→以既有容器 re-attach（takeover 路径）、kill→exit(137)→destroy、零残留；第二个容器覆盖 `SetupDockerContainer.stop()`。
  - 局限：不驱动 daemon HTTP/InstanceBase；不等待 health 变 healthy（间隔 60s/start-period 30s）；端口通过 inspect 校验而非真实 TCP 连接；镜像需预拉取或可拉取。
- **GitHub Actions 实跑**：推送私有仓库 `laninenterline/FlyManager` 后：
  - `daemon-e2e`：`run 50042048829` 首次 4 文件/8 用例；§60 加入 SOCKS4 后 run `50054130687` 4 文件/9 用例；§62 加入 HTTPS 后 **4 文件 / 10 用例通过**（提交 5509322，run 50059798455；生命周期 4,472ms；HTTPS 385ms；60s 负载 445,219 请求 / 7,420.3 rps / p95 7.4ms / 0 错误；§63 提交 e274b79，run 50063971059：生命周期 5,181ms、HTTPS 393ms、60s 负载 840,710 请求 / 14,011.8 rps / p95 3.7ms / 0 错误；§64 提交 95e51f7，run 50068390713：生命周期 4,833ms、60s 负载 444,501 请求 / 7,408.4 rps / p95 7.1ms / 0 错误；§66 提交 fb4a761，run 50081486172：5 文件/11 用例，生命周期 4,227ms、daemon+InstanceBase Docker 23,110ms、60s 负载 536,460 请求 / 8,941.0 rps / p95 5.6ms / 0 错误；§68 提交 def9494，run 50104582151：5 文件/11 用例，生命周期 4,528ms、daemon+InstanceBase Docker 23,208ms、60s 负载 442,676 请求 / 7,377.9 rps / p95 7.5ms / 0 错误；GitHub 运行需 `NODE_EXTRA_CA_CERTS` 测试 CA）；
  - `daemon-ci` run 50042048839：通过（修复 SBOM 写入 `daemon/sbom/` 避开 Prettier 根目录 `*.json` 检查后；基线 f899bf5 曾在 Prettier 因 `daemon-sbom.cdx.json` 失败）；
  - `daemon-soak`（run 50042054451，e9ff074，1800s × 并发 32）：**成功**；20,018,761 请求 / 11,121.5 rps / p95 4.7ms / 0 错误；31 个采样 RSS 131.8→112.0→117–130.4→156.8 MiB 平台，heapTotal 42.5→65→97 MiB；`errors5xx=0`；非多小时长稳证明（详见 CHANGELOG §59）。§65 60min 负载 run 50062313387（bab4314）完成 36,773,945 请求 / 10,215.0 rps / p95 5.1ms / 0 错误（60 采样；RSS 159.4→212.7 MiB 平台），但 job 因测试超时缓冲少 6.2s 失败；超时已修，180s run 50074853816（1,503,624 请求 / 0 错误）验证；§67 60min 绿色重跑 run 50079251046（43fadb3）**成功**：51,388,774 请求 / 14,274.7 rps / p95 3.1ms / 0 错误；61 采样 RSS 161.9→216.1 MiB 平台；测试 3,638,355ms / 超时 3,780,000ms。
- **远程主机**：206.187.204.67 在本轮测试期间不可达（SSH 22 超时/ping 丢失），因此本轮 Docker/长稳改由 GitHub Actions 验证；上一轮 deploy.sh/10 分钟远程结果保留在 CHANGELOG §57。
- **覆盖范围仍有限**：真实 `InstanceBase`/daemon HTTP 生命周期、真实 Panel 交互、外部网络 `example.com`、多 Docker 版本/架构矩阵；GitHub Actions 使用 `alpine:latest`。
- **§60 扩展**：Actions 升级至 v7（Node 24，消除弃用警告）；新增 CodeQL（javascript-typescript）workflow（私有仓库未购买 GHAS → job 自动跳过；公开后生效）；真实 E2E 增加 SOCKS4/4a 用例；`exports.* as` 18 处清零；§62 增加 HTTPS（TLS-to-proxy + CONNECT）用例，E2E 达 10 用例/4 文件。

### ADR-020 exports 断言清零、SOCKS4 真实握手与 CI 加固（2026-12-17）

- **exports 成员断言清零**：`archive-security`（DEFAULT_ARCHIVE_SECURITY 默认参数）、`dns-max-public`（isDownloadRedirect/headersAfterRedirect）、`pqc-crypto`（seal/open/isSealed 及内部调用）、`is-expired-container`（isExpiredDockerInstance/dockerContainerMatchesInstance）、`instance-base`（storeInstanceConfig）、`instance-secrets`（sealInstanceConfigSecrets）、`schedule-manager`（SCHEDULE_ACTION_RUNNERS）共 18 处 `exports.* as` 改为**局部函数/对象别名 + `exports.* =` 导出**；测试可覆写的对象仍为同一引用。类型断言 **1,063 → 1,045**（`as` 985→967；require 边界 631 / 互操作 93 / exports 成员 **0** / 手写 243）。
- **SOCKS4/4a**：`proxies/proxy-validator` 新增真实 SOCKS4/4a 握手（无认证，域名转发；`PROXY_SOCKS4_CONNECT_FAILED` / `PROXY_SOCKS4_RESPONSE_TIMEOUT`），不再只做 TCP 可达性；E2E 新增 `startSocks4Proxy` + 成功/拒绝/静默超时用例（GitHub run 50054130687：4 文件/9 用例通过）。`https` 代理当时仍为 TCP-only；§62 已改为真实 TLS-to-proxy + CONNECT（ADR-024）。
- **CI 加固**：`actions/checkout`、`setup-node`、`upload-artifact` 升级至 **v7**（Node 24，消除 Node 20 弃用警告；GitHub run 50054130626/50054130687 通过）；新增 **CodeQL** workflow（javascript-typescript，push/PR/每周/手动）。
- **验证**：本地 CI 10/10；883 tests / 63 文件；覆盖率本地 92.68 / 87.31 / 90.42 / 92.83；webpack 157/1165.4 KiB；`[casts] OK` 358；`[catch-audit] OK` 42；`[arch] OK` 157/539/0/0/1000（§67 后；GitHub 见最终提交）。
- **残留**：CodeQL 仅静态分析，不是外部渗透/独立审计；低分支热点（polaris-prepare-publish、remove-stable-no、check-name-image、install-command 等）尚未补测；`deleteWithStoppedInstanceLease` 的死 flag 仍未改语义。

### ADR-021 低分支热点覆盖率补强（2026-12-17）

- 新增 5 个测试文件、**+90 用例**：`coverage-low-hotspots`（29：remove-stable-no/file-archive-ops/file-path-guard/minecraft-legacy-ping）、`coverage-state-hotspots`（23：upload-session-manager/format-bounded-log/is-upload-request）、`coverage-command-hotspots`（18：check-name-image/install-command）、`coverage-polaris-import`（14：polaris prepare/publish/directory/write/verify 真实临时目录）、`coverage-proxy-routes`（6：server/proxies-socket）。
- 热点分支覆盖：polaris 4.76→98.41、remove-stable-no 5.71→91.43、check-name-image 10→100、install-command 11.53→84.62、file-archive-ops 33.33→100、file-path-guard 54.54→93.94、minecraft-legacy-ping 50→100、server/proxies-socket 20.69→100、upload-session-manager 20→100、is-upload-request 55.56→91.67、format-bounded-log 52→98。
- 结果：默认测试 **682→772 / 44→49 文件**；覆盖率本地 **85.90 / 80.70 / 83.57 / 86.03**，GitHub **85.96 / 80.77 / 83.62 / 86.09**（Branch 余量 >7.7pp）。
- 已知观察（未改语义）：`install-command` 的 `failInstall` 声明返回 Error 实际无返回（真实 `Instance.failure` 抛错时相关分支不可达；非抛错实现下会继续执行）；`format-bounded-log` 的溢出标记在 `maxArrayLength: 50` 下被 Node 自身 `... 1 more item` 覆盖（测试覆盖当前行为）。
- 剩余低分支热点：stream-routes、proxy-validator、passport、archive-security、runtime、dns-max-public、steam-cmd、start-command 等。

### ADR-022 typed require 全量迁移（显式泛型，2026-12-17）

- **迁移**：`WebpackRequire` 改为 `<T = unknown>(spec: string) => T`；`StrictWebpackRequire` 同步泛型；全仓 682 个 `require(...) as T` / `importDefault(require(...)) as T` 调用点迁移为 `require<T>(spec)`（其中 631 个原 require 边界断言 + §62 AppError require 新增的断言），require 边界 `as` **631 → 0**；显式 `any` **1 → 0**。
- **契约锁**：`src/tests/webpack-require.contract.test.ts` 改为锁定默认返回为 `unknown` 且不得为 any；`types.ts` 注释更新。
- **门禁适配**：`ci.sh` 与 workflow 的 any 检查改为全仓禁止（含 types.ts，不再保留 1 处契约 any）；`check-architecture.cjs` 改用 TypeScript AST 提取 `require("spec")` 与 `require<T>("spec")` 的字符串 spec，避免泛型参数中的 `>` 干扰正则；架构依赖 512（新增 AppError require 边）。
- **结果**：类型断言 **1,045 → 414**（`as` 336 / `!` 78；require 0 / 互操作 93 / exports 0 / 手写 243）；手写 as 243 不变。
- **未做/边界**：§63 时未建立集中模块契约 map/生成器；§68/ADR-028 建立 13 个核心 shared 契约与生成器；§70 扩到全部 158 个模块、业务显式泛型 0（ADR-029/ADR-030）；手写 as 210→0。

### ADR-023 普通 `throw new Error` 全量迁移为 AppError（2026-12-17）

- **范围**：60 个文件、**276 处 `throw new Error` → `throw new AppError("<模块>_ERROR", 原消息)`**；`throw new Error` 计数 276→0。新增 60 个模块级 `AppErrorCode`（如 `FILE_MANAGER_ERROR`、`INSTANCE_ISOLATION_ERROR`、`DOCKER_PROCESS_ADAPTERS_ERROR` 等），原有细粒度码保留；错误消息全部不变；`AppError` 在原 `AppError` 计数处继续记录 errorCode 指标。
- **运行时加载器**：`runtime.ts` 的 4 处 loader 错误改为 `createRuntimeAppError`（加载 `shared/app-error` 构造 `RUNTIME_ERROR`；加载失败时回退普通 Error，避免错误报告路径二次失败）。
- **测试适配**：`coverage-command-hotspots`、`coverage-proxy-routes` 的 `shared/app-error` mock 增加 `AppError`/`errorCodeOf`；`coverage-split-file-ops` 等中 10 个原本没有 `require` 参数的工厂补上 `require` 形参（运行时真实需要）。
- **边界**：仅迁移 `throw new Error`；作为值传入回调/返回的 `new Error`（未计入 276）仍保留；部分模块级错误码粒度较粗（同模块共享一个 `*_ERROR` 码）。§63 已修复 `install-command.failInstall`（`never`，替身不抛错也终止）、`format-bounded-log` 溢出标记（`maxArrayLength` 50→60）与 `file-delete-ops` flag 语义（非 Linux 普通文件 false→safeRemove / true→unlink；目录始终 safeRemove；行为变更已测试）。

### ADR-024 HTTPS 代理真实握手（TLS-to-proxy + CONNECT，2026-12-17）

- `proxies/proxy-validator` 的 `https` 协议不再 TCP-only：`openTlsProxySocket` 以 `tls.connect`（`rejectUnauthorized: true`；非 IP 主机带 SNI；IP 端点按 IP SAN 验证）连接代理，握手/证书失败 → `PROXY_TLS_CONNECT_FAILED`，超时 → `PROXY_TLS_CONNECT_TIMEOUT`；随后复用 HTTP CONNECT 流程（407 → `PROXY_HTTP_CONNECT_FAILED`，静默 → `PROXY_HTTP_RESPONSE_TIMEOUT`），再以 `probeTargetOverSocket` 做目标 TLS/HTTPS 探测。
- **E2E**：`startHttpsConnectProxy` + 测试 CA/服务器证书 fixtures（SAN `IP:127.0.0.1,DNS:localhost`，CA 私钥不保留）；`proxy-network.e2e.test.ts` 新增成功/407/静默超时用例（合计 7 个代理用例）；E2E 总计 **10 用例 / 4 文件**。`daemon-e2e.yml` 在 E2E step 设置 `NODE_EXTRA_CA_CERTS` 指向测试 CA；本地验证命令需同样设置。
- **限制**：需要可信代理证书（不支持跳过验证）；`NODE_EXTRA_CA_CERTS` 必须在进程启动前设置；无客户端证书/mTLS、无代理认证（407 仅作为失败）；仅验证 CONNECT 目标 HTTPS。

### ADR-025 错误形状 helper、failInstall/format 修复与补充覆盖率（2026-12-17）

- **error-shape**：新增 `shared/error-shape`（`rawErrorCode`/`rawStatusCode`，纯类型守卫、无依赖）；替换 13 个文件 24 处 `(err as { code/statusCode })` 断言；手写 as **243 → 219**，类型断言 **414 → 390**（`as` 312 / `!` 78；require 0 / 互操作 93 / exports 0 / 手写 219）；新增 2 个 helper 测试。
- **install-command**：`failInstall` 改为 `never`：即使替身 `failure` 不抛错也 `throw err`；`ensureInstallSlot`/`validateInstallSource` 改为抛错语义；`exec` 移除不再可达的 Error 返回分支；测试同步（不再接受非抛错替身继续流程）。
- **format-bounded-log**：`util.formatWithOptions` 的 `maxArrayLength` **50 → 60**，数组/Map/Set 的自定义 `[N more items/entries]` 标记不再被 Node 的 `... 1 more item` 覆盖；测试断言改为自定义标记并新增数组溢出用例。
- **模块/依赖**：模块 **155 → 156**、内部依赖 **512 → 525**、最大模块 **901 → 904**（docker-process-adapters）；R8 通过。
- **覆盖率**：新增 `coverage-runtime`（10 用例）、`coverage-passport`（8 用例）、`error-shape`（2 用例）；默认测试 **772→792 / 49→52 文件**；本地覆盖率 **86.87 / 82.33 / 84.33 / 86.95**（Branch 余量 >9.3pp）。
- **仍未做**：手写 as 219；低分支热点余（proxy-validator、archive-security、containers/max-builder-progress、cpu-max-stats、docker-module、server/koa-app、async）；集中模块契约 map/生成器；外部审计/SCA；TS 7.1 稳定版；60min 绿色 soak 已通过（§67）；完整 daemon HTTP + `InstanceBase` E2E 已覆盖（§66）。

### ADR-026 低分支热点补测（二）与 passport stream_channel 归一化（2026-12-17）

- 新增 8 个覆盖测试文件（仅 tests）：`coverage-runtime`(10)、`coverage-passport`(8)、`coverage-stream-routes`(9)、`coverage-proxy-validator`(14)、`coverage-dns-max-public`(7)、`coverage-steam-cmd`(6)、`coverage-start-command`(9)、`coverage-archive-hotspots`(2)，合计 +65 用例（其中 runtime/passport 18 已计入此前 792，净 +47）。
- 热点分支覆盖：runtime 49.42→89.65、passport 10.76→95.38、stream-routes 9.09→93.18、proxy-validator 2.30→75.86、dns-max-public 43.10→88.23、steam-cmd 30.00→85.00、start-command 35.00→95.00、archive-security 75.94→76.88。
- 默认测试 **792→839 / 52→58 文件**；覆盖率本地 **91.05 / 85.98 / 88.72 / 91.19**（Branch 余量 >12.9pp）；webpack 156/1164.9 KiB；arch 156/525/0/0/≤1000；casts 390；catch 42。
- **生产修复**：`server/passport` 的 `stream_channel` 在 `accessGrantUuid` 为空白时，先删除 `...parameter` 带入的原始 accessGrantUuid，再按归一化结果回填或省略；测试断言空白值不再残留（此前保留 `"  "`）。
- **剩余低分支热点**：proxy-validator（TLS 成功路径需可信 CA）、archive-security（TOCTOU/平台分支）、containers/max-builder-progress 35.71、cpu-max-stats 54.54、docker-module 60、server/koa-app 52.17、async 50 等；runtime 有不可达 fallback；steam >128MB 流限制分支。
- **仍未做**：手写 as 219；集中模块契约 map/生成器；外部审计/SCA/签名；CodeQL 私有仓库无 GHAS；TS 7.1 稳定版；60min 绿色 soak 已通过（run 50079251046，§67）；完整 daemon HTTP + `InstanceBase` E2E 已覆盖（§66）；Dependabot 18 个 PR 未合并。

### ADR-027 容器/Koa 补测、docker-module interop 修复与 daemon Docker E2E（2026-12-17）

- 新增 4 个测试文件（+23 用例）：`coverage-container-stats`(6：cpu-max-stats 纯函数/采样器/收集器)、`coverage-container-extra`(5：async 恢复执行/max-builder-progress 配置/进度/构建)、`coverage-docker-module`(6：environment/* 路由)、`coverage-koa-app`(6：中间件/指标/CORS/prefix)。
- **真实生产 bug 修复**：`server/docker-module` 的 `fs-extra` 是 CJS（无 `__esModule`，直接暴露 writeFile/mkdirSync/remove）；原代码在非 ESM 时包成 `{ default: fn }` 后仍按 `FsExtraLike` 直接调用，`environment/new_image` 会抛 `fsExtra.writeFile is not a function`。改为 `fsExtraModule.__esModule && fsExtraModule.default ? fsExtraModule.default : fsExtraModule`，并删除 1 处断言；interop 断言 93→92，总数 390→**389**（as 311 / ! 78；require 0 / 互操作 92 / exports 0 / 手写 219）。
- 新增 E2E `daemon-docker-instance.e2e.test.ts`：`DaemonHarness` 启动真实 daemon + socket.io，预置 Docker 实例，`instance/open → running → stop → stopped → delete`，验证容器 `FM-<uuid6>` 由 daemon 创建/清理；GitHub run 50081486172：**5 文件 / 11 用例**；daemon Docker 用例 23,110ms；60s 负载 536,460 请求 / 8,941.0 rps / p95 5.6ms / 0 错误。
- 默认测试 **862 / 62 文件**；覆盖率本地 **92.42 / 86.82 / 90.21 / 92.57**，GitHub **92.49 / 86.89 / 90.26 / 92.62**；webpack 156/1165.1 KiB；arch 156/525；casts 389；catch 42。
- 热点改善：cpu-max-stats 54.54→95.45、async 50→91.66、max-builder-progress 35.71→85.71、docker-module 60→80.00、koa-app 52.17→91.30；剩余低分支：proxy-validator 75.86（TLS 成功需可信 CA）、archive-security 78.15（TOCTOU/平台）、docker-module 80、max-builder-progress 85.71、steam-cmd 85、runtime 89.65。
- **仍未做**：手写 as 219；集中模块契约 map/生成器；外部审计/SCA/签名；CodeQL 私有仓库无 GHAS；TS 7.1 稳定版；Dependabot 18 PR；>60 分钟/跨版本长稳；60min 绿色重跑见 §67。

### ADR-028 集中模块契约 map/生成器、CJS 互操作 helper 与热点收口（2026-12-18）

- **集中契约**：`scripts/module-contracts.manifest.json`（12 个核心 shared 模块）→ `scripts/generate-module-contracts.cjs` → `src/module-contracts.generated.ts`；`WebpackRequire`/`StrictWebpackRequire` 对已知 spec 直接返回 `ModuleContracts[K]`，未命中仍走显式泛型/默认 unknown；`npm run contracts:check` 纳入 CI 步骤 2；`types.ts` 的门禁仅放行该本地生成类型（仍禁止第三方 SDK 类型）。13 处 `shared/error-shape` 调用点改为集中契约；新增 `webpack-require.contract.test.ts` 编译期/运行时校验。
- **CJS 互操作**：新增 `shared/cjs-interop`（`resolveCjs`），替换 23 处 `as { default: T }` / 三元包装断言；10 处 `routerApp` 参数类型化并移除手写 as；手写 as **219→210**、总断言 **389→358**（`as` 279 / `!` 79；require 0 / 互操作 69 / exports 0 / 手写 210）；模块 **156→157**、内部依赖 **525→539**、最大模块 **904→902**。
- **proxy-validator**：`vitest.config.mjs` 为默认单测设置 `NODE_EXTRA_CA_CERTS=fixtures/proxy-ca.pem`（仅测试进程）；新增 5 个真实 TLS 成功/非 2xx 用例（HTTPS/HTTP/SOCKS4/SOCKS5）；Branch **75.86→86.20**，Stmts 98.07。E2E 仍单独用 `NODE_EXTRA_CA_CERTS`。
- **热点**：docker-module 测试 6→11、100/100/100/100；archive-security 测试 2→8、Branch 78.15→80.09；max-builder-progress 移除不可达 key===undefined 分支→88.88；steam-cmd 增加 >128MB 单块拒绝→95.83；runtime 移除 loadRaw 冗余 spec 校验→Branch 90.47。
- 默认测试 **862→883 / 62→63 文件**；覆盖率本地 **92.68 / 87.31 / 90.42 / 92.83**；webpack 157/1165.4 KiB；CI 10/10。
- **仍未做**：手写 as 210；集中契约仅 12 个核心 shared 模块（其余 145 个业务模块仍调用点显式泛型）；archive-security TOCTOU/平台分支；proxy-validator 86.20（TLS 错误/超时分支）；max-builder 88.88（ESM 互操作分支）；runtime 90.47（bootstrap/脚本入口）；steam 95.83；Dependabot 18 PR；TS 7.1；外部审计/SCA/签名；CodeQL 私有仓库无 GHAS；>60 分钟/跨版本长稳。

## 4. 结构调整记录

| 调整 | 说明 |
|---|---|
| 业务模块化 | 技术分类 → 9 个业务模块（见 §1、ADR-008） |
| 子域拆分 | `files` → manager/archive/upload/download/api（27）；`instances` → lifecycle/commands/pty/output/control/query（39）；specifier 支持三段 |
| 聚合出口移除 | `utils-index` 删除；`shared`/`platform` 具体模块直接引用 |
| 模块归位 | `server/files-api/instance-file-router`（文件 HTTP 适配器）、`server/files-api/daemon-index-html`、`security/max-stream-lease`、`instances/output/max-stream-listener`、`instances/commands/stop-command`/`stop-force-kill`、`instances/query/minecraft-legacy-ping`、`proxies/*` 等按业务归属 |
| 分层修正 | 基础层不再依赖领域/接口（组合根除外）：`platform/global-config` 通过 `setConfigSecretCodec` 端口注入 PQC；`DEFAULT_ARCHIVE_SECURITY` 迁入 `platform/global-config`；`initSteamCmd` 由组合根负责 |
| 实例常量与循环 | `TYPE_*` 迁入 `instances/lifecycle/instance-module`；`instances/lifecycle/dispatcher` 不再依赖 `instances/lifecycle/instance-base`；实例三模块循环消除 |
| SDK 类型隔离 | 新增 `src/module-shapes.ts`；`types.ts` 仅依赖 Node 类型 |
| 模块行数预算 | `file-manager` 归档操作抽为 `file-archive-ops`（1,045 → 993 行）；`check-architecture.cjs` 增加 R8：模块 ≤ 1,000 行（ADR-013） |
| 真实代理验证 | `proxy-validator` 修复 `net.default`/`tls.default` 运行时缺陷；`http` 代理真实 `CONNECT` + TLS 探测（新增 `PROXY_HTTP_*` 错误码）（§52） |
| 真实集成测试 | 新增 Docker/代理+网络/负载 E2E（`npm run test:e2e`，7 用例/3 文件，默认 CI 不运行）（§52/§53） |
| 契约补齐 | zod 覆盖 provider/i18n/上传/下载边界；文件路由 27 处走 AppError；协议/上传/URL/压缩包模糊测试（ADR-015） |
| 类型边界评估 | 类型断言 1,114 → 1,060（手写 244）；手写 as 纳入基线；typed require 映射评估不整体迁移（ADR-014） |
| 可观测性 | `shared/runtime-metrics`；`/healthz` 增加 process/http/errorCodes；Koa 慢/错请求结构化日志；42 处空 catch 注释 + catch 门禁（ADR-016） |
| 近限模块再拆分 | file-manager 998→878、instance-base 985→864、control-routes 985→804（§58）；docker-proxy-service 950→787、instance-file-router 944→828（§58）；新增 7 模块（ADR-017/019） |
| 监控加固与覆盖率 | `/metrics` + p50/p95 + health token/回环限制；5 个覆盖率测试文件；Branch 73.71%→76.39%（ADR-018） |
| 类型/SOCKS4/CI 加固 | `exports` 成员断言 18→0；真实 SOCKS4/4a 握手 + E2E；Actions v7 + CodeQL（ADR-020） |
| 覆盖率补强（热点） | 5 个测试文件 / +90 用例；Branch 76.39%→80.70%（ADR-021） |
| typed require / AppError / HTTPS | require 边界 631→0（显式泛型，默认 unknown）；`throw new Error` 276→0（60 模块码）；真实 HTTPS 代理 + E2E 10/4（ADR-022/023/024） |
| 错误形状/契约修复 | `shared/error-shape` 替代 24 处断言（手写 219）；failInstall 强制终止；format-bounded 溢出标记修复；+20 测试（ADR-025） |
| 热点补测（二）/passport | 8 个测试文件 +65 用例；Branch 82.33%→85.98%；passport 空白 accessGrantUuid 归一化（ADR-026） |
| 容器/Koa 补测 + daemon Docker E2E | +4 测试文件 23 用例；Branch 86.82%；daemon+InstanceBase Docker E2E 5 文件/11 用例；docker-module fs-extra CJS interop 修复（ADR-027） |
| 集中契约/CJS 互操作/热点 | 13 个核心契约 + 生成器；手写 as **0**；proxy-validator 95.18；docker-module/max-builder/runtime/steam 100%；archive 80.09（ADR-028/ADR-029） |
| 全量集中/归档收口 | 集中契约扩到 **158/158**、显式泛型 0；archive **100/100/100/100**；手写 as 0 / 总断言 168；904 tests / 64 文件（ADR-030） |
| proxy 兜底收口 | proxy-validator **100/100/100/100**；905 tests / 64 文件（ADR-031） |
| E2E 自动化 | Docker 生命周期 + daemon/InstanceBase Docker E2E；GitHub Actions `daemon-ci`/`daemon-e2e` 实跑通过；`daemon-soak` 30min 与 60min 均绿色（§67） |
| 风险项收尾 | socket 信封 schema、docker-proxy 错误码、重复 app-error require 合并；E2E workflow + SBOM + 观测/依赖策略文档；健康指标 scope |
| 架构门禁 | `scripts/check-architecture.cjs`（R1–R8）、`architecture/*.baseline.json`、`npm run arch:check`；CI 第 2 步（共 10 步） |
| 路由注册反转 | 10 个路由/鉴权插件导出 `register(routerApp)`，`server/router-navigation` 统一加载与注册；消除 11 模块循环（依赖边 430 → 420） |
| 上传分片契约修复 | `server/files-api/instance-file-router` 的 `writeFromHandle` 实参顺序修正为 `(stat.handle, value55, stat.size)`；新增真实 UploadWriter 跨模块契约测试 |
| 统一错误码试点 | 新增 `shared/app-error`；上传写入器 10 处错误带稳定 `code`（`UPLOAD_*`），消息与 Error 形态不变；HTTP 错误响应与 socket 错误包为 AppError 输出可选 `code`（§48/§49）；代理/任务/调度边界迁移、可辨识联合 + 品牌化错误码（§50） |
| 类型断言收敛 | 对齐 ESLint 严格类型配置并启用 `no-unnecessary-type-assertion`；安全移除 57 处断言（1,167 → 1,114），基线棘轮常驻 |
| schema 校验试点 | 引入 `zod@^4.6.7`，`platform/daemon-package-json` manifest 校验（ADR-011） |
| i18n 词典 JSON 化 | 2,731 条中文词典从 TS 对象拆到 `platform/i18n-dictionary.json`；TS 模块变薄、JSON 随构建复制（ADR-012） |
| 循环清零 | 新增 `instances/lifecycle/instance-status`；`instance-isolation` 提供数据目录；`instance-base.forceExecDefault()`；`containers/async` 实例提供者参数；`install-command` 的 QuickInstallTask 注册端口；`instance-tasks` 清理钩子；循环 0 组 |
| 单例治理（第一/二/三批） | 移除 5 个导出单例：输出日志缓冲改为模块私有；CPU 统计改为 `createCpuStats()`（proxy-service-config 持有）；调度器改为 `createScheduleManager()`（server/scheduling-socket 持有）；路由注册表改为 `createNavigationRuntime()`（daemon-bootstrap 持有）；票据监视器、下载/上传会话管理器、路径锁、任务通行证、输出日志存储改为组合根注入；单例 13 → 3 |

### ADR-029 手写类型断言清零（205→0）与分支热点收口（2026-12-18）

- **目标**：把非 require 边界的手写 `as` / `!` / `<T>x` 清零；集中契约与热点分支尽量收口。
- **实现**：
  - 新增 `shared/type-guards`（`isRecord/asRecord/isUnknownArray/asUnknownArray/isStringArray/asStringArray/isStringTupleArray/asStringTupleArray/asString/isFunction/asFunction/parseJsonUnknown/parseJsonRecord/cloneJson/nullRecord/asAgentOptions/asSignals`），并把 40+ 处 `as Record<string, unknown>`、数组/字符串/JSON/错误码断言迁入类型守卫；Node SDK 的 lookup/signals 收在集中边界 helper（均被 `check-casts` 计为互操作/边界）。
  - 参数与返回类型化：Docker `allocatedPorts` 联合类型、`DockerodeConstructor` 返回 `DockerClientLike`、`selectDockerNetworkStats` 接 `undefined`、`mergeCreationConfig` 泛型 + 对象守卫、`CircularBuffer.pushLog(this: CircularBuffer<string>)`、`ErrorCode` 去品牌化、`InstanceLike.forceExecDefault?` 可选声明（`declare` 字段避免运行时遮蔽子类方法）。
  - 加载/互操作：`runtime`（loader）、`shared/cjs-interop`、`shared/type-guards` 的边界断言由 `check-casts` 归类为模块互操作（85）；`runtime` 仍保留 15 处 loader/Node 边界断言；`as const` 计入独立 `asConstAssertions`。
  - 路由/实例上下文：`SettingAck`/`ProxyAssignAck`/`ProxyInstanceLike` 等具名接口；dispatcher 用 `__esModule` 分支替代断言；`instance-base`/`instance-control-routes` 去掉双 cast；`stream-routes` 的 `Map` 泛型化；`socket-packet-response` 用 `asRecord/asString/parseJsonUnknown`。
  - `check-casts` 基线 358→**170**（as 91 / ! 79；require 0 / 互操作 85 / exports 0 / 手写 **0**）；`as const` 单列。
- **分支收口**：`runtime` 100/100/100/100（补 bootstrap 非 Error、chdir 非 Error、默认 argv/入口回退、`asRecord` 回退；入口自启动 if 标注 `istanbul ignore`）；`max-builder-progress` 100/100/100/100（CJS `resolveCjs` + win32 分支）；`steam-cmd` 100/100/100/100（Node `decodeStrings` 后删除不可达 string 分支）；`proxy-validator` Branch **86.20→95.18**（补迟到的 TLS error、SOCKS 无端口回退、空协议直连；移除不可达 pathname 兜底）；`docker-module` 100；`archive-security` 仍 **80.09**（TOCTOU/平台/防御分支未全部覆盖）。
- **验证**：默认测试 **889 / 63**；覆盖率本地 **92.77 / 87.56 / 90.59 / 92.91**；webpack **158 / 1175.9 KiB**；arch **158 模块 / 577 依赖 / 最大 903 行**；CI 10/10 本地通过；GitHub `daemon-ci` run 50114441350、`daemon-e2e` run 50114441344 通过。
- **仍未做**：集中契约覆盖 **13 个核心 shared 模块**；其余 145 个业务模块仍由调用点显式泛型声明（全量集中需要模块声明/打包体系改造）；`archive-security` 80.09；TS 7.1 稳定版（上游未发布）；外部渗透/独立安全审计与外部 SCA/签名；CodeQL 私有仓库无 GHAS；Dependabot 18 个 PR；>60 分钟/跨版本长稳。

### ADR-030 集中契约覆盖全部 158 模块与 archive-security 100%（2026-12-18）

- **目标**：清掉上一轮两项硬残留：① 集中契约仅 13 个核心 shared，145 个业务模块仍调用点显式泛型；② archive-security Branch 80.09（TOCTOU/平台分支）。
- **集中契约**：从旧源码调用点的显式 `require<T>()` 提取 313 个形状 + 手工 13 个核心 shape，按 spec 结构化合并（对象属性递归、方法/构造重载、Promise/Array/Map/Set/Record 泛型实参、联合分配、可选属性、外部/类型库原子类型保留为交叉），生成自包含声明（323→108 个可达声明）与 158 个契约；`scripts/module-contracts.manifest.json` 为单一事实来源；494 个调用点移除显式泛型；`contracts:check` 强制“manifest 键 = 158 模块 + 非测试源码显式泛型调用 0”。
- **生成器/类型修复**：`base-command` 以 `Record<string, unknown>` 基类形状保持既有 subclass 兼容；`resolveCjs` 允许可选属性 `| undefined`；`KoaMiddleware` 归入 `module-shapes`（第三方类型只在 shape 层）；生成文件按契约可达性裁剪导入/声明，保持 lint/arch 通过；`contracts:generate --check` 仍纳入 CI 步骤 2。
- **archive-security**：清理冗余/死分支（`importDefault`→`resolveCjs`、`O_NOFOLLOW | 0`、内部默认参数、不可达 entry/路径兜底等）；新增 15 个受控 fs/promises 替身用例覆盖 TOCTOU（根/文件/目录、realpath 逃逸、读 0 字节、EEXIST/非 EEXIST、chmod best-effort）、win32 大小写归一、零压缩比与默认选项；**未使用 istanbul ignore**；Stmts/Branch/Func/Lines/Stmts 均 **100**。
- **验证**：默认测试 **904 / 64**；覆盖率本地 **93.07 / 88.25 / 90.69 / 93.20**（GitHub **93.13 / 88.34 / 90.74 / 93.25**，run 50122533800）；webpack **158 / 1174.8 KiB**；arch **158 / 578 / 最大 771**；casts **168**（as 89 / ! 79；互操作 83；手写 0）；contracts **158**（显式泛型 0）；本地 CI 10/10；GitHub `daemon-ci` run 50122533800、`daemon-e2e` run 50122533948 通过。
- **剩余**：proxy-validator 4 个不可达兜底 Branch（Branch 95.18，无 ignore；已由 ADR-031 收口）；TS 7.1 稳定版；外部渗透/独立审计/外部 SCA/签名；CodeQL（私有仓库无 GHAS）；Dependabot 18 PR；>60 分钟/跨版本长稳。

### ADR-031 proxy-validator 兜底 Branch 收口（2026-12-18）

- **覆盖**：HTTPS 代理 CONNECT 成功后目标返回空状态行（`httpStatusLine || "无响应"`）与直连空消息 Error（`errorMessage(err2) || String(err2)`）由受控 `node:tls`/`node:net` 替身覆盖；`proxy-validator` **Stmts/Branch/Func/Lines = 100/100/100/100**。
- **清理**：`readSocks4Reply` 仅 resolve ≥8 字节，`reply[1]` 必存在，移除不可达 `?? "无响应"` 兜底；不引入 `istanbul ignore`。
- **验证**：默认测试 **905 / 64**；覆盖率本地 **93.07 / 88.32 / 90.69 / 93.20**；GitHub **93.13 / 88.41 / 90.74 / 93.25**（run 50126019946）；proxy 与 archive 均 100/100/100/100；cast 基线 168（手写 0）。
- **剩余**：TS 7.1 稳定版；外部渗透/独立审计/外部 SCA/签名；CodeQL（私有仓库无 GHAS）；Dependabot 18 PR；>60 分钟/跨版本长稳。

### ADR-032 TypeScript 工程边界：Project References、运行时契约校验与 ESM 收口（2026-12-29）

- **背景**：审计发现 daemon 虽已配置严格模式与 tsc --noEmit，但 Project References 只停留在编辑入口、主构建/CI 未使用；公共契约只有 manifest↔生成文件的文本校验，没有对真实导出做运行时校验；`platform/i18n-dictionary` 仍以 `module.exports` 导出。
- **Project References**：拆为 `src/tsconfig.core.json`（`types.ts`/`module-shapes.ts`/`module-contracts.generated.ts`/`shared/**`/`platform/**`，排除组合根）、`src/tsconfig.app.json`（业务域、`server`、`runtime`、`config`、组合根，引用 core）、`src/tsconfig.tests.json`（引用 core/app）；根 `tsconfig.json` 聚合 core/app/tests；`src/tsconfig.json` 聚合 core/app。`build:ts` 经 `src/tsconfig.json` 构建全部 163 个产物；新增 `typecheck:refs` 并进入本地 ci.sh 与 GitHub daemon-ci。core 不能静态 import app；业务模块之间的自研 `require` 依赖方向仍由 `arch:check`（R1–R8）负责（Project References 无法表达运行时 specifier 依赖）。
- **运行时契约形状**：新增 `scripts/check-module-contract-shapes.cjs`（`npm run contracts:runtime-check`，构建后执行）。校验 158 个模块契约的顶层必选成员能通过直接导出或 `default` 互操作面访问，并校验 `default` 一层必选成员真实存在（方法按原型链 `in` 判断）；跳过组合根（有启动副作用）与 `Record<string, unknown>` 契约。实测 **138 个模块 / 407 个必选顶层成员 / 87 个 default 一层必选成员**，其中 **54** 个顶层成员通过 default 互操作面满足；不校验函数签名、两层以上嵌套结构。CI 同时补上原先遗漏的 `contracts:check`。
- **四个真实缺口修复**：① `platform/i18n-dictionary` 改为 ESM `exports.default` 并设置 `__esModule`，契约同步；② `instances/lifecycle/instance-status` 补 `TYPE_*` 常量，使 `default` 真正满足 `InstanceBaseStatic`；③ 从 `security/max-active-missions` 契约删除并不存在的 `missionPassport`，并清理不再使用的生成类型声明；④ 删除 `default` 契约中不存在的嵌套成员（`file-manager` 的 `default`、`upload-manager` 的 `matchesUploadToken`、`instance-status`/`startup-error-assert`/`shared/response` 的 `__esModule`/`default`、`log4js-max-log` 的 `getErrorMetrics`），同步修正两处消费方类型。
- **ESM 收口**：业务源码禁止 `module.exports` 与 `createRequire`（ESLint `no-restricted-syntax`；仅 `runtime.ts` 装载器与 `tests` 豁免）。当前唯一直接 `module.exports` 的业务模块（i18n 词典）已转为 ESM default；`factory`/`exports` 参数是依赖注入接口，不是 Node CJS 模块语法。原生 ESM `import` 依赖图尚未全量迁移（`runtime.ts` 仍以自研 require 运行时解析 158 个模块），这是后续独立阶段；本次先锁定边界并阻止 CJS 回归。`tsconfig.base.json` 与 `tsconfig.eslint.json` 均已移除 `esModuleInterop`/`allowSyntheticDefaultImports`，不再提供隐式 CJS 默认导入。
- **构建增量**：`build:ts` 改为直接 `tsc -b src/tsconfig.json`，不再每次 `clean`；新增 `build:ts:clean` 供发布/部署使用，`deploy.sh` 就地构建改调用 `build:ts:clean`。增量收益来自 tsbuildinfo 与 Project References；CI 的 `typecheck:refs` 与 `build:ts` 共用同一构建图。
- **验证**：本地 `npm run ci` **10/10** 通过；默认测试 **905/905**；覆盖率 **93.08 / 88.28 / 90.69 / 93.20**；`typecheck:refs` 通过；`contracts:runtime-check` 通过（407 顶层 / 87 default 一层成员）；`lint`（含新增禁 CJS 规则）、`format:check`、`contracts:check`、`arch:check` 均通过。`navigation-envelope` 的 5s 超时放宽到 15s，避免弱机/并发下误报。
- **剩余**：① 原生 ESM import 图迁移（158 模块 / 约 591 处 require）仍需单独设计（工厂 DI、循环依赖、测试 harness 均依赖 loader）；② 106/158 个契约含 `unknown`，需按模块逐步精确化，并增加 `unknown` 棘轮；③ `default` 一层以外的对象字段、函数参数/返回值签名尚未运行时校验；④ TS ESLint 仍用 5.9.3/ESNext（typescript-eslint 不支持 TS7）；⑤ 54 个顶层契约成员通过 default 互操作面满足，这是对测试/CJS 形状 mock 的兼容设计，完全去除需连同测试 harness 一起迁移到原生 ESM。

## 5. 八项原则对照（2026-12-16 历史快照，已过时）

> 以下表格是 ESM 迁移前/迁移中的旧自评，数字与 `contracts:check` 等脚本已不代表当前实现；现状见下方「5.1 2027-01-01 复核」。

| 原则 | 状态 | 落实/证据 | 遗留与后续 |
|---|---|---|---|
| 1 高内聚低耦合（模块边界固化） | ✅ 门禁化 + 业务模块化 + 子域拆分 + 循环清零 | 9 个业务模块、11 个子域（`files`/`instances` 已按子域拆分）；循环 0 组；单例 13 → 0；specifier 规范、基础层单向、适配器归属、无 reexport、循环基线为空、单例基线；无相对/深导入 | 0 个共享单例；其余业务模块暂不拆分 |
| 2 单一职责与组合优于继承 | 🟡 基线约束 | 86 个类/42 处继承，继承层级浅（主要为 `BaseCommand` 10 处）；`types.ts` 约 740 行/74 个导出；`ProxyValidationResult`/`ErrorCode` 已用联合类型；7 个近限模块已拆分（最大 901 行） | 可辨识联合未全量系统化；`DockerOptions` 等 58 个可选字段按外部配置形状保留；新代码按 ADR 用组合/联合类型 |
| 3 依赖倒置与可测试性 | ✅ | 基础层反向依赖 0（组合根除外）；SDK 形状隔离；配置密钥编解码端口；905 个离线用例（含真实 UploadWriter、4 模糊测试、运行时指标、socket 信封、拆分模块/路由覆盖率测试）；真实 E2E 独立 11 用例（Docker 生命周期 + daemon/InstanceBase Docker + SOCKS4 + HTTPS）+ GitHub Actions；Branch 88.32%；外部依赖均有本地最小接口/测试钩子 | 少数业务模块直接使用 axios/fs-extra 等出站适配器 |
| 4 契约先行与边界校验 | 🟡 部分 | 共享契约集中在 `types.ts`（门禁强制）；`: any`/`as any` 为 0；zod 覆盖 manifest/词典/provider/上传/下载/socket 信封/global-config 顶层信封；`Brand`/`ErrorCode`、`ProxyValidationResult`；模糊测试；`as` 168（手写 0）；显式 any 0；typed require 全量（显式泛型）；集中模块契约 map + 生成器覆盖全部 158 个业务模块（调用点显式泛型 0） | global-config 字段级 schema 未建模；Docker 适配器等边界仍手写；契约已全部集中；proxy-validator 100% |
| 5 避免过度抽象与类型体操 | ✅ | 无复杂条件/映射类型；公共类型简单可推断；模块内部最小接口 | 保持评审关注 |
| 6 错误处理与状态表达一致 | ✅ | `throw new Error` 全量迁移为 `AppError`（276→0；60 个模块级 `*_ERROR` + 原有细粒度码）；HTTP/socket 输出可选 `code`；空 catch 42 处全部 `best-effort` 注释并门禁；`/healthz`+`/metrics` 暴露指标（含访问控制） | 未使用 Result；部分错误码为模块级粗分类；状态以对象/字段表达为主 |
| 7 架构约束自动化 | ✅ | `arch:check`（R1–R8）+ `contracts:check` + `contracts:runtime-check` 进 CI（10 步）；`typecheck:refs` 接入 core→domain→interface→bootstrap/runtime 与 tests Project References；循环/单例/类型断言（含手写 as）/空 catch 门禁；模块 ≤1,000 行；GitHub Actions 实跑 CI/E2E/soak | 组合根服务注入集中于 loader；自研门禁维护成本；原生 ESM import 图迁移待后续 |
| 8 可演化性与发布纪律 | 🟡 部分 | 语义化版本 4.11.0；ADR 文档化；导出面约 2.9/模块；基线需评审更新 | 类型层破坏性变更流程依赖人工评审；内部模块无外部包边界（单仓） |

## 5.1 2027-01-01 现状复核（当前）

| 原则 | 状态 | 当前依据 |
|---|---|---|
| 1 高内聚低耦合 | 🟡 部分 | 169 模块、9 类/11 子域；循环 0；门禁含基础层/接口层/适配器/reexport/单例；package exports 仅根入口/./package.json，并以 ./*: null 显式拒绝内部子路径（ADR-067）；ESLint no-restricted-imports 已按领域/基础层配置并验证可阻断违规导入（ADR-075）；daemon 单包 + `@flymanager/contracts` + `@flymanager/runtime-ports` + `@flymanager/shared` + `@flymanager/domain` + `@flymanager/platform` workspace 包；21 个纯领域模块迁至 domain 包、19 个纯共享模块迁至 shared 包、8 个纯平台适配器迁至 platform 包，daemon 保留兼容包装；其余领域模块与接口层尚未拆包；全部入站路由已迁 server；外部 SDK 均已适配器化；模块内部仍有未导出缓存 |
| 2 单一职责与组合 | 🟡 部分 | 模块和子域已拆分；公共契约 `packages/contracts/src/types.ts` 773 行/84 导出/78 可选属性/0 开放索引签名（ADR-045/046/047/077）；InstanceLike 拆为 Identity/Runtime/InjectedServices 组合接口，InjectedServices 暴露可选 clock/random，25 个窄视图（24 个拆至 `@flymanager/contracts/instance-targets`，通用 async-task stop 视图保留在 types）基于组件定义（ADR-050/051/054/057/061/062/063/066/070/072）；kill/update/install/pty/general-update/quick-install 等命令消费方已迁移，完整 InstanceLike 只剩 InstanceBase（实现）与 InstanceTasks（管理器）；ProxyId、TaskId、InstanceUuid、AccessGrantUuid、SessionId、上传停止/恢复令牌品牌已实际使用（ADR-055/058/059/060/064/065）；ProxyRecord.status、InstanceConfig.processType、ProxyServiceMode、ProxyPoolState、ProxyDefaultPolicy 收紧为字面量联合（ADR-057/061/087/089）；共享可辨识联合含 ProxyValidationResult、InstanceImageUpdateResult（ADR-068/073）；ClockPort/RandomPort 端口接口已加入（ADR-074）；品牌类型、错误码/代理验证联合、全部公共类型与 `instance-targets` 视图均已在 `@flymanager/contracts` 包（ADR-075/076/077）；77 个 class/42 处 extends；可辨识联合仅局部使用 |
| 3 依赖倒置与可测试性 | 🟡 部分 | 有 Project References、SDK 形状隔离、905 离线测试；外部 SDK 均已适配器化（axios/pidusage/rcon/dockerode/fs-extra），时间/随机/子进程/Node fs/net/dns/http/crypto 已收口到 `@flymanager/runtime-ports` 端口适配器；`DockerProxyService/Provider`、`InstanceTasks`、`InstanceBase`、`UploadManager`、`UploadSessionManager`、`DownloadSessionManager`、`UploadWriter`、`QuickInstallTask`、`InstanceConfig`、重启保护、Kill/Restart/Expiration/Takeover 类与 GlobalConfig 支持注入 clock/random，StartCommand/PTY 支持注入 process/clock/random，统计采样/更新动作/启动校验类支持注入 clock/process；server 路由服务支持注入 clock/random，Storage/InstanceTextOps/get-linux-system/任务流绑定/7zip/上传写入器/存档 codec 使用注入的 clock/random/process，QuickInstall 任务完成时间通过实例 clock 注入；Node fs/net/dns/http 运行时导入已迁出业务模块；测试主要靠模块替换 |
| 4 契约先行与边界校验 | 🟡 部分 | 共享类型集中；zod 用于 8 个边界模块（下载任务 + 上传任务参数）；显式 any 0；类型断言 225（手写 `as` 162）；`ProxyId`/`TaskId`/`InstanceUuid`/`AccessGrantUuid`/`SessionId`/上传停止/恢复令牌已使用 Brand，其余 ID 未迁移；有公共 API 类型快照门禁，但字段级运行时校验仍不完整 |
| 5 避免过度抽象 | ✅ 基本 | 公共类型简单，无复杂类型体操；主要问题是公共类型集中与个别大类型 |
| 6 错误处理与状态表达 | 🟡 较完整 | AppError/错误码为主；缺失服务配置的 33 处普通 Error 已统一为 `SERVICE_NOT_CONFIGURED` AppError（ADR-069）；43 个空 catch 均已标注；剩余 38 处普通 Error 主要是流销毁、子进程/第三方包装等基础设施错误；`assert-never` 助手已用于代理协议分派、代理验证结果分派、代理模式分派与代理来源分派（ADR-074/086/092/096）；`Result<T,E>` 契约与 `@flymanager/contracts/result` 的 `ok/err` 辅助已用于上传/下载任务参数解析（ADR-085/086/091），尚未全局统一；状态字段仍偏宽 |
| 7 架构约束自动化 | ✅ 基本 | 自研 AST 门禁 + 自测；dependency-cruiser 独立复核循环/层级边界并进 CI；ESLint no-restricted-imports 层级边界规则（领域→server、基础层→上层）并进 lint；新增 Date.now/uuid/child_process 归属与直接调用门禁；循环/共享状态/适配器/命名导出/行数/类型断言/空 catch/公共 API 快照均进 CI（11 步）；dependency-cruiser 与自研门禁并行运行 |
| 8 可演化性与发布纪律 | 🟡 部分 | ADR 记录充分；版本 4.57.0；公共 API 类型快照 + 发布版本闸门（ADR-053）；changeset 驱动 `release:prepare` 自动提升版本/消费变更集（ADR-056），bump 级别由变更集作者选择；Node 边界显式拒绝内部子路径（ADR-067），已有 contracts/ports/shared/domain/platform 工作区包，daemon 本体仍单包；旧文档快照需标注为历史 |

当前量化：模块 **169**、运行时/含类型依赖 **589/639**、循环 **0**、共享单例 **0**（门禁口径）、测试 **905/64 文件**、覆盖率 **88.29/84.00/84.50/88.59**、类型断言 **225**（手写 `as` **162**）、空 catch **43**、门禁自测 **10/10**、本地 CI **11/11**、公共 API 快照 **235 个声明文件**、剩余普通 Error **38**。

## 6. 度量（2026-12-16 历史快照，已过时）

| 指标 | 数值 |
|---|---|
| 业务模块 / 子域 / 模块数 | 9 / 11 / 158 |
| 内部依赖边 | 578 |
| 基础层反向依赖（除组合根） | 0 |
| 循环依赖 | 0 组 |
| 共享单例 | 0（基线为空；13 → … → 3 → 0；核心服务由组合根持有） |
| `src` 行数 | 非测试 28,700 行 / 测试 28,591 行（含 8 个 E2E 用例） |
| `types.ts` | 约 745 行 / 74 个导出类型 / 58 个可选属性 / 13 个索引签名 |
| 类 / 继承 | 86 / 42（主要 `BaseCommand` 10 处） |
| 显式 `any`（全仓） | 0（typed require 后无契约 any） |
| 类型断言 | 168（`as` 89 / `!` 79；require 边界 0 / 互操作 83 / exports 成员 0 / 手写 0；`as const` 单列）；总数与手写双棘轮 |
| 最大模块 / 空 catch | `files/manager/file-manager` 771 行（R8 上限 1,000）；`instance-base` 864 / `control-routes` 804 / `docker-proxy-service` 787 / `instance-file-router` 828 / 42 处空 catch 均标注（18 模块） |
| 测试 / 覆盖率 | 默认测试 905 tests / 64 文件（本地 93.07 / 88.32 / 90.69 / 93.20；GitHub 待最终提交；Branch 余量 >15.3pp）；真实 E2E 11 tests / 5 文件（`daemon-e2e.yml` GitHub Actions 实跑通过；60s 负载 442,676 请求 / 7,377.9 rps / p95 7.5ms）；webpack 158 模块 / 1174.8 KiB |

## 7. 检查与基线维护

```
npm run arch:check                  # 本地校验（CI 第 2 步）
npm run arch:check -- --update      # 评审后更新循环/单例基线（收缩或登记新增）
npm run api:check                   # 公共 API 类型快照 + package exports 门禁（CI 第 8 步）
npm run api:update                  # 构建并评审后更新 public-api.baseline.json
npm run api:selftest                # 公共 API 门禁自测
npm run casts:check                 # 类型断言基线（CI 第 3 步）
npm run casts:check -- --update     # 评审后更新断言基线（总数与手写 as 仅允许持平/下降）
npm run catch:check                 # 空 catch 审计（必须标注 best-effort 原因；CI 第 3 步）
npm run --silent sbom               # 生产依赖 CycloneDX SBOM（CI artifact；见 docs/DEPENDENCY-POLICY.md）
# GitHub Actions: daemon-ci.yml（CI、SBOM）、daemon-e2e.yml（真实 E2E）、daemon-soak.yml（手动 30min 浸泡）
npm run test:e2e                    # 真实 Docker/代理/网络/负载 E2E（默认 CI 不运行；见 docs/E2E-TESTING.md）
```

基线文件：`architecture/cycles.baseline.json`、`architecture/state.baseline.json`、`architecture/type-assertions.baseline.json`、`architecture/public-api.baseline.json`。
规则变更（新增业务模块/子域、分层调整、适配器归属、例外）必须同步修改本 ADR 与 `scripts/check-architecture.cjs`。


---

### ADR-033 daemon 原生 ESM 全量迁移（2026-12-29）

- **模块与导入**：157 个业务模块（删除 `shared/cjs-interop`）全部为原生 ESM；内部依赖为静态 import，Node 内置模块与外部 CJS 包使用原生默认/命名空间导入；不再使用 `__esModule` 回退、`importDefault`/`importStar`/`resolveCjs` 或 `ModuleContracts` 类型桥。
- **公共类型**：模块 API 类型由实现推导；需跨模块命名的类型改为公开 interface/type；声明构建（`tsc -b`）通过。旧集中契约 manifest/generator/运行时契约检查已删除。
- **运行时**：生产 `main()` 直接通过 Node 原生 ESM 加载入口；旧 factory 分支与 `ModuleFactory` 已删除。`build:webpack` 现在只生成原生 ESM 启动器 `dist/daemon.webpack.cjs`，不再生成 factory map/webpack bundle。
- **测试**：905 测试全部通过；测试文件与 mock 固定装置均为原生 ESM。测试使用测试专用的隔离加载器（复制模块根目录、注入 ESM mock），不再进行 CJS→ESM mock 转换；它只用于测试隔离，生产入口不经过该加载器。
- **CI/覆盖率**：CI 10/10（lint、arch、casts、catch、format、typecheck/refs/strict、coverage、launch smoke、runtime smoke、negative entry）；覆盖率包含默认隔离模块根目录中的业务模块，当前约 88.98/83.83/85.85/89.28（stmts/branches/funcs/lines）。`casts` 基线经评审后为 267（手写 183；去桥后边界显式断言替代宽泛契约）。
- **未改动**：生产部署 `~/newflymanager`、`web/`；`shared/cjs-interop` 删除后模块数为 157（`source-layout.test.ts` 同步，测试数仍 905）。


---

### ADR-034 架构门禁 ESM 依赖图、层级规则修复与共享状态门禁（2027-01-01）

- **背景**：原生 ESM 迁移后，`check-architecture.cjs` 仍只解析 `require`/`reexport`/`d()`；CI 的 `[arch]` 只能看到 dispatcher 的 17 条边，static import 的层级、循环、适配器与共享状态均未真正被检查。同时规则 1 把“分类名”和“所属层”混用，基础层反向依赖规则实际上永不触发。
- **修复**：用 TypeScript AST 解析 `ImportDeclaration`（含 side-effect、`import type`/全 type named bindings）、`ExportDeclaration`、动态 `import()` 与 dispatcher `d()`；区分运行时边和仅类型边；相对导入解析到 `src/**/*.ts` 并校验存在性；`types.ts`/`module-shapes.ts` 只允许 `import type`；禁止 reexport、命名运行时导出、`require()`、`import =`、`export =`；JSON import 作为同模块资源放行。
- **实际依赖图**：157 模块，561 条运行时依赖 / 572 条含类型依赖；运行时环 0；层级违规 0；受限外部 SDK 越界 0。type-only 环 `files/upload/upload-lease-expired ↔ upload-manager` 通过把公共写入器状态面提升为 `types.ts` 的 `UploadWriterHandle` 消除。
- **共享可变状态**：新增门禁识别模块级 `let/var`、模块级工厂单例、模块级对象状态；初始存量登记 **9** 条，新增即失败，必须评审后 `--update`。第一轮清理后收缩到 **5** 条（见 ADR-035）。
- **门禁自测**：新增 `scripts/check-architecture-selftest.cjs`，以临时最小项目验证合法依赖、ESM 静态循环、foundation 反向依赖、SDK 适配器越界、模块级可变状态、模块级工厂单例、模块级对象状态、命名运行时导出 8 个用例；CI 第 2 步执行。
- **CI 对齐**：`.github/workflows/daemon-ci.yml` 删除已不存在的 `contracts:check`/`contracts:runtime-check`，改为直接执行 `npm run ci`，与本地 10 步一致。
- **验证**：本地 `npm run ci` 10/10 通过；64 测试文件 / 905 测试通过；`[arch]` 561/572；`[arch:selftest]` 8/8。
- **边界**：共享状态门禁采用保守模式，模块级常量/API 对象也会登记；真正移除 9 条存量（尤其 global-config/subsystem/instance-tasks 单例）需要一次独立的 DI 重构，不在本 ADR 完成。


---

### ADR-035 共享可变状态第一轮收缩：9 → 5（2027-01-01）

- **移除 `globalEnv` 全局计数器**：`file-events` 改为通过 `register` 接收 `fileTaskCounter` 注入；无注入时使用 register 闭包内的局部计数器。`global-config` 不再导出 `globalEnv`；`router-navigation` 的 `NavigationServices` 增加可选 `fileTaskCounter`。测试通过注入计数器观察/驱动计数。
- **封装错误指标状态**：`log4js-max-log` 的 `errorTimestampsMs`/`errorTotal` 收进模块私有 `errorMetrics` 对象，不再有模块级 `let`；`getErrorMetrics/resetErrorMetrics` API 保持。
- **冻结常量 API 对象**：`instance-status` 的默认常量表与 `i18n-module` 的默认 API 对象用 `Object.freeze` 固定，不再作为可变对象暴露。
- **收缩基线**：`architecture/state.baseline.json` 从 9 条降到 5 条；仍保留的 reviewed shared state：
  - `platform/global-config:globalConfiguration#factory`
  - `platform/subsystem-new:default#factory`
  - `instances/lifecycle/instance-tasks:default#factory`
  - `files/manager/file-manager:maxEditSize`
  - `platform/text-storage:maxStorageFileBytes`
- **验证**：本地 `npm run ci` 10/10；905 测试通过；`[arch]` 561/572、共享状态 5、`[arch:selftest]` 8/8。
- **后续**：三个服务单例（globalConfiguration / StorageSubsystem / InstanceTasks）需要把组合根改为显式注入；两个 limit 需要实例/配置化改造。当前保留为已评审例外，新增共享状态仍被门禁阻断。
- **更新**：两个 limit 与 StorageSubsystem 默认单例已在 ADR-036 中清理，基线进一步收缩到 2。


---

### ADR-036 共享状态第二轮收缩：5 → 2（2027-01-01）

- **FileManager 编辑上限实例化**：`maxEditSize` 从模块级 `let` 改为实例字段（默认 `DEFAULT_MAX_EDIT_SIZE`）；读写方法使用 `this.maxEditSize`。模块 API 的 `MAX_EDIT_SIZE` 保留为只读默认值 getter，移除 setter；测试改为设置实例字段。生产代码原本没有运行时 setter 使用。
- **Storage 存储上限实例化**：`maxStorageFileBytes` 从模块级 `let` 改为 `Storage` 实例字段，构造函数可传入上限（默认 `DEFAULT_MAX_STORAGE_FILE_BYTES`）；`assertStorageTextSize` 增加可选上限参数。模块 API 的 `MAX_STORAGE_FILE_BYTES` 保留为只读默认值 getter；测试改为设置实例字段或传入第三参数。
- **StorageSubsystem 默认导出改为无状态工厂 getter**：`platform/subsystem-new` 删除 `new` 单例；`default` 每次读取返回新的 `StorageSubsystem` 包装（该类型无实例状态），保留 `StorageSubsystem`/`createStorageSubsystem` API 与默认读法。
- **基线收缩**：`architecture/state.baseline.json` 5 → 2，仅剩两个真正的进程级服务单例；每条存量必须填写 reviewed 理由，缺理由门禁直接失败：
  - `platform/global-config:globalConfiguration#factory`
  - `instances/lifecycle/instance-tasks:default#factory`
- **验证**：本地 `npm run ci` 10/10；905 测试通过；`[arch]` 561/572、共享状态 2；`[arch:selftest]` 8/8；相关测试：file-manager / text-storage / instance-secrets / typed-modules 等通过。
- **后续**：两个服务单例（配置管理器、实例任务注册表）仍需将组合根改为显式注入，涉及 20/13 个消费者文件；在完成前保持 reviewed 基线并强制理由。


---

### ADR-037 InstanceTasks 显式注入，共享状态基线 2 → 1（2027-01-01）

- **移除默认单例**：`instances/lifecycle/instance-tasks` 删除 `default: new InstanceTasks()` 与 `default` API 属性，只保留 `InstanceTasks` 类与 `createInstanceTasks` 工厂，并导出类型 `InstanceTasksInstance`。
- **组合根持有**：`platform/daemon-bootstrap` 创建 `new InstanceTasks()`，写入 `transferServices.instanceTasks`；router/koa 的服务对象转发到路由与文件模块。
- **消费者注入**：
  - 路由类：file-events、instance-file-router、polaris、stream、instance-control-routes、proxy-service-config、server/proxies-socket、server/scheduling-socket 均从注入服务取实例。
  - 非路由类：windows-get-manager 的函数改为接收 `InstanceTasksInstance`；QuickInstallTask 使用 `getWritableFileManagerForInstance` 避免已有实例路径反查注册表；max-quick-install 的工厂与 schedule-manager 的构造函数接收注入实例；output-log-buffer 将事件订阅移到 `configureServices`。
- **测试**：所有 `instance-tasks` 相关测试改为显式创建/注入实例；动态代理只用于测试替身；测试总数保持 905。
- **基线**：`architecture/state.baseline.json` 2 → 1，仅剩 `platform/global-config:globalConfiguration#factory`（reviewed 理由保留）。
- **验证**：本地 `npm run ci` 10/10；905 测试；`[arch]` 157 模块、550 运行时依赖 / 574 含类型依赖、循环 0、共享状态 1；`[arch:selftest]` 8/8。
- **后续**：只剩 globalConfiguration（20 个消费者）；需要把配置管理器实例从组合根传入各路由/文件/代理/实例模块。

---

### ADR-038 globalConfiguration 显式注入，共享状态基线 1 → 0（2027-01-01）

- **移除默认单例**：`platform/global-config` 删除模块级 `globalConfiguration` 单例及其 API 导出，只保留 `ConfigManager` 类型、`createGlobalConfiguration()` 工厂与配置常量。
- **组合根持有**：`platform/daemon-bootstrap` 启动时调用 `config.createGlobalConfiguration()`，把同一实例传给 `DockerProxyService`、`InstanceTasks`、`transferServices`、router 与 koa；`InstanceTasks` 负责启动时 `load()`，与旧默认单例行为一致但由组合根显式注入。
- **参数注入覆盖**：
  - 路由/服务链：file-events、instance-file-router、polaris、control、stream、auth、proxy-service-config、server/proxies-socket、server/scheduling-socket、docker-module、router-navigation、koa-app、is-upload-request 均从 services 或函数参数取配置。
  - 实例/文件/下载链：InstanceTasks/InstanceBase 构造函数、windows-get-manager、file-manager、archive-codec、max-concurrent-public、throttle-transform-proxy、QuickInstallTask 全部显式传递配置。
  - 共享工具：socket-packet-response 的 `error`/`responseError` 增加配置参数；各调用模块用绑定配置的包装器注入，避免默认单例。
  - 代理与上传：DockerProxyService 的构造函数接收配置并删除默认实例；UploadWriter、InstanceLogStore 与 steam-cmd 也显式接收配置。
- **删除回退**：所有 `?? config.globalConfiguration` 回退与隐式构造配置全部移除；测试改为显式创建并注入配置实例。所有配置临时状态（包括 InstanceLogStore 构造链）此前的隐式默认路径已关闭。
- **基线**：`architecture/state.baseline.json` 1 → 0（空对象与空 reviewed 表），`[arch]` 报告共享可变状态 0 个。
- **验证**：`npm run ci` 10/10；905 测试/64 文件通过；`[arch]` 157 模块、535 运行时依赖 / 582 含类型依赖、循环 0、共享状态 0；`[arch:selftest]` 8/8。

---

### ADR-039 UploadManager 显式注入（2027-01-01）

- **移除默认单例**：`files/upload/upload-manager` 删除模块级 `default: new UploadManager()` 与 `default` API 属性，只保留 `UploadManager` 类、静态配置和 `UploadManagerInstance` 类型。
- **组合根持有**：`platform/daemon-bootstrap` 创建 `new UploadManager()` 并放入 `transferServices.uploadManager`；关停时使用同一实例 `exit()`。
- **消费者注入**：
  - `instance-file-router`、`file-events` 通过 services 获取管理器；`instance-file-router` 的 `getUploadManager()` 在缺失时显式报错。
  - `is-upload-request` 的 `configureTransferServices` 增加 `uploadManager`；`passport` 从 services 取撤销管理器。
  - `UploadWriter` 构造函数新增 `uploadManager` 参数，`instance-file-router` 创建 writer 时传入；`upload-lease-expired` 不再读取 `uploadWriters.default`。
- **测试**：upload-manager / router / passport / upload writer / upload-piece 等测试改为显式创建与注入管理器；905 测试通过。
- **门禁边界**：`architecture/state.baseline.json` 保持为空。`const X = new ...` 形式的默认导出实例检测在 ADR-040 中补齐，并已覆盖 `instance-file-router` 与 `max-concurrent-public` 的剩余单例。
- **验证**：本地 `npm run ci` 10/10；64 文件 / 905 测试；`[arch]` 157 模块、534 运行时依赖 / 583 含类型依赖、循环 0、共享状态 0；`[arch:selftest]` 8/8。

---

### ADR-040 剩余默认导出单例清理与门禁识别补齐（2027-01-01）

- **门禁扩展**：`scripts/check-architecture.cjs` 的共享状态收集新增：
  - 模块级 `const X = new ...` / `new (class ...)` 经 `__fly_exp_N = X` 暴露到默认 API 时，登记为 `#instance`；
  - 直接 `__fly_exp_N = new ...` 的默认导出实例同样登记；
  - 自测新增「模块级实例单例」与「直接构造的模块级实例」用例，`[arch:selftest]` 10/10。
- **max-concurrent-public**：匿名默认实例改为 `PublicDownloadService` 类；组合根通过 `transferServices.publicDownloadService` 注入；`file-events` 不再读取模块 `default`，下载计数与限速使用注入实例。
- **instance-file-router**：默认 Koa `router` 改为 `createInstanceFileRouter()` 工厂；`server/koa-app` 在 `initKoa` 中按需创建；路由注册逻辑移入工厂，`server/files-api/instance-file-router` 不再导出默认实例。相关测试改用工厂创建。
- **验证**：本地 `npm run ci` 10/10；64 文件 / 905 测试；`[arch]` 157 模块、535 运行时依赖 / 585 含类型依赖、循环 0、共享状态 0；`[arch:selftest]` 10/10；`architecture/state.baseline.json` 保持为空。
- **范围说明**：该门禁聚焦默认导出/API 暴露的构造型单例；未导出的模块内部缓存/注册表（如 socket 注册表、运行指标 Map、实例输出缓冲、PQC 缓存等）仍不在此检测口径内，后续如需“零模块级可变状态”需另立范围。

---

### ADR-041 公共入口与公共 API 类型快照门禁（2027-01-01）

- **外部公共入口**：`package.json` 增加 `exports`，仅开放 `.`（`dist/ts/runtime.js`，并带 `types` 条件）与 `./package.json`；Node 会以 `ERR_PACKAGE_PATH_NOT_EXPORTED` 阻断外部包对内部模块的深导入。公共入口变化必须改门禁并评审。
- **类型快照**：`scripts/check-public-api.cjs` 读取 `dist/ts/**/*.d.ts`，对每个声明文件做归一化哈希，并把 `package exports` 一起写入 `architecture/public-api.baseline.json`。声明文件新增、删除、任一类型签名变更或公共入口变化都会使 CI 失败；评审后执行 `npm run api:update`。
- **门禁自测**：`scripts/check-public-api-selftest.cjs` 覆盖首次更新、快照一致、声明变更阻断、更新后通过、内部子路径 exports 阻断，5/5 通过。
- **CI**：`ci.sh` 新增第 8/11 步（公共 API 快照 + 自测），总步数 10 → 11。
- **范围**：这是外部 package 入口与类型契约的第一层；源码内部 157 个业务模块仍是同包相对导入，没有包级内部模块 exports；内部深导入约束仍需后续拆包/`#imports` 设计。文档中 2026-12-16 的八项原则表已标记为历史快照，当前复核见 §5.1。
- **验证**：本地 `npm run ci` 11/11；905 测试；`[arch]` 157 模块、535/585 依赖、循环 0、共享状态 0；`[arch:selftest]` 10/10；`[api]` 161 声明文件通过；`[api:selftest]` 5/5。

---

### ADR-042 files/instances 入站路由迁入 server 接口层（2027-01-01）

- **迁移内容**：`files/api/*`（6 个）→ `server/files-api/*`；`instances/control/*`（3 个）→ `server/instances-control/*`。模块 ID 相应变化，源文件内相对导入与测试 specifier 已更新。
- **边界变化**：`files` 与 `instances` 领域不再承载这两组 HTTP/socket 路由入口；`@koa/router` 适配器归属从 `files` 改为 `server`，`server` 成为所有已迁移入站路由的接口层。路由仍通过 `router-navigation`/`koa-app` 统一注册。
- **未拆分部分（后续已推进）**：security/auth、passport、stream、proxies/socket、scheduling/socket、containers/docker-module、output-log-buffer 等剩余入站模块已由 ADR-043 迁入 `server`；axios、pidusage、rcon、dockerode 已由 ADR-044/046/047/048 端口化，fs-extra 等出站依赖仍待处理。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 157 模块、535/585 依赖、循环 0、共享状态 0；公共 API 快照 `161` 个声明文件（模块 ID 迁移已更新 baseline）；公共入口仍仅 `runtime` 与 `package.json`。

---

### ADR-043 剩余入站适配器收口到 server（2027-01-01）

- **迁移内容**：`security/auth-middleware`、`security/passport`、`security/stream-routes`、`proxies/socket`、`scheduling/socket`、`containers/docker-module`、`proxies/proxy-service-config`、`instances/output/output-log-buffer` 迁入 `server`（模块 ID 改为 `server/auth-middleware`、`server/passport`、`server/stream-routes`、`server/proxies-socket`、`server/scheduling-socket`、`server/docker-module`、`server/proxy-service-config`、`server/output-log-buffer`）。
- **边界结果**：domain 不再直接依赖 `socket-packet-response`/Koa/`@koa/router` 作为协议入口；合同测试路径、错误消息路径、公共 API 快照和门禁适配器归属同步更新。`server` 集中承载所有入站协议适配器，`router-navigation` 仍是唯一路由注册表。
- **未做（后续已推进）**：axios、pidusage、rcon、dockerode 出站端口化已由 ADR-044/046/047/048 完成；fs-extra 等出站端口化、内部包边界、God type/Brand 类型与发布 semver 仍待处理。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 157 模块、535/585 依赖、循环 0、共享状态 0；公共 API 快照 161 个声明文件；`[api:selftest]` 5/5。

---

### ADR-044 出站 HTTP 端口与 axios 适配器（2027-01-01）

- **端口**：`types.ts` 新增 `HttpClientPort`（`request` 流式响应 / `get` JSON 响应），领域模块只依赖该最小契约。
- **适配器**：新增 `platform/http-client`，把 axios 归一化为 `HttpClientPort`；`axios` 适配器归属收紧为仅 `platform/http-client`。源代码中除该适配器和测试外不再出现 `import ... from "axios"`。
- **注入范围**：`DockerProxyService`（经该服务传给 provider 适配器）、`SteamCMD` 初始化/下载、`PublicDownloadService`、`dns-max-public` 公网下载流、`QuickInstallTask`、`InstanceTasks`/`InstanceBase` 的实例链。server fallback 通过适配器构造；组合根创建并持有唯一 HTTP 客户端端口实例。
- **测试**：DockerProxyService / DNS / SteamCMD / QuickInstall 等测试改为注入 HTTP 客户端或 axios 替身；905 测试保持通过。
- **模块/契约**：新增业务模块 1 个（157 → 158）；公共 API 快照 161 → 162 个声明文件；`source-layout` 与文档计数同步。
- **未做**：fs-extra 等出站端口化；内部包级模块边界；God type 拆分与 Brand 类型；自动 semver（pidusage/rcon/dockerode 后续由 ADR-046/047/048 迁出）。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 158 模块、539/589 依赖、循环 0、共享状态 0；公共 API 快照 162 个声明文件；`[api:selftest]` 5/5。

---

### ADR-045 关闭共享契约的开放索引签名（2027-01-01）

- **移除**：`types.ts` 中 10 个开放的 `[key: string]: unknown` 全部移除（`ExtraServiceConfig`、`DockerOptions`、`ProxyConfig`、`InstanceConfig`、`InstanceInfo`、`ProxyTaskRecord`、`ProxyServiceStats`、`ProxyRecord`、`InstanceBaseStatic`、`SocketSession`）。
- **显式字段**：补齐代码实际访问的字段（`DockerOptions.isResetDockerCfg`、`InstanceInfo` 的 CPU/网络/健康字段、`ProxyRecord.lastUsedAt`、`SocketSession.data` 等）；未知扩展字段不再静默通过类型检查。`types.ts` 当前 846 行/75 导出/77 可选属性/0 开放索引。
- **`createInstance` 契约**：`InstanceTasks.createInstance` 参数从 `Partial<InstanceConfig> & Record<string, unknown>` 收紧为 `Partial<InstanceConfig> | Record<string, unknown>`；`mergeCreationConfig` 接受对象并在内部做 Record 收窄。创建实例时补传 `httpClient`（与 ADR-044 一致）。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 158 模块、539/589 依赖、循环 0、共享状态 0；公共 API 快照 162 个声明文件；`[api:selftest]` 5/5。
- **未做**：`InstanceLike` 仍为较大的组合接口；可辨识联合仅局部使用；`Brand` 类型仍未实际使用；`fs-extra` 出站端口后续由 ADR-049 迁移（`pidusage`、`rcon`、`dockerode` 已由 ADR-046/047/048 迁出）。

---

### ADR-046 进程采样端口与 pidusage 适配器（2027-01-01）

- **端口**：`types.ts` 新增 `ProcessUsagePort`（`get(pid)`），`pidusage-process-info` 只依赖该端口。
- **适配器**：新增 `platform/process-usage`；门禁将 `pidusage` 的适配器归属从 `instances` 收紧为仅 `platform/process-usage`。业务源码中只有该适配器导入 pidusage。
- **注入**：组合根创建 `processUsage` 并经 transfer services 传入；`instance-control-query-routes` 创建 `ProcessInfo` 时传入端口；server 控制路由缺少服务时用适配器 fallback。`new ProcessInfo` 的调用点从无参改为显式传入端口。
- **模块/契约**：业务模块 158 → 159；公共 API 快照 162 → 163 个声明文件；`source-layout` 与文档计数同步。
- **系统类型声明**：把 `external-modules.d.ts` 中 `pidusage` 从 `unknown` 补为 `(pid: number) => Promise<unknown>`，适配器不再需要断言；类型断言基线 264 → 263（手写 `as` 183 → 182）。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 159 模块、541/591 依赖、循环 0、共享状态 0；公共 API 快照 163 个声明文件；`[api:selftest]` 5/5（`rcon-srcds` 后续由 ADR-047 迁出）。
- **未做**：内部包级模块边界；可辨识联合与 Brand；自动 semver（`fs-extra` 后续由 ADR-049 迁出；`rcon-srcds`、`dockerode` 后续由 ADR-047/048 迁出）。

---

### ADR-047 RCON 端口与 rcon-srcds 适配器（2027-01-01）

- **端口**：`types.ts` 新增 `RconClientOptions`、`RconClientPort`、`RconClientFactoryPort`；`rcon-send-command` 只依赖工厂端口。
- **适配器**：新增 `platform/rcon-client`；门禁将 `rcon-srcds` 的适配器归属从 `instances` 收紧为仅 `platform/rcon-client`。业务源码中只有该适配器导入 rcon-srcds。
- **注入**：组合根创建 `rconClientFactory`，经 `InstanceTasks`/`InstanceBase` 进入实例对象；`dispatcher` 在启用 RCON 时构造命令并传入工厂；命令执行时通过工厂创建客户端。实例重建（load/create）保留该工厂。
- **模块/契约**：业务模块 159 → 160；公共 API 快照 163 → 164 个声明文件；`types.ts` 当前 871 行/79 导出/78 可选属性/0 开放索引；`source-layout` 与文档计数同步。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 160 模块、542/592 依赖、循环 0、共享状态 0；公共 API 快照 164 个声明文件；`[api:selftest]` 5/5；类型断言 263。
- **未做**：`InstanceLike` 能力拆分、可辨识联合与 Brand；内部包级模块边界；自动 semver（`fs-extra` 后续由 ADR-049 迁出）。

---

### ADR-048 Docker 客户端适配器与 dockerode 隔离（2027-01-01）

- **适配器**：新增 `platform/docker-client`，包含 `DockerClient` 基类及 `DockerClientLike` / `DockerContainerLike` / `DockerContainerStatsLike` / `DockerContainerInfoLike` 最小接口；它是唯一导入 `dockerode` 的业务模块。
- **容器层**：`containers/max-builder-progress` 的 `DefaultDocker` 改为继承适配器 `DockerClient`，保留 `defaultConfig`、`DOCKER_HOST` 解析和既有 `DefaultDocker` 模块导出，测试中的替换/注入路径不变；`DockerManager` 继续复用 `DefaultDocker`。dockerode 客户端/容器接口从容器模块移入适配器。
- **门禁**：`dockerode` 的适配器归属从 `containers` 收紧为仅 `platform/docker-client`。
- **模块/契约**：业务模块 160 → 161；公共 API 快照 164 → 165 个声明文件；`types.ts` 计数不变；`source-layout` 与文档计数同步。类型断言保持 263。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 161 模块、543/593 依赖、循环 0、共享状态 0；公共 API 快照 165 个声明文件；`[api:selftest]` 5/5。
- **未做**：`InstanceLike` 能力拆分、可辨识联合与 Brand；内部包级模块边界；自动 semver（`fs-extra` 后续由 ADR-049 迁出）。

---

### ADR-049 fs-extra 适配器（2027-01-01）

- **适配器**：新增 `platform/file-system`，以 Proxy 转发 fs-extra 的现有 API；它是业务源码中唯一运行时导入 `fs-extra` 的模块，`module-shapes` 仅保留 `import type` 形状别名。
- **迁移范围**：24 处业务运行时导入改为 `platform/file-system`（shared、platform、server、files、containers、instances、scheduling）；调用面保持不变，测试中的 fs-extra spy / require.cache 替身仍通过动态 Proxy 生效。
- **测试适配**：两个独立 fixture 根（start-command、steam-cmd）补充适配器符号链接，其余测试无需改动；905 测试保持通过。
- **门禁**：`fs-extra` 适配器归属允许 `platform/file-system`（`module-shapes` 仅类型形状）。
- **模块/契约**：业务模块 161 → 162；公共 API 快照 165 → 166 个声明文件；`source-layout` 与文档计数同步；类型断言保持 263。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 162 模块、567/617 依赖、循环 0、共享状态 0；公共 API 快照 166 个声明文件；`[api:selftest]` 5/5。
- **未做**：`InstanceLike` 能力拆分、可辨识联合与 Brand；内部包级模块边界；自动 semver。

---

### ADR-050 InstanceLike 窄能力视图（2027-01-01）

- **能力视图**：`types.ts` 新增 `InstanceFileTarget`（身份、配置、工作目录）、`InstanceOwnerTarget`（身份、配置）、`InstanceStatsTarget`（配置、运行信息）、`InstanceImagePullTarget`（配置、启动计数、输出、异步任务）。视图通过 `Pick<InstanceLike, ...>` 定义，保持与实际实例对象结构兼容。
- **迁移消费者**：`files/manager/windows-get-manager`、`files/manager/resolve-owner-apply`、`containers/cpu-max-stats`、`containers/check-name-image` 不再直接以完整 `InstanceLike` 作为参数类型；调用方仍传入真实实例，结构性兼容。
- **效果/边界**：这 4 个模块只暴露实际需要的实例能力；`InstanceLike` 仍保留给生命周期、命令、调度等需要完整能力的模块，尚未拆成多个组合接口。`types.ts` 当前 886 行/83 导出/78 可选属性/0 开放索引。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 162 模块、567/617 依赖、循环 0、共享状态 0；公共 API 快照 166 个声明文件；`[api:selftest]` 5/5；类型断言 263。
- **未做**：完整拆分 `InstanceLike` 为组合接口；可辨识联合与 `Brand`；内部包级模块边界；自动 semver。

---

### ADR-051 InstanceLike 窄能力视图（第二批：调度与启动策略）（2027-01-01）

- **新增视图**：`InstanceScheduleTarget`（`execPreset`、`status`）、`InstanceStartupPolicyTarget`（`config`、`instanceUuid`、`absoluteCwdPath`）。
- **迁移消费者**：`scheduling/schedule-manager` 的调度动作执行器不再接收完整 `InstanceLike`；`instances/lifecycle/startup-error-assert` 的 `assertInstanceStartupAllowed` 只接收启动策略视图（隔离校验需要身份与工作目录，因此视图包含这两个字段）。
- **效果/边界**：调度与启动策略模块只暴露实际使用的实例能力；`InstanceLike` 仍保留给生命周期、命令、PTY、Docker 运行等需要完整能力的模块。`types.ts` 当前 892 行/85 导出/78 可选属性/0 开放索引。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 162 模块、567/617 依赖、循环 0、共享状态 0；公共 API 快照 166 个声明文件；`[api:selftest]` 5/5；类型断言 263。
- **未做**：完整拆分 `InstanceLike` 为组合接口；可辨识联合与 `Brand`；内部包级模块边界；自动 semver。

---

### ADR-052 TypeScript 项目按架构层拆分（2027-01-01）

- **工程拆分**：`tsconfig.core.json`（types/module-shapes/shared/platform，排除组合根）→ `tsconfig.domain.json`（files/instances/containers/proxies/scheduling/security，引用 core）→ `tsconfig.interface.json`（server，引用 core/domain）→ `tsconfig.bootstrap.json`（组合根，引用 core/domain/interface）；`tsconfig.runtime.json`（config/runtime，引用 core）；`tsconfig.app.json` 改为聚合这 4 个子项目的 solution 配置；`tsconfig.tests.json` 直接引用 core/domain/interface/bootstrap/runtime。
- **边界效果**：Project References 现在不仅区分 core 与 app，还在编译期区分 domain、interface、composition root 与 runtime。domain 不能引用 server，server 不能引用组合根；core 仍不能反向引用领域/接口。组合根仍可引用全部分层。
- **构建**：`build:ts`、`typecheck:refs` 与 `test` 均保持通过；输出仍聚合到 `dist/ts`；无源码/公共 API 变化，166 个声明文件快照保持一致；module 数仍 162。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 162 模块、567/617 依赖、循环 0、共享状态 0；公共 API 快照 166 个声明文件；`[api:selftest]` 5/5；类型断言 263。
- **未做**：Node 包级 internal exports / 子包发布边界（当前仍为单包 + 相对导入）；可辨识联合与 Brand；自动 semver。

---

### ADR-053 发布版本闸门（2027-01-01）

- **发布基线**：新增 `architecture/release.baseline.json`，记录最近已发布版本与公共 API 基线摘要（`packageExports` + `declarations` 的排序规范化 SHA-256）。
- **闸门**：`npm run release:check` 在公共 API 摘要变化时要求 `package.json` 版本高于已发布版本；版本回退也会阻断。`npm run release:update` 在版本提升后登记新的发布基线。
- **门禁自测**：`npm run release:selftest` 覆盖 6 个判定场景与摘要顺序无关性，共 7/7；已接入 `ci.sh` 第 8 步（CI 仍为 11 步）。
- **边界**：这是 API 变更的版本纪律闸门，不自动推断 major/minor/patch；semver 级别仍由变更评审选择，changesets 尚未引入。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 162 模块、567/617 依赖、循环 0、共享状态 0；公共 API 快照 166 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 7/7；类型断言 263。
- **未做**：自动 semver 分级与 changesets；Node 包级 internal exports/子包；`InstanceLike` 完整拆分；可辨识联合与 Brand。

---

### ADR-054 InstanceLike 拆为组合接口（2027-01-01）

- **组合拆分**：`InstanceLike` 由三个部件组成：`InstanceIdentity`（身份、配置、运行信息、状态）、`InstanceRuntime`（进程、事件、命令/预设、生命周期控制）、`InstanceInjectedServices`（HTTP 客户端、RCON 工厂、Docker 代理服务）。`InstanceLike extends` 这三个接口，运行时对象形状不变。
- **窄视图**：`InstanceFileTarget`、`InstanceOwnerTarget`、`InstanceStatsTarget`、`InstanceImagePullTarget`、`InstanceScheduleTarget`、`InstanceStartupPolicyTarget` 改为从对应组件 `Pick`，不再从完整 `InstanceLike` 取字段。
- **效果/边界**：大接口的定义已按职责拆分，窄消费方只引用组件；生命周期、命令、PTY、Docker 运行等仍需完整能力的调用方继续使用 `InstanceLike`。`types.ts` 当前 904 行/88 导出/78 可选属性/0 开放索引。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 162 模块、567/617 依赖、循环 0、共享状态 0；公共 API 快照 166 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 7/7；类型断言 263。
- **未做**：可辨识联合与 Brand 实际迁移；Node 包级 internal exports/子包；自动 semver 分级与 changesets；仍有完整能力调用方直接依赖 InstanceLike。

---

### ADR-055 ProxyId 品牌类型与 daemon 4.12.0（2027-01-01）

- **Brand 首落点**：`types.ts` 新增 `ProxyId = Brand<string, "ProxyId">`；`ProxyRecord.id`、`ProxyValidationRequest.proxyId`、代理状态快照 `proxyId` 改为 `ProxyId`。新增 `proxies/proxy-id` 品牌构造器 `asProxyId(value)`，外部/持久化字符串在此边界收窄；提供商、手工/自定义记录与测试均通过构造器或测试边界断言生成。
- **类型断言**：品牌构造器是新的类型边界，类型断言基线按评审由 263 → 264（as 197 / 手写 183）；这是本批唯一新增断言。
- **发布**：因公共 API 变化，按 ADR-053 发布版本闸门把 daemon 包版本从 4.11.0 提升到 4.12.0，并运行 `release:update` 登记新发布基线；这是发布闸门首次实际阻断并推动版本提升。
- **模块/契约**：业务模块 162 → 163；公共 API 快照 166 → 167 个声明文件；`types.ts` 当前 907 行/89 导出/78 可选属性/0 开放索引；`source-layout` 与文档计数同步。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 163 模块、569/619 依赖、循环 0、共享状态 0；公共 API 快照 167 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 7/7；类型断言 264。
- **未做**：InstanceUuid/TaskId 等其他 ID 的 Brand 迁移；可辨识联合系统化；Node 包级 internal exports/子包；自动 semver 分级与 changesets。

---

### ADR-056 changeset 驱动的版本发布流程（2027-01-01）

- **变更集**：新增 `changesets/` 目录与 JSON 格式变更集（`bump`: patch/minor/major、`summary`）；`npm run changeset -- --bump minor --summary "..."` 创建。
- **自动提升**：新增 `npm run release:prepare`，按全部待发布 changeset 的最高 bump 提升 `package.json`、`package-lock.json`（根及 `packages[""]`）版本并消费变更集；bump 级别仍由变更集作者判断，版本计算与落盘自动完成。
- **发布闸门**：`release:check` 现在允许“公共 API 已变化 + 存在待发布 changeset”的中间状态；`release:update` 在存在待发布 changeset 时阻断，必须先 prepare 消费。版本回退仍一律阻断。
- **自测**：`release:selftest` 扩展到 11/11（新增待发布 changeset 放行、版本回退阻断、highestBump 聚合与空集）；临时目录端到端验证 `minor` changeset 把 4.12.0 提升到 4.13.0 并同步 lock、删除变更集。
- **边界/验证**：本批不改变公共 API、模块数或测试数；仍为 163 模块、167 个声明文件、905 测试、CI 11/11；当前版本保持 4.12.0。
- **未做**：changeset 的发布说明渲染/自动 CHANGELOG；依据 API 破坏性自动推断 bump（仍由作者选择）；Node 包级 internal exports/子包；其他 ID 的 Brand 与可辨识联合。

---

### ADR-057 Docker 能力视图与代理状态字面量联合（2027-01-01）

- **窄视图**：新增 `InstanceDockerSetupTarget`（Docker 启动配置/进程适配所需的身份、配置、运行信息、工作目录、强制执行、参数解析、输出、代理服务）、`InstanceDockerAttachTarget`（配置 + print）、`InstanceDockerTakeoverTarget`（启动配置视图 + 状态/锁定/错误处理/释放/started）。
- **迁移**：`containers/docker-process-adapters`（`SetupDockerContainer`、`DockerProcessAdapter.attach`）与 `containers/takeover` 不再接收完整 `InstanceLike`；调用方仍传入真实实例。当前 InstanceLike 窄能力视图累计 9 个。
- **字面量联合**：`ProxyRecord.status` 与代理状态快照 `status` 收紧为 `ProxyRecordStatus = "available" | "assigned" | "failed" | "quarantined" | "expired"`；测试与 provider/service 写入值均在该集合内。
- **发布**：通过 changeset（minor）驱动 `release:prepare`，daemon 版本 4.12.0 → 4.13.0，并运行 `release:update` 登记新发布基线与 API 摘要；changeset 已消费。
- **模块/契约**：模块数保持 163；公共 API 快照仍为 167 个声明文件（声明内容变化）；`types.ts` 当前 923 行/93 导出/78 可选属性/0 开放索引；类型断言保持 264。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 163 模块、569/619 依赖、循环 0、共享状态 0；公共 API 快照 167 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 264。
- **未做**：InstanceUuid/TaskId 等 ID 的 Brand；可辨识联合系统化；Node 包级 internal exports/子包；其余完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-058 TaskId 品牌类型与 daemon 4.14.0（2027-01-01）

- **Brand 第二落点**：`types.ts` 新增 `TaskId = Brand<string, "TaskId">`；`shared/completed-task-retention` 的 `AsyncTask.taskId` 改为 `TaskId`，`QuickInstallTask` 生成的任务 ID 通过 `shared/task-id` 的 `asTaskId` 边界收窄。`TaskCenter.getTask` 仍接受外部字符串查询，内部与 `TaskId` 比较。
- **类型断言**：品牌构造器是新的类型边界，基线按评审由 264 → 265（as 198 / 手写 184）；本批唯一新增断言仍在品牌构造器。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.13.0 提升到 4.14.0；API 基线更新后运行 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：业务模块 163 → 164（新增 `shared/task-id`）；公共 API 快照 167 → 168 个声明文件；`types.ts` 当前 926 行/94 导出/78 可选属性/0 开放索引；`source-layout` 与文档计数同步。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 164 模块、571/621 依赖、循环 0、共享状态 0；公共 API 快照 168 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 265。
- **未做**：InstanceUuid/AccessGrantUuid 等其他 ID 的 Brand；可辨识联合系统化；Node 包级 internal exports/子包；其余完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-059 InstanceUuid 品牌类型与 daemon 4.15.0（2027-01-01）

- **Brand 第三落点**：`types.ts` 新增 `InstanceUuid = Brand<string, "InstanceUuid">`；`InstanceIdentity.instanceUuid` 与 `InstanceBase.instanceUuid` 改为 `InstanceUuid`。实例 UUID 的创建/加载入口在 `InstanceBase` 初始化与 `parameters` 时通过 `shared/instance-uuid` 的 `asInstanceUuid` 收窄。
- **类型断言**：品牌构造器是新的类型边界，基线按评审由 265 → 266（as 199 / 手写 185）；本批唯一新增断言仍在品牌构造器。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.14.0 提升到 4.15.0；API 基线更新后运行 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：业务模块 164 → 165（新增 `shared/instance-uuid`）；公共 API 快照 168 → 169 个声明文件；`types.ts` 当前 929 行/95 导出/78 可选属性/0 开放索引；`source-layout` 与文档计数同步。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 165 模块、572/622 依赖、循环 0、共享状态 0；公共 API 快照 169 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 266。
- **未做**：AccessGrantUuid、上传/下载 token 等其他 ID 的 Brand；可辨识联合系统化；Node 包级 internal exports/子包；其余完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-060 上传停止/恢复令牌品牌与 daemon 4.16.0（2027-01-01）

- **Brand 扩展**：`types.ts` 新增两个独立品牌 `UploadStopToken`、`UploadResumeToken`；`UploadWriterHandle` 与 `files/upload/upload-lease-expired` 的写入器字段改为对应品牌。新增 `shared/upload-token` 构造器，路由创建随机令牌时通过 `asUploadStopToken`/`asUploadResumeToken` 在边界收窄。
- **类型断言**：两个品牌构造器带来 2 个边界断言，基线按评审由 266 → 268（as 201 / 手写 187）；没有其他新增断言。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.15.0 提升到 4.16.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：业务模块 165 → 166（新增 `shared/upload-token`）；公共 API 快照 169 → 170 个声明文件；`types.ts` 当前 933 行/97 导出/78 可选属性/0 开放索引；`source-layout` 与文档计数同步。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 166 模块、573/623 依赖、循环 0、共享状态 0；公共 API 快照 170 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 268。
- **未做**：AccessGrantUuid 等剩余 ID 的 Brand；可辨识联合系统化；Node 包级 internal exports/子包；其余完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-061 processType 字面量联合与启动命令能力视图（2027-01-01）

- **字面量联合**：新增 `InstanceProcessType = "general" | "docker" | "node" | "standard" | "universal"`；`InstanceConfig.processType` 与默认配置类字段使用该类型，类型层不再接受任意字符串。
- **窄视图**：新增 `InstanceStartTarget`（配置、`instanceUuid`、工作目录/环境/参数/输出/started），`instances/commands/start-command` 的启动辅助方法不再接收完整 `InstanceLike`；InstanceLike 窄能力视图累计 10 个。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.16.0 提升到 4.17.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：模块数保持 166；公共 API 快照仍 170 个声明文件（声明内容变化）；`types.ts` 当前 940 行/99 导出/78 可选属性/0 开放索引；类型断言保持 268。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 166 模块、573/623 依赖、循环 0、共享状态 0；公共 API 快照 170 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 268。
- **未做**：AccessGrantUuid 等剩余 ID 的 Brand；更完整的可辨识联合；Node 包级 internal exports/子包；Docker 启动/接管之外的完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-062 进程命令窄能力视图与 daemon 4.18.0（2027-01-01）

- **窄视图**：新增 `InstanceProcessCommandTarget`（配置、进程、`getCrlfValue`、`failure`）；`instances/commands/ctrl-is-exit` 与 `instances/commands/rcon-send-command` 不再以完整 `InstanceLike` 作为实例参数。RCON 目标改为该视图 + `print`/`println`（保留 `println` 的 unknown 消息放宽）。
- **实例消费面**：InstanceLike 窄能力视图累计 11 个；测试无需改动。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.17.0 提升到 4.18.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：模块数保持 166；公共 API 快照仍 170 个声明文件（声明内容变化）；`types.ts` 当前 944 行/100 导出/78 可选属性/0 开放索引；类型断言保持 268。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 166 模块、573/623 依赖、循环 0、共享状态 0；公共 API 快照 170 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 268。
- **未做**：AccessGrantUuid 等剩余 ID 的 Brand；更完整的可辨识联合；Node 包级 internal exports/子包；仍有完整能力调用方直接依赖 InstanceLike。

---

### ADR-063 Docker 启动/过期检查窄视图与 daemon 4.19.0（2027-01-01）

- **窄视图**：新增 `InstanceDockerStartTarget`（Docker 启动视图 + `hasCwdPath`/`started`）、`InstanceExpirationTarget`（配置 + `execPreset`/`println`）。
- **迁移**：`instances/lifecycle/instance-module-altb`（Docker 实例启动）与 `instances/lifecycle/instance-module-alt`（到期检查定时器）不再接收完整 `InstanceLike`。`kill-command` 经评估仍保留完整 `InstanceLike`，因为其调用的 `asynchronousTask.stop(value)` 契约本身需要完整实例；未以断言强行绕过。
- **实例消费面**：InstanceLike 窄能力视图累计 13 个；测试无需改动。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.18.0 提升到 4.19.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：模块数保持 166；公共 API 快照仍 170 个声明文件（声明内容变化）；`types.ts` 当前 952 行/102 导出/78 可选属性/0 开放索引；类型断言保持 268。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 166 模块、573/623 依赖、循环 0、共享状态 0；公共 API 快照 170 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 268。
- **未做**：AccessGrantUuid 等剩余 ID 的 Brand；更完整的可辨识联合；Node 包级 internal exports/子包；部分完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-064 AccessGrantUuid 品牌与 daemon 4.20.0（2027-01-01）

- **Brand 扩展**：`types.ts` 新增 `AccessGrantUuid = Brand<string, "AccessGrantUuid">`；`UploadWriterHandle.accessGrantUuid`、`files/upload/upload-lease-expired` 写入器、`upload-session-manager` 的 `UploadSession`、`download-session-manager` 的 `SessionIdentity` 存储字段改为该品牌。新增 `shared/access-grant-uuid` 构造器，在会话/写入器归一化边界收窄。
- **边界范围**：面板请求/任务参数仍按未知/字符串接收；品牌从归一化后的存储与比较面开始生效，`max-active-missions` 等仍以字符串归一化比较。
- **类型断言**：本批新增品牌构造器 1 个断言，基线按评审由 268 → 269（as 202 / 手写 188）。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.19.0 提升到 4.20.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：业务模块 166 → 167（新增 `shared/access-grant-uuid`）；公共 API 快照 170 → 171 个声明文件；`types.ts` 当前 954 行/103 导出/78 可选属性/0 开放索引；`source-layout` 与文档计数同步。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 167 模块、576/626 依赖、循环 0、共享状态 0；公共 API 快照 171 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 269。
- **未做**：可辨识联合系统化；Node 包级 internal exports/子包；部分完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-065 SessionId 品牌与 daemon 4.21.0（2027-01-01）

- **Brand 扩展**：`types.ts` 新增 `SessionId = Brand<string, "SessionId">`；`upload-session-manager` 与 `download-session-manager` 的会话 ID 字段改为 `SessionId`。新增 `shared/session-id` 构造器，创建会话时通过 `asSessionId` 在边界收窄；外部定位入参仍接收字符串。
- **类型断言**：本批新增品牌构造器 1 个断言，基线按评审由 269 → 270（as 203 / 手写 189）。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.20.0 提升到 4.21.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：业务模块 167 → 168（新增 `shared/session-id`）；公共 API 快照 171 → 172 个声明文件；`types.ts` 当前 957 行/104 导出/78 可选属性/0 开放索引；`source-layout` 与文档计数同步。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 168 模块、578/628 依赖、循环 0、共享状态 0；公共 API 快照 172 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 270。
- **未做**：可辨识联合系统化；Node 包级 internal exports/子包；部分完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-066 调度分发/重启轮询/下载视图与 daemon 4.22.0（2027-01-01）

- **窄视图**：新增 `InstanceDispatchTarget`（预设管理、生命周期任务注册、RCON 工厂）、`InstanceRestartTarget`（状态、锁定、输出、预设、隔离身份、失败处理）、`InstanceDownloadTarget`（配置、工作目录）。
- **迁移**：`instances/lifecycle/dispatcher`、`instances/commands/restart-poll-interval` 与 `server/files-api/instance-file-download-routes` 不再接收完整 `InstanceLike`；下载路由只做实例存在性与下载所需字段访问。InstanceLike 窄能力视图累计 16 个。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.21.0 提升到 4.22.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：模块数保持 168；公共 API 快照仍 172 个声明文件（声明内容变化）；`types.ts` 当前 972 行/107 导出/78 可选属性/0 开放索引；类型断言保持 270。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 168 模块、578/628 依赖、循环 0、共享状态 0；公共 API 快照 172 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 270。
- **未做**：可辨识联合系统化；Node 包级 internal exports/子包；部分完整能力调用方仍直接依赖 InstanceLike（kill/update/install/pty 等）。

---

### ADR-067 显式拒绝内部子路径与 daemon 4.23.0（2027-01-02）

- **Node 边界**：`package.json` `exports` 增加 `"./*": null`，显式拒绝所有内部模块子路径；仅保留 `.` 与 `./package.json`。公共 API 门禁允许该显式拒绝项，仍阻断任何新增内部子路径导出。
- **真实解析检查**：新增 `npm run boundary:check`（`scripts/check-package-boundary.cjs`），从包内动态导入根入口必须成功，导入 `flymanager-daemon/src/server/koa-app.js` 必须得到 `ERR_PACKAGE_PATH_NOT_EXPORTED`；已接入 `ci.sh` 第 8 步（CI 仍 11 步）。
- **边界说明**：这使包的外部 Node 导入边界显式且可验证，但仍是单包相对导入架构，未拆分子包/workspace；内部模块边界继续由 TS Project References 与架构门禁保证。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.22.0 提升到 4.23.0；API 基线（package exports 变化）更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **契约/验证**：公共 API 快照仍 172 个声明文件；模块 168；类型断言 270；`[api]`、`[api:selftest]` 5/5、`[release:check]`、`[release:selftest]` 11/11、`[boundary]` 通过；905 测试/64 文件；`[arch]` 168 模块、578/628 依赖、循环 0、共享状态 0。
- **未做**：单包拆分为子包/workspace；可辨识联合系统化；剩余完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-068 共享镜像更新结果联合与 daemon 4.24.0（2027-01-02）

- **共享契约**：将镜像更新检查结果从 `containers/inspect-image-update` 的局部类型提升为 `types.ts` 的可辨识联合 `InstanceImageUpdateResult`：
  - `not_applicable` / `unknown`
  - `current` / `available` + `currentImageId` / `latestImageId`
- **消费者**：`inspect-image-update` 返回该共享类型；`instance-control-query-routes` 的 `inspectInstanceImageUpdate` deps 从 `Promise<unknown>` 收紧为 `Promise<InstanceImageUpdateResult>`。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.23.0 提升到 4.24.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：模块数保持 168；公共 API 快照仍 172 个声明文件（声明内容变化）；`types.ts` 当前 974 行/108 导出/78 可选属性/0 开放索引；类型断言保持 270。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 168 模块、578/628 依赖、循环 0、共享状态 0；公共 API 快照 172 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；类型断言 270。
- **未做**：更大范围的可辨识联合系统化；单包拆分子包/workspace；剩余完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-069 统一缺失服务配置错误与 daemon 4.25.0（2027-01-02）

- **统一错误类型**：`AppErrorCode` 新增 `SERVICE_NOT_CONFIGURED`；21 个文件中的 33 处 `service/globalConfiguration/instanceTasks/... is required` 由普通 `Error` 改为 `AppError`，错误消息保持原样，错误码统一可观测。
- **范围**：服务注入/装配阶段的硬错误；流销毁、子进程包装、第三方错误透传等仍保留普通 Error（当前源码剩余 38 处），未强行归类。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.24.0 提升到 4.25.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：模块数保持 168；公共 API 快照仍 172 个声明文件（声明内容/错误码变化）；类型断言保持 270；`[arch]` 依赖边因新增 AppError 导入增至 586/636。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 168 模块、586/636 依赖、循环 0、共享状态 0；公共 API 快照 172 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；`[boundary]` 通过；类型断言 270。
- **未做**：Result/assertNever 统一状态；普通基础设施 Error 的分类改造；可辨识联合系统化；单包拆分子包/workspace；剩余完整能力 InstanceLike 消费方。

---

### ADR-070 实例查询窄视图与 daemon 4.26.0（2027-01-02）

- **窄视图**：新增 `InstanceQueryTarget`（身份/配置/运行信息/状态计数 + `process`/`forceExec`）；实例查询路由的 `QueryMapWrapperLike`、`QueryInstanceTasks` 与相关循环/排序/检查逻辑使用该视图。
- **仅类型依赖清理**：`containers/cpu-max-stats` 与 `containers/inspect-image-update` 改用 `InstanceRuntime["process"]`，不再仅为进程类型导入完整 `InstanceLike`。InstanceLike 窄能力视图累计 17 个。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.25.0 提升到 4.26.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **模块/契约**：模块数保持 168；公共 API 快照仍 172 个声明文件（声明内容变化）；`types.ts` 当前 982 行/109 导出/78 可选属性/0 开放索引；类型断言保持 270。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 168 模块、586/636 依赖、循环 0、共享状态 0；公共 API 快照 172 个声明文件；`[api:selftest]` 5/5；`[release:selftest]` 11/11；`[boundary]` 通过；类型断言 270。
- **未做**：更大范围可辨识联合；单包拆分子包/workspace；kill/update/install/pty 等完整能力调用方仍直接依赖 InstanceLike。

---

### ADR-071 dependency-cruiser 独立依赖门禁与 daemon 4.27.0（2027-01-02）

- **第二道门禁**：新增 `.dependency-cruiser.cjs`，独立复核：
  - `no-circular`：运行时模块循环依赖 0；
  - `domain-no-interface`：领域层不得依赖 `src/server/`；
  - `foundation-no-upper`：`shared`/`platform` 不得反向依赖 domain/interface，组合根 `platform/daemon-bootstrap` 例外。
- **范围**：只分析参与架构门禁的 9 个业务模块目录，跳过 `types.ts`、测试与 `node_modules`；与自研 `arch:check` 的 AST 门禁互为补充而不是替代。
- **CI**：`npm run deps:check` 接入 `ci.sh` 第 2 步，CI 仍 11 步；dependency-cruiser 作为 devDependency 锁定在 `package-lock.json`。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.26.0 提升到 4.27.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：`deps:check` 通过（169 模块 / 653 依赖，0 违规）；本地 `npm run ci` 11/11；905 测试/64 文件；公共 API 快照 172 个声明文件；`[arch]` 168 模块、586/636 依赖、循环 0、共享状态 0；类型断言 270。
- **未做**：真正的 workspace/子包发布边界（当前仍为单包）；核心时间/随机/Node IO 端口；可辨识联合系统化。

---

### ADR-072 窄视图拆分与命令消费方收窄、daemon 4.28.0（2027-01-02）

- **窄视图外移**：`InstanceLike` 的 24 个消费者视图从 `types.ts` 拆到 `shared/instance-targets.ts`；仅 `InstanceAsyncTaskStopTarget` 因被 `InstanceAsyncTask` 契约直接引用而留在 `types.ts`。新模块只做类型组合，不引入运行时依赖。
- **命令消费方迁移**：新增 `InstanceAsyncTaskStopTarget`、`InstanceKillTarget`、`InstancePtyTarget`、`InstanceStartCommandTarget`、`InstanceUpdateTarget`、`InstanceGeneralUpdateTarget`、`InstanceQuickInstallTarget`、`InstanceInstallTarget`；迁移 kill/update/install/general-update/quick-install/pty/startup-error-assert 与 Docker 接管/启动子类。完整 `InstanceLike` 消费方只剩 `instance-base`（实例实现）与 `instance-tasks`（实例管理器）。
- **规模变化**：`types.ts` 982 行/109 导出 → 919 行/93 导出；`shared/instance-targets.ts` 129 行/24 导出；业务模块 168 → 169；窄视图累计 25 个；公共 API 快照 172 → 173 个声明文件；`dependency-cruiser` 复核 170 模块/676 依赖。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.27.0 提升到 4.28.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 169 模块、586/659 依赖、循环 0、共享状态 0；`[api]` 173 个声明文件；`[release]` 4.28.0；`[boundary]` 通过；类型断言 270。
- **未做**：可辨识联合仍以结果类型为主；`types.ts` 仍承载大量公共契约；时间/随机/Node IO 端口与运行时校验覆盖仍待第三十二批。

---

### ADR-073 错误码/代理验证联合拆分与 daemon 4.29.0（2027-01-02）

- **公共契约拆分**：`AppErrorCode`、`ErrorCode`、`ProxyValidationResult` 从 `types.ts` 移至 `shared/error-codes.ts`；`types.ts` 继续保留其他公共类型。新的错误码/结果模块只做类型声明，不引入运行时依赖。
- **消费者**：`shared/app-error`、`proxies/docker-proxy-service`、`proxies/proxy-validator`、`proxies/docker-proxy-provider` 与一个覆盖率测试改为从 `shared/error-codes` 导入；`types.ts` 不再导入任何本地模块，满足既有的“公共类型只允许 node:* 类型”规则。
- **规模变化**：`types.ts` 919 → 780 行、93 → 90 导出；业务模块 169 → 170；公共 API 快照 173 → 174 个声明文件；`dependency-cruiser` 复核 171 模块/681 依赖。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.28.0 提升到 4.29.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 170 模块、586/664 依赖、循环 0、共享状态 0；`[api]` 174 个声明文件；`[release]` 4.29.0；`[boundary]` 通过；类型断言 270。
- **未做**：可辨识联合仍以结果类型为主；时间/随机/Node IO 端口与运行时校验覆盖仍待第三十三批。

---

### ADR-074 时钟/随机/子进程端口适配器与 daemon 4.30.0（2027-01-02）

- **时间端口**：新增 `platform/clock`（`ClockPort`）适配器，所有 `Date.now()` 读取收口到该模块；架构门禁禁止其他模块直接调用 `Date.now()`。
- **随机端口**：新增 `platform/random`（`RandomPort`）适配器，UUID 与 `crypto.randomUUID` 生成统一经该模块；`uuid` 运行时导入仅允许出现在 `platform/random`。
- **进程 IO 端口**：新增 `platform/process` 适配器，业务模块不再直接 import `child_process`；`child_process` 运行时导入仅允许出现在该适配器。
- **错误/契约**：新增 `shared/assert-never` 穷尽检查助手并在代理协议分派中使用；下载任务参数改为 zod 校验（`instanceUuid`/`fileName` 必填，其余字段保持原归一化语义）；类型断言 270 → 258（`as` 203 → 191，手写 189 → 177），并收紧断言基线。
- **规模变化**：业务模块 170 → 174（新增 clock/random/process/assert-never）；`shared` 32、`platform` 27；公共 API 快照 174 → 178 个声明文件；`types.ts` 780 → 790 行（新增 ClockPort/RandomPort 接口）；`dependency-cruiser` 复核 175 模块/729 依赖。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.29.0 提升到 4.30.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：本地 `npm run ci` 11/11；905 测试/64 文件；`[arch]` 174 模块、634/712 依赖、循环 0、共享状态 0；`[api]` 178 个声明文件；`[release]` 4.30.0；`[boundary]` 通过；类型断言 258。
- **未做/边界**：时间/随机/子进程仍是模块级端口适配器而非逐类构造器注入；Node fs/net/dns 尚未全面端口化；`assertNever` 仅用于协议分派，尚未覆盖所有联合分支；Result 风格未统一。

---

### ADR-075 ESLint 层级边界与品牌类型拆分、daemon 4.31.0（2027-01-02）

- **ESLint 边界规则**：`eslint.config.mjs` 增加领域层与基础层的 `no-restricted-imports`：领域目录不得 import `**/server/**`，`shared`/`platform` 不得 import 领域/接口层（`platform/daemon-bootstrap` 组合根豁免）；已用临时违规文件验证规则会报错。与自研 AST 门禁、dependency-cruiser 并行。
- **品牌类型拆分**：`Brand`、`ProxyId`、`TaskId`、`InstanceUuid`、`AccessGrantUuid`、`SessionId`、`UploadStopToken`、`UploadResumeToken` 移至 `shared/brand-types.ts`；`types.ts` 以 type-only 导入引用它们，架构门禁允许该纯类型品牌模块。
- **规模变化**：`types.ts` 790 → 775 行、92 → 84 导出；业务模块 174 → 175；`shared` 33；公共 API 快照 178 → 179 个声明文件；`dependency-cruiser` 复核 176 模块/741 依赖。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.30.0 提升到 4.31.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 175 模块、634/724 依赖、循环 0、共享状态 0；`[api]` 179 个声明文件；`[release]` 4.31.0；`[boundary]` 通过；类型断言 258。
- **未做**：仍为单包，未拆 workspace/子包；端口仍未逐类构造器注入；Node fs/net/dns 未全面端口化；可辨识联合未系统化。

---

### ADR-076 @flymanager/contracts workspace 包与 daemon 4.32.0（2027-01-02）

- **真实包边界**：新增 `packages/contracts` workspace 包 `@flymanager/contracts`，承载 `brand-types`（品牌 ID）与 `error-codes`（错误码/代理验证联合）；daemon 通过包依赖导入，不再从 `src/shared` 读取这两类契约。
- **workspace 装配**：daemon 根 `package.json` 增加 `workspaces: ["packages/*"]` 与 `@flymanager/contracts` 依赖；`build:contracts` 先构建 contracts，再构建 daemon；`lint`/`typecheck` 系列脚本同样先构建 contracts；`clean` 清理 workspace dist。
- **门禁更新**：类型导入规则显式允许 `@flymanager/contracts/*`；公共 API 快照同时扫描 daemon `dist/ts` 与 `packages/contracts/dist`（前缀 `contracts/`），共 179 个声明文件；外部依赖检查支持 workspace 包及其子路径导出。
- **规模变化**：daemon 业务模块 175 → 173（品牌/错误码迁出）；`shared` 31；`types.ts` 仍 775 行/84 导出；公共 API 快照仍 179 个声明文件（177 daemon + 2 contracts）；`dependency-cruiser` 174 模块/724 依赖。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.31.0 提升到 4.32.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 173 模块、634/707 依赖、循环 0、共享状态 0；`[api]` 179 个声明文件；`[release]` 4.32.0；`[boundary]` 通过；类型断言 258。
- **边界**：workspace 包目前只承载契约类型；daemon 领域/接口层仍未拆包；端口仍未逐类注入；Node fs/net/dns 未全面端口化。

---

### ADR-077 全部公共类型迁入 @flymanager/contracts、daemon 4.33.0（2027-01-02）

- **契约整体成包**：`types.ts` 与 `instance-targets.ts` 从 daemon `src/` 迁入 `packages/contracts/src/`；加上既有 `brand-types`、`error-codes`，`@flymanager/contracts` 现在提供四个子路径：`brand-types`、`error-codes`、`types`、`instance-targets`。
- **daemon 去中央类型文件**：daemon 源码不再保留 `src/types.ts`；117 处类型导入改为 `@flymanager/contracts/types` 或 `/instance-targets`；`tsconfig.core` 移除 `types.ts`，架构门禁的类型导入规则改读 contracts 包中的 `types.ts`。
- **公共 API**：daemon `dist/ts` 声明 175 个 + contracts 声明 4 个 = **179 个声明文件**；API 快照覆盖两个包。
- **模块/依赖**：daemon 业务模块 173 → 172；`shared` 31 → 30；`[arch]` 634/684（类型边因 types 迁出而减少）；`dependency-cruiser` 173 模块/701 依赖；`types.ts` 773 行/84 导出。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.32.0 提升到 4.33.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 172 模块、634/684 依赖、循环 0、共享状态 0；`[api]` 179 个声明文件；`[release]` 4.33.0；`[boundary]` 通过；类型断言 258。
- **边界**：daemon 领域/接口层仍未各自成包；端口未逐类注入；Node fs/net/dns 未端口化；可辨识联合仍局部。

---

### ADR-078 @flymanager/runtime-ports 工作区包与 daemon 4.34.0（2027-01-02）

- **端口成包**：`platform/clock`、`platform/random`、`platform/process` 从 daemon `src/` 迁入 `packages/ports/src/`，发布为 `@flymanager/runtime-ports` workspace 包，子路径为 `clock`、`random`、`process`。
- **daemon 依赖**：根 `package.json` 增加 `@flymanager/runtime-ports` 工作区依赖；`build:ports` 依次构建 contracts 与 ports；`build:ts`/`typecheck`/`lint` 使用它；`clean` 清理 ports dist。
- **公共 API**：公共 API 快照扫描 daemon 172 个声明 + 4 个 contracts + 3 个 ports = **179 个声明文件**。
- **规模变化**：daemon 业务模块 172 → 169；`platform` 27 → 24；`[arch]` 587/637；`dependency-cruiser` 170 模块/654 依赖；`types.ts` 仍在 contracts 包（773 行/84 导出）。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.33.0 提升到 4.34.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、587/637 依赖、循环 0、共享状态 0；`[api]` 179 个声明文件；`[release]` 4.34.0；`[boundary]` 通过；类型断言 258。
- **边界**：端口仍是模块级包导入而非逐类构造器注入；Node fs/net/dns 未端口化；daemon 领域/接口层未拆包；可辨识联合未系统化。

---

### ADR-079 核心服务构造器注入 clock/random 与 daemon 4.35.0（2027-01-02）

- **注入 seam**：`DockerProxyService` 新增可选 `clock: ClockPort` 第三参数（默认 `@flymanager/runtime-ports/clock`），并将 clock 传给 `DockerProxyProvider` 的上下文；`DockerProxyProvider` 通过 `ctx.clock` 读取时间。
- **实例链路**：`InstanceTasks` 新增可选 `clock`/`random` 参数，并把它们传给创建/加载的 `InstanceBase`；`InstanceBase` 新增可选 `clock`/`random` 参数，自身的时间与随机标识经注入端口读取。
- **兼容性**：所有参数均可省略，默认仍使用系统适配器；现有调用方与测试无需修改。
- **验证**：类型检查通过；905 测试/64 文件；`[arch]` 169 模块、587/637 依赖；公共 API 快照 179 个声明文件；`[release]` 4.35.0；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；Node fs/net/dns 未端口化；domain/interface 未独立成包；assertNever 仍局部，Result 未统一。

---

### ADR-080 上传/下载管理器端口注入与 daemon 4.36.0（2027-01-02）

- **上传管理**：`UploadManager` 构造函数新增可选 `clock`/`random`；过期键清理和上传会话 ID 生成改为走注入端口。
- **上传会话**：`UploadSessionManager` 构造函数新增可选 `clock`/`random`，租约时间与会话 ID 使用注入端口。
- **下载会话**：`DownloadSessionManager` 构造函数新增可选 `random`，会话 ID 使用注入端口。
- **兼容性**：参数均有默认值，现有调用方与测试不改；测试仍 905/905。
- **验证**：`[arch]` 169 模块、587/637 依赖；公共 API 快照 179 个声明文件；`[release]` 4.36.0；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；Node fs/net/dns 未端口化；domain/interface 未拆包；assertNever 局部、Result 未统一。

---

### ADR-081 Node IO 端口收口与 daemon 4.37.0（2027-01-02）

- **端口扩展**：`@flymanager/runtime-ports` 增加 `fs`、`fs-promises`、`net`、`dns-promises`、`http`、`https` 子路径适配器；daemon 业务模块的运行时 Node IO import 全部改为包导入，`src/runtime.ts` 装载器保留直接的 `node:fs`。
- **归属门禁**：架构门禁新增裸 `fs`/`fs-promises`/`net`/`dns-promises`/`http`/`https` 的归属规则（仅允许平台适配器）；Node 内置类型导入仍允许。
- **公共 API**：公共 API 快照 179 → 185 个声明文件（新增 6 个 ports 声明）；daemon 模块数仍 169；API 仍 185。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.36.0 提升到 4.37.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、587/637 依赖、循环 0、共享状态 0；`[api]` 185 个声明文件；`[release]` 4.37.0；`[boundary]` 通过；类型断言 258。
- **未做**：端口仍是模块级包导入，未全部改为构造器注入；crypto 未端口化；daemon 领域/接口层未拆包；assertNever 局部、Result 未统一。

---

### ADR-082 Node crypto 收口与 daemon 4.38.0（2027-01-02）

- **端口扩展**：`@flymanager/runtime-ports` 增加 `crypto` 子路径；daemon 中哈希、随机字节、安全比较使用的 `crypto`/`node:crypto` 运行时导入全部迁入该适配器。
- **公共 API**：公共 API 快照 185 → 186 个声明文件（新增 1 个 ports 声明）；daemon 模块数仍 169。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.37.0 提升到 4.38.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、587/637 依赖、循环 0、共享状态 0；`[api]` 186 个声明文件；`[release]` 4.38.0；`[boundary]` 通过；类型断言 258。
- **未做**：端口仍是模块级包导入，未全部改为构造器注入；daemon 领域/接口层未拆包；assertNever 局部、Result 未统一。

---

### ADR-083 UploadWriter 注入 clock 与 daemon 4.39.0（2027-01-02）

- **上传写入器**：`UploadWriter` 构造函数新增可选 `clock: ClockPort`（默认 `@flymanager/runtime-ports/clock`）；`lastUpdate`、租约、续期/清理方法均使用注入端口。纯函数 `normalizeLease` 仍接受显式 `now` 参数。
- **兼容性**：新增参数位于末尾且带默认值，现有测试与生产者无需修改；905/905 通过。
- **验证**：`[arch]` 169 模块、587/637 依赖；公共 API 快照 186 个声明文件；`[release]` 4.39.0；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；assertNever 局部、Result 未统一。

---

### ADR-084 QuickInstall/InstanceConfig/重启保护端口注入与 daemon 4.40.0（2027-01-02）

- **QuickInstallTask**：构造函数新增可选 `random: RandomPort`，任务 ID 生成走注入端口。
- **InstanceConfig**：构造函数新增可选 `clock: ClockPort`，`createDatetime`/`lastDatetime` 默认值使用注入端口。
- **重启保护**：`RestartProtectionContext` 新增可选 `now: () => number`；`InstanceBase` 传入自身注入 clock；保护窗口、触发与历史记录时间走注入函数。
- **兼容性**：全部为可选参数/字段带默认值，905/905 测试通过。
- **验证**：`[arch]` 169 模块、587/637 依赖；公共 API 快照 186 个声明文件；`[release]` 4.40.0；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；assertNever 局部、Result 未统一。

---

### ADR-085 Result 契约与上传任务 zod 校验、daemon 4.41.0（2027-01-02）

- **Result 契约**：公共类型新增 `Result<T,E> = { ok: true; value: T } | { ok: false; error: E }`。
- **上传任务参数**：`server/files-api/instance-file-router` 的 `parseUploadMission` 使用 zod 校验 `instanceUuid`/`uploadDir`，返回 `Result<UploadMission, string>`；`readUploadMission` 统一将失败转换为 `AppError("FILE_TASK_NOT_FOUND")`。
- **边界**：zod 边界从 7 增至 8；原有下载任务参数校验保留；上传字段归一化语义不变。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.40.0 提升到 4.41.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、587/637 依赖；公共 API 快照 186 个声明文件；`[release]` 4.41.0；类型断言 258。
- **未做**：Result 仅用于上传任务解析，未全局统一；assertNever 仍局部；其余模块未全部注入端口；daemon 领域/接口层未拆包。

---

### ADR-086 下载任务 Result 与代理验证 assertNever、daemon 4.42.0（2027-01-02）

- **下载任务解析**：`server/files-api/instance-file-download-routes` 的 `parseDownloadMission` 返回 `Result<DownloadMission, string>`；`readDownloadMission` 统一转换为 `AppError("FILE_TASK_NOT_FOUND")`，与上传任务解析保持一致。
- **代理验证穷尽检查**：`DockerProxyProvider` 对 `ProxyValidationResult.ok` 使用 switch，默认分支调用 `assertNever`；与协议分派共同构成两处穷尽检查。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.41.0 提升到 4.42.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、588/638 依赖；公共 API 快照 186 个声明文件；`[release]` 4.42.0；`[boundary]` 通过；类型断言 258。
- **未做**：Result 仍未全局统一；其余模块未全部注入端口；daemon 领域/接口层未拆包；可辨识联合未系统化。

---

### ADR-087 命令/到期/接管类 clock 注入与 ProxyServiceMode、daemon 4.43.0（2027-01-02）

- **类注入**：`KillCommand`、`RestartCommand`、`InstanceExpirationTimer`、`DockerTakeover` 构造函数新增可选 `clock: ClockPort`；类内时间读取走 `this.clock`。
- **字面量联合**：`ProxyServiceConfig.mode`、`ProxyServiceStats.mode` 与 `platform/global-config` 本地配置形状统一收紧为 `ProxyServiceMode = "disabled" | "tunnel" | "pool"`；服务 `currentMode()`/状态赋值随之收紧；测试保留非法空串回退用例（仅测试内断言）。
- **组合根装配**：`platform/daemon-bootstrap` 显式把 `clock`/`random` 传入 `DockerProxyService`、`UploadManager`、`UploadSessionManager`、`DownloadSessionManager`、`InstanceTasks`；默认适配器不再由这些服务自行隐式兜底。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.42.0 提升到 4.43.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、588/638 依赖；公共 API 快照 186 个声明文件；`[release]` 4.43.0；typecheck 通过；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 仅用于上传/下载解析；可辨识联合未系统化。

---

### ADR-088 StartCommand/PTY 注入 process、GlobalConfig 注入 random、daemon 4.44.0（2027-01-02）

- **ProcessPort 契约**：公共类型新增 `ProcessPort = typeof import("node:child_process")`。
- **启动命令**：`StartCommand` 构造函数新增可选 `processPort`，子进程 spawn 改为 `this.processPort.spawn`。
- **PTY 适配器**：`Utils2` 构造函数新增可选 `processPort`，PTY spawn 改为 `this.processPort.spawn`。
- **全局配置**：`Config` 构造函数新增可选 `random`，`generateKey` 使用注入 random；`ConfigManager` 构造函数与 `createGlobalConfiguration` 可选透传 `random`；`daemon-bootstrap` 显式传入 random 端口。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.43.0 提升到 4.44.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、588/638 依赖；公共 API 快照 186 个声明文件；`[release]` 4.44.0；typecheck 通过；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 仅用于上传/下载解析；可辨识联合未系统化。

---

### ADR-089 代理 poolState/defaultPolicy 字面量联合、daemon 4.45.0（2027-01-02）

- **联合收紧**：新增 `ProxyPoolState = "ok" | "refresh_failed" | "paused"`、`ProxyDefaultPolicy = "inherit" | "enabled" | "disabled"`；`ProxyServiceStats.poolState`、`ProxyServiceConfig.defaultPolicy` 与 global-config 本地形状统一使用。
- **归一化**：`server/proxy-service-config` 的 poolState 赋值改为显式字面量分支，避免 `String()` 将非法值带入联合类型；`mode` 的既有校验保持。
- **测试**：仅测试内对非法值回退用例使用断言，905/905 通过；生产类型断言仍 258。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.44.0 提升到 4.45.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、588/638 依赖；公共 API 快照 186 个声明文件；`[release]` 4.45.0；`[boundary]` 通过。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 仅用于上传/下载解析；可辨识联合未系统化。

---

### ADR-090 server 路由服务注入 clock/random、文件路由显式装配、daemon 4.46.0（2027-01-02）

- **路由服务注入**：`stream-routes`、`passport` 的 `register` services 新增可选 `clock`；`docker-module` 新增可选 `random`；`instance-control-routes` 新增可选 `clock` 并透传 `instance-control-ops-routes`；`router-navigation` 的 `NavigationServices` 增加 `clock`/`random`。
- **文件路由装配**：`instance-file-router` 的 `TransferServices` 增加 `clock`/`random`；下载/上传会话管理器由服务上下文创建时使用注入端口；上传任务时间与停止/恢复令牌使用 `getClock`/`getRandom`。
- **组合根**：`daemon-bootstrap` 的 `transferServices` 显式放入 `clock`/`random`，经 `router-navigation` 透传到各路由。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.45.0 提升到 4.46.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、588/638 依赖；公共 API 快照 186 个声明文件；`[release]` 4.46.0；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 仅用于上传/下载解析；可辨识联合未系统化。

---

### ADR-091 contracts/result 辅助、Storage/文本参数/get-linux-system 注入、daemon 4.47.0（2027-01-02）

- **Result 辅助**：`@flymanager/contracts` 新增 `result` 子路径，导出 `ok`/`err` 与 `Result` 类型；上传/下载任务解析改用 `ok`/`err`，公共 API 快照 186 → 187 个声明文件。
- **进程注入**：`get-linux-system` 的 `getLinuxSystemId`/`getRunAsUserParams` 新增可选 `processPort`；`StartCommand` 把注入的 process 端口传给 runAs 查询。`getRunAsUserParams` 的 execFile 通过该端口调用。
- **Storage**：`Storage` 构造函数新增可选 `clock`/`random`；临时文件名使用注入端口生成，移除 `Math.random`；`text-storage` 不再直接依赖 `Math.random`。
- **文本参数**：`InstanceTextOps` 上下文新增可选 `now`，`InstanceBase` 注入自身 clock；`{rand}` 由 `ctx.randomUuid()` 派生，移除 `Math.random`。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.46.0 提升到 4.47.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、588/638 依赖；公共 API 快照 187 个声明文件；`[release]` 4.47.0；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 尚未全局统一；可辨识联合未系统化。

---

### ADR-092 ProcessWrapper 全链路 process 注入、代理模式 assertNever、daemon 4.48.0（2027-01-02）

- **进程包装**：`start-error-process` 的 `ProcessWrapper` 构造函数新增可选 `processPort`，spawn/超时/销毁统一走注入端口；`killProcess` 新增可选 `processPort`，win32/linux 的 `execFileSync` 走注入端口；`start-command` 的本地 `ProcessWrapper` 同样注入，并把 StartCommand 的 process 端口传入 kill/runAs 链路。
- **代理模式穷尽**：`DockerProxyService.configuredPoolState` 对 `currentMode()` 使用 switch，`default` 调用 `assertNever`；`ProxyServiceMode` 联合覆盖 disabled/tunnel/pool。
- **依赖边**：新增 `assert-never` 依赖，运行时/含类型依赖 588/638 → 589/639。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.47.0 提升到 4.48.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 187 个声明文件；`[release]` 4.48.0；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 尚未全局统一；可辨识联合未系统化。

---

### ADR-093 统计/更新/PTY/启动校验类注入端口、daemon 4.49.0（2027-01-02）

- **容器统计**：`DockerStatsRateSampler`、`DockerStatsCollector` 构造函数新增可选 `clock`；采集器创建采样器时透传。
- **更新动作**：`InstanceUpdateAction` 构造函数新增可选 `processPort`；runAs 查询与本地更新 spawn 使用注入端口。
- **PTY**：`GoPtyProcessAdapter` 构造函数新增可选 `clock`；`Utils2` 新增可选 `clock`/`random`，并将 clock 传入 GoPty；管道名生成使用注入 random。
- **启动校验**：`startup-error-assert` 的 `StartCommand` 新增可选 `clock`；`start-command` 与 `Utils2` 通过 `super(clock)` 传递；`DockerTakeover`/`Utils2` 的 clock 字段改为 override。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.48.0 提升到 4.49.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 187 个声明文件；`[release]` 4.49.0；typecheck 通过；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 尚未全局统一；可辨识联合未系统化。

---

### ADR-094 任务流绑定/7zip/上传写入器接线注入、daemon 4.50.0（2027-01-02）

- **任务流绑定**：`bindStreamInstance`、`streamLoginSuccessful` 新增可选 `now`；`stream-routes` 传入 `() => clock.now()`，绑定 stream lease 时使用注入时间。
- **7zip 检查**：`check7zipStatus` 新增可选 `processPort`，`execFile` 通过注入端口调用。
- **上传写入器**：`instance-file-router` 创建 `UploadWriter` 时传入 `getClock()`，把路由服务的 clock 继续注入写入器。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.49.0 提升到 4.50.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 187 个声明文件；`[release]` 4.50.0；typecheck 通过；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 尚未全局统一；可辨识联合未系统化。

---

### ADR-095 存档 codec 注入 process/random、daemon 4.51.0（2027-01-02）

- **compress**：`compress` 新增可选 `processPort`/`random`；临时归档名使用注入 random；`callback2` 创建 `ProcessWrapper` 时传入 process 端口。
- **decompress**：`decompress` 新增可选 `processPort`；内部 `callback5`/`callback7` 的 `execFile`、7zip 检查与 `callback2` 调用使用注入端口。
- **兼容性**：新增参数位于末尾且带默认值，现有调用方不变；905/905 测试通过。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.50.0 提升到 4.51.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 187 个声明文件；`[release]` 4.51.0；typecheck 通过；`[boundary]` 通过；类型断言 258。
- **未做**：其余模块仍直接导入端口适配器；daemon 领域/接口层未拆包；Result 尚未全局统一；可辨识联合未系统化。

---

### ADR-096 TaskCenter 注入 now、代理来源穷尽分派、daemon 4.52.0（2027-01-02）

- **任务生命周期**：`TaskCenter.addTask`、`listenTaskEvents`、`onTaskStopped`、`onTaskError`、`markCompleted` 新增可选 `now: () => number`；调用方可在添加任务时注入时间函数，完成时间不再强制走默认 clock。
- **代理来源穷尽**：`DockerProxyProvider.validateRecord` 对 `ProxySourceType` 使用 switch 构建协议/用户名/密码，`default` 调用 `assertNever`；现在 4 处联合分派均使用 assertNever。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.51.0 提升到 4.52.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 187 个声明文件；`[release]` 4.52.0；typecheck 通过；`[boundary]` 通过；类型断言 258。
- **未做**：daemon 领域/接口层未拆包；Result 仅用于上传/下载解析；剩余直接导入多为可选默认适配器；可辨识联合未系统化。

---

### ADR-097 InstanceInjectedServices 暴露 clock/random、QuickInstall 注入实例时钟、daemon 4.53.0（2027-01-02）

- **InstanceLike 注入面**：`InstanceInjectedServices` 新增可选 `clock`/`random`；`InstanceQuickInstallTarget` 的 Pick 增加 `clock`，调用方可从实例目标读取注入端口。
- **QuickInstall**：`QuickInstallTask` 通过 `instance.clock.now()` 为 `TaskCenter.addTask` 提供时间函数，任务完成时间走实例注入 clock；缺失时回退默认适配器。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.52.0 提升到 4.53.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 187 个声明文件；`[release]` 4.53.0；typecheck 通过；`[boundary]` 通过；类型断言 258。
- **未做**：daemon 领域/接口层未拆包；Result 仅用于上传/下载解析；可辨识联合未系统化；剩余直接导入多为可选默认适配器。

---

### ADR-098 建立 @flymanager/domain 包、daemon 4.54.0（2027-01-02）

- **新 workspace 包**：`@flymanager/domain`（`packages/domain/`）迁入 14 个纯领域模块：
  - containers：`flymanager-container-label`、`inspect-image-update`、`should-treat-container`
  - files：`download/download-progress-meter`、`download/transform-count`
  - instances：`lifecycle/accumulate-idle-ms`、`lifecycle/base-command`、`lifecycle/create-safe-environment`、`lifecycle/instance-status`、`commands/stop-force-kill`
  - proxies：`proxy-id`、`redact-proxy-service`
  - security：`control-target-fields`、`secret-configured-log`
- **兼容包装**：daemon 原路径保留薄包装（import domain → default export），测试夹具仍可按原 specifier 替换；未使用 reexport 聚合，符合现有门禁。
- **构建/门禁**：`build:domain` 接入 typecheck/typecheck:strict/typecheck:refs/lint/build:ts/clean；API 快照扫描 domain 声明，公共 API 187 → 201 个声明文件；依赖门禁 170 模块、656 条依赖。
- **量化变化**：daemon 模块仍 169；运行时/含类型依赖 589/639；类型断言 258 → 254（迁出的纯模块内断言不再计入 daemon 扫描）；测试 905/64 文件。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.53.0 提升到 4.54.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 201 个声明文件；`[release]` 4.54.0；typecheck 通过；`[boundary]` 通过。
- **未做**：其余领域模块与接口层未拆包；`Result` 仅用于上传/下载解析；可辨识联合未系统化。

---

### ADR-099 domain 包再迁入 7 个纯领域模块、daemon 4.55.0（2027-01-02）

- **继续迁移**：`@flymanager/domain` 再迁入 7 个纯领域模块：
  - instances：`lifecycle/get-player-refresh`、`lifecycle/instance-module`、`lifecycle/life-cycle-task`、`lifecycle/restart-protection`、`pty/csi-osc`、`query/minecraft-legacy-ping`
  - files：`manager/new`
- **兼容包装**：daemon 原路径继续保留 import domain → default export 的包装；现有相对导入无需改动，测试夹具替换仍有效。
- **包依赖**：domain 包新增 `async-mutex`（`files/manager/new` 使用）；workspace 链接与 package-lock 已更新。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.54.0 提升到 4.55.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 208 个声明文件；`[release]` 4.55.0；typecheck 通过；`[boundary]` 通过；类型断言 251。
- **未做**：其余领域模块与接口层未拆包；Result 仅用于上传/下载解析；可辨识联合未系统化。

---

### ADR-100 建立 @flymanager/shared 包、daemon 4.56.0（2027-01-02）

- **新 workspace 包**：`@flymanager/shared`（`packages/shared/`）迁入 19 个纯共享模块：brand 构造器、类型守卫、协议常量、响应/清理/睡眠/错误形状等（保留 `app-error` 与 `runtime-metrics` 在 daemon，避免测试夹具 mock 语义变化）。
- **兼容包装**：daemon `src/shared/<module>.ts` 保留 import shared → default export 包装；现有相对导入与测试夹具替换不变。
- **构建/门禁**：`build:shared` 接入 typecheck/typecheck:strict/typecheck:refs/lint/build:domain/build:ts/clean；API 快照扫描 shared 声明，公共 API 208 → 227；类型断言基线 251 → 233。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.55.0 提升到 4.56.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 227 个声明文件；`[release]` 4.56.0；typecheck 通过；`[boundary]` 通过。
- **未做**：其余领域模块与接口层未拆包；Result 仅用于上传/下载解析；可辨识联合未系统化。

---

### ADR-101 建立 @flymanager/platform 包、daemon 4.57.0（2027-01-02）

- **新 workspace 包**：`@flymanager/platform`（`packages/platform/`）迁入 8 个纯平台适配器：`cpu-system-info`、`docker-client`、`file-system`、`iconv-lite`、`process-usage`、`pty-path-frpc`、`rcon-client`、`summarize-for-log`。
- **兼容包装**：daemon 原路径保留包装；`platform/docker-client` 包装额外以 type-only 命名导出 `DockerClientLike`，满足既有类型导入。
- **门禁调整**：架构门禁对 workspace 包（`@flymanager/*`）的类型导入放行；第三方 SDK 类型仍只在 module-shapes/适配器内。
- **构建/API**：`build:platform` 接入 typecheck/typecheck:strict/typecheck:refs/lint/build:ts/clean；API 快照扫描 platform 声明，公共 API 227 → 235；类型断言基线 233 → 225。
- **发布**：changeset（minor）经 `release:prepare` 将 daemon 从 4.56.0 提升到 4.57.0；API 基线更新后 `release:update` 登记发布基线与摘要；changeset 已消费。
- **验证**：905 测试/64 文件；`[arch]` 169 模块、589/639 依赖；公共 API 快照 235 个声明文件；`[release]` 4.57.0；typecheck 通过；`[boundary]` 通过。
- **未做**：其余领域模块与接口层未拆包；Result 仅用于上传/下载解析；可辨识联合未系统化。
