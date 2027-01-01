# FlyManager Daemon

FlyManager 的守护进程（daemon）独立开源仓库。它是基于 Node.js 24 与 TypeScript 7（原生 ESM）的游戏服务器实例管理守护进程，负责实例生命周期、文件传输、容器/代理、调度、安全与运行时契约。

本仓库只包含 daemon 部分；Web 面板（`web/`）、部署脚本与发行打包不在本仓库内。

## 仓库内容

- `src/`：daemon 源码（shared / platform / server / files / instances / containers / proxies / scheduling / security）。
- `src/tests/`：单元测试、架构与契约测试、E2E 测试源码。
- `architecture/`：公共 API、发布版本、类型断言、循环依赖、共享状态等门禁基线。
- `scripts/`：架构门禁、公共 API 快照、发布版本闸门、changeset、包边界检查等脚本。
- `ARCHITECTURE.md`：架构契约、ADR 与门禁说明。
- `ci.sh`：本地与 CI 共用的 11 步质量流水线。

## 环境

- Node.js **24.x**（与上游部署要求一致）。
- npm。

## 开发与验证

```bash
npm ci
npm run build:ts
npm run typecheck

# 全部单元测试
npm test

# 全量门禁：ESLint、架构、类型、测试与覆盖率、公共 API、发布闸门、构建与 smoke
npm run ci
```

`npm run ci` 不需要本地 `lib/` 原生工具；但真正启动 daemon 运行时需要它们，见下文。

## 原生辅助工具

`lib/` 目录中的平台原生二进制（`7z_*`、`file_zip_*`、`pty_*`，覆盖 linux/linux-arm64/android-arm64）用于压缩包、ZIP 读取与 PTY 能力。它们是平台相关的预编译工具，**不包含在本开源仓库中**，请依据各自来源与许可证单独获取，并放置到 `lib/`，或按部署环境提供兼容实现。

仓库保留 `lib/README.md` 作为说明；`.gitignore` 忽略 `lib/` 下的二进制，避免误提交。

## 运行入口与契约

- 运行时入口：编译后的 `dist/ts/runtime.js`。
- 包只暴露根入口（`.`）与 `./package.json`；`package.json` 的 `./*: null` 明确拒绝内部子路径深导入。
- 公共类型、带品牌类型的 ID、错误码与实例窄能力视图集中定义在 `src/types.ts`；公共声明由 `architecture/public-api.baseline.json` 快照与版本闸门保护。
- 发布流程由 changeset 驱动：`npm run changeset` → `npm run release:prepare` → `npm run release:update`。
- 架构设计、依赖方向、门禁基线与 ADR 见 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 许可证

本仓库代码采用 Apache License 2.0，见 [LICENSE](LICENSE)。

`lib/` 中未包含的第三方原生工具保留其各自许可证；将其引入本仓库或发行前，请自行确认相应许可与再分发要求。
