/**
 * 实例文本参数与终端关键字输出（从 `instances/lifecycle/instance-base` 抽出）。
 *
 * 通过上下文注入实例状态读取、随机 UUID、SteamCMD 路径与全局配置读取方法，
 * 保持原占位符替换顺序、关键字匹配/冷却逻辑与错误行为不变。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { InstanceConfig, TerminalKeywordTrigger } from "@flymanager/contracts/types";

interface InstanceTextOpsContext {
  absoluteCwdPath(): string;
  randomUuid(): string;
  getInstanceUuid(): string;
  getConfig(): InstanceConfig;
  getSteamCmdPath(): string;
  getPortAssignInterval(): number;
  getTerminalKeywordTriggers(): { enabled: boolean; rules: unknown[] } | undefined;
  getKeywordTriggerLastHit(): Map<string, number>;
}

import __fly_dep_0 from "../../shared/type-guards.js";
let __fly_exp_0;
{
  const asRecord = __fly_dep_0.asRecord;

  const v0331m = "\x1b[0;33;1m";
  const v033m = "\x1b[0;33m";
  const v0m = "\x1b[0m";
  const matchModes = new Set(["contains", "equals", "regex"]);
  class InstanceTextOps {
    ctx: InstanceTextOpsContext;
    constructor(ctx: InstanceTextOpsContext) {
      this.ctx = ctx;
    }
    parseTextParams(value: string): string {
      if (typeof value != "string") {
        return "";
      }
      const result = value
        .replace(/\{mcsm_workspace\}/gim, this.ctx.absoluteCwdPath())
        .replace(/\{mcsm_cwd\}/gim, this.ctx.absoluteCwdPath())
        .replace(/\{mcsm_uuid\}/gim, this.ctx.getInstanceUuid())
        .replace(/\{mcsm_random\}/gim, this.ctx.randomUuid())
        .replace(/\{mcsm_run_as\}/gim, this.ctx.getConfig().runAs)
        .replace(/\{mcsm_steamcmd\}/gim, this.ctx.getSteamCmdPath())
        .replace(/\{mcsm_instance_id\}/gim, this.ctx.getInstanceUuid())
        .replace(/\{mcsm_instance_name\}/gim, this.ctx.getConfig().nickname)
        .replace(/\{mcsm_instance_base_port\}/gim, String(this.ctx.getConfig().basePort))
        .replace(/\{rand\}/gim, () => {
          let text = "";
          for (let count = 0; count < 8; count++) {
            text += "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789".charAt(
              Math.floor(Math.random() * 62)
            );
          }
          return text;
        });
      const arrayCollection = Array.from(
        {
          length: this.ctx.getPortAssignInterval() || 1,
        },
        (_value, index) => index + 1
      );
      const basePort = Number(this.ctx.getConfig().basePort);
      let parsed = result;
      arrayCollection.forEach((item) => {
        const text = "\\{mcsm_port" + item + "\\}";
        const port = String(basePort + item);
        parsed = parsed.replace(new RegExp(text, "gim"), port);
      });
      return parsed;
    }
    getCrlfValue() {
      if (this.ctx.getConfig().crlf === 2) {
        return "\r\n";
      } else {
        return "\n";
      }
    }
    buildKeywordTriggerOutput(text: string): string {
      const terminalKeywordTriggers = this.ctx.getTerminalKeywordTriggers();
      if (!terminalKeywordTriggers?.enabled) {
        return "";
      }
      const rules = terminalKeywordTriggers.rules;
      const items = Array.isArray(rules)
        ? rules
            .map((item: unknown) =>
              (function (rule: Record<string, unknown>) {
                if (!rule || typeof rule != "object") {
                  return null;
                }
                const keyword = String(rule.keyword ?? "")
                  .trim()
                  .slice(0, 160);
                const message = String(rule.message ?? "")
                  .trim()
                  .slice(0, 1000);
                if (!keyword || !message) {
                  return null;
                }
                const matchMode = matchModes.has(String(rule.matchMode)) ? String(rule.matchMode) : "contains";
                if (matchMode === "regex") {
                  try {
                    new RegExp(keyword);
                  } catch (err) {
                    void err;
                    return null;
                  }
                }
                const cooldown = Number(rule.cooldownSeconds);
                const cooldownSeconds =
                  Number.isFinite(cooldown) && cooldown >= 0 ? Math.min(3600, Math.floor(cooldown)) : 30;
                return {
                  keyword: keyword,
                  message: message,
                  enabled: rule.enabled !== false,
                  matchMode: matchMode,
                  caseSensitive: Boolean(rule.caseSensitive),
                  cooldownSeconds: cooldownSeconds,
                };
              })(asRecord(item))
            )
            .filter((item): item is TerminalKeywordTrigger => Boolean(item))
            .slice(0, 20)
        : [];
      if (!items.length || !text) {
        return "";
      }
      const stripped = (function (value) {
        return value.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
      })(text);
      const timestamp = __fly_clock_0.now();
      const outputs: string[] = [];
      const keywordTriggerLastHit = this.ctx.getKeywordTriggerLastHit();
      items.forEach((item: TerminalKeywordTrigger, index) => {
        if (item.enabled === false) {
          return;
        }
        if (
          !(function (trigger: TerminalKeywordTrigger, pattern: string) {
            const matchMode = trigger.matchMode || "contains";
            const keyword = trigger.keyword || "";
            if (!keyword) {
              return false;
            }
            if (matchMode === "regex") {
              try {
                return new RegExp(keyword, trigger.caseSensitive ? "" : "i").test(pattern);
              } catch (err) {
                void err;
                return false;
              }
            }
            const lowerText = trigger.caseSensitive ? pattern : pattern.toLowerCase();
            const lowerKeyword = trigger.caseSensitive ? keyword : keyword.toLowerCase();
            if (matchMode === "equals") {
              return lowerText
                .split(/\r?\n/g)
                .map((line) => line.trim())
                .some((line) => line === lowerKeyword);
            } else {
              return new RegExp(
                (function (value) {
                  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                })(lowerKeyword)
              ).test(lowerText);
            }
          })(item, stripped)
        ) {
          return;
        }
        const hitKey = [index, item.matchMode || "contains", item.caseSensitive ? "1" : "0", item.keyword].join(":");
        const cooldownMs = Math.max(0, Number(item.cooldownSeconds ?? 30)) * 1000;
        const lastHit = keywordTriggerLastHit.get(hitKey) || 0;
        if (!(cooldownMs > 0) || !(timestamp - lastHit < cooldownMs)) {
          for (keywordTriggerLastHit.delete(hitKey); keywordTriggerLastHit.size >= 80;) {
            const oldest = keywordTriggerLastHit.keys().next().value;
            if (oldest === undefined) {
              break;
            }
            keywordTriggerLastHit.delete(oldest);
          }
          keywordTriggerLastHit.set(hitKey, timestamp);
          outputs.push(
            (function (message) {
              const normalized = message.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
              return "\r\n" + v033m + "[FLYMANAGER]" + v0m + " " + v0331m + normalized + v0m + "\r\n";
            })(item.message)
          );
        }
      });
      return outputs.join("");
    }
  }
  __fly_exp_0 = InstanceTextOps;
}
const __fly_api = {
  InstanceTextOps: __fly_exp_0,
};
export default __fly_api;
