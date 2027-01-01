#!/usr/bin/env bash
# daemon 本地/CI 流水线（无需 GitHub Actions）
# 用法：bash ci.sh  或  npm run ci
set -euo pipefail
cd "$(dirname "$0")"
# 独立仓库以包根为运行时工作目录（上游发行版默认是 <app>/daemon）。
export FLYMANAGER_CWD="${FLYMANAGER_CWD:-$(pwd)}"

step() { printf "\n\033[1m[ci] %s\033[0m\n" "$*"; }

step "1/11 ESLint（type-aware，含 no-unsafe-*，无 bulk suppressions）"
npm run lint

step "2/11 架构门禁（ESM 依赖图/模块边界/依赖方向/适配器归属/循环与共享状态基线 + 门禁自测）"
npm run arch:check
npm run arch:selftest

step "3/11 禁用 any 口径 + 类型断言基线 + 空 catch 审计（typed require 迁移后全仓不再保留显式 any）"
ANY_RE='(:[[:space:]]*any([^A-Za-z0-9_]|$)|=>[[:space:]]*any([^A-Za-z0-9_]|$)|as[[:space:]]+any([^A-Za-z0-9_]|$)|<any>|any\[\])'
if grep -rnE "$ANY_RE" src --include='*.ts' --exclude-dir=tests; then
  echo "[ci] FAIL: 业务代码出现显式 any（typed require 迁移后全仓禁止 any；见 ADR-022）" >&2
  exit 1
fi
node scripts/check-casts.cjs
node scripts/check-empty-catch.cjs

step "4/11 Prettier 格式检查"
npm run format:check

step "5/11 tsc 类型检查（--noEmit）+ Project References（core → domain → interface → bootstrap/runtime/tests）"
npm run typecheck
npm run typecheck:refs

step "6/11 tsc 严格类型检查（含 noUncheckedSideEffectImports/allowUnreachableCode 等）"
npm run typecheck:strict

step "7/11 构建 TS + 单元测试 + 覆盖率门禁（vitest + nyc）+ 运行时公共契约形状"
npm run test:coverage

step "8/11 公共 API 契约快照（dist/ts 声明文件 + package exports）、发布版本闸门与门禁自测"
npm run api:check
npm run api:selftest
npm run release:check
npm run release:selftest
npm run boundary:check

step "9/11 构建 webpack 产物 + smoke"
npm run build:webpack
node dist/daemon.webpack.cjs --entry=shared/protocol-version-min

step "10/11 smoke：TS 运行时加载入口模块（不监听端口）"
node dist/ts/runtime.js --entry=shared/protocol-version-min

step "11/11 负例：不存在的 entry 必须失败"
if node dist/ts/runtime.js --entry=no-such-module >/dev/null 2>&1; then
  echo "[ci] FAIL: 不存在的 entry 竟然成功" >&2
  exit 1
fi

printf "\n\033[32m[ci] OK —— 全部通过\033[0m\n"
