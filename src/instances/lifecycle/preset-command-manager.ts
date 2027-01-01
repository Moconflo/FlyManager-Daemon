/**
 * 预设命令管理器（instances 模块）。
 */

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../platform/i18next-translate.js";

const AppError = __fly_dep_0.AppError;
const i18n = __fly_dep_1;

export interface PresetExecutor {
  exec(owner: unknown, value: unknown): Promise<unknown>;
}

export interface PresetCommandManagerLike {
  setPreset(name: string, executor: PresetExecutor): void;
  getPreset(name: string): PresetExecutor | undefined;
  execPreset(action: string, value: unknown): Promise<unknown>;
  clearPreset(): void;
}

class PresetCommandManager {
  private readonly owner: unknown;
  private readonly executors = new Map<string, PresetExecutor>();

  constructor(owner: unknown) {
    this.owner = owner;
  }

  setPreset(name: string, executor: PresetExecutor): void {
    this.executors.set(name, executor);
  }

  getPreset(name: string): PresetExecutor | undefined {
    return this.executors.get(name);
  }

  async execPreset(action: string, value: unknown): Promise<unknown> {
    const executor = this.executors.get(action);
    if (!executor) {
      throw new AppError("PRESET_COMMAND_MANAGER_ERROR", i18n.$t("TXT_CODE_preset.actionErr", { action }));
    }
    return await executor.exec(this.owner, value);
  }

  clearPreset(): void {
    this.executors.clear();
  }
}

let __fly_exp_0: new (owner: unknown) => PresetCommandManagerLike;
{
  __fly_exp_0 = PresetCommandManager;
}
const __fly_api = {
  PresetCommandManager: __fly_exp_0,
};
export default __fly_api;
