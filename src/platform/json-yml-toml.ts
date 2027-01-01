import __fly_ext_0 from "@iarna/toml";
import __fly_ext_1 from "path";
import __fly_ext_2 from "properties";
import __fly_ext_3 from "yaml";
/**
 * 进程配置文件读写（json/yml/toml/properties/txt）（platform 模块）。
 */

/** 进程配置文件描述（实例配置里的 iProcessConfig）。 */
interface ProcessConfigDescriptor {
  path: string;
  type: string;
  fileName?: string;
}

/** 文件管理器在读写配置时用到的最小面。 */
interface ProcessFileManager {
  readEditableFile(target: string, encoding: string): Promise<string>;
  writeEditableFile(target: string, content: string, encoding: string): Promise<unknown>;
  check(target: string): boolean;
}

import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "../shared/app-error.js";
import __fly_dep_2 from "./i18next-translate.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const parseJsonUnknown = __fly_dep_0.parseJsonUnknown;
  const AppError = __fly_dep_1.AppError;

  const i18n = __fly_dep_2;
  interface ParserModule {
    parse(input: string): unknown;
    stringify(value: unknown, options?: Record<string, unknown>): string;
  }
  const yaml = __fly_ext_3 as unknown as ParserModule;
  const toml = __fly_ext_0 as unknown as ParserModule;
  const properties = __fly_ext_2 as ParserModule;
  const path = __fly_ext_1;

  class ProcessConfig {
    iProcessConfig: ProcessConfigDescriptor;
    fileManager: ProcessFileManager;

    constructor(iProcessConfig: ProcessConfigDescriptor, fileManager: ProcessFileManager) {
      this.iProcessConfig = iProcessConfig;
      iProcessConfig.path = path.normalize(iProcessConfig.path);
      this.fileManager = fileManager;
    }

    async read(): Promise<unknown> {
      const content = await this.fileManager.readEditableFile(this.iProcessConfig.path, "utf-8");
      return this.parse(content);
    }

    async write(value: unknown): Promise<void> {
      await this.fileManager.writeEditableFile(this.iProcessConfig.path, this.stringify(value), "utf-8");
    }

    parse(content: string): unknown {
      const type = this.iProcessConfig.type;
      const parsers: Record<string, (input: string) => unknown> = {
        yml: (input) => yaml.parse(input),
        toml: (input) => toml.parse(input),
        properties: (input) => properties.parse(input),
        json: (input) => parseJsonUnknown(input),
        txt: (input) => input,
      };
      return parsers[type] ? parsers[type](content) : undefined;
    }

    stringify(value: unknown): string {
      const type = this.iProcessConfig.type;
      const serializers: Record<string, () => string> = {
        yml: () => yaml.stringify(value),
        toml: () => toml.stringify(value),
        properties: () => {
          let output = properties.stringify(value, { unicode: true });
          output = output.replace(/ = /gim, "=");
          if (this.iProcessConfig.fileName == "server.properties") {
            return output.replace(/\\\\u/gim, "\\u");
          }
          return output;
        },
        json: () => JSON.stringify(value, null, 4),
        txt: () => String(value),
      };
      const output = serializers[type] ? serializers[type]() : "";
      if (!output && type !== "txt") {
        throw new AppError("JSON_YML_TOML_ERROR", i18n.$t("TXT_CODE_process_config.writEmpty"));
      }
      return output;
    }

    exists(): boolean {
      return this.fileManager.check(this.iProcessConfig.path);
    }
  }

  __fly_exp_0 = ProcessConfig;
  __fly_exp_1 = function hasProcessConfigWritePayload(value: unknown): boolean {
    return Object.prototype.hasOwnProperty.call(value ?? {}, "config");
  };
}
const __fly_api = {
  ProcessConfig: __fly_exp_0,
  hasProcessConfigWritePayload: __fly_exp_1,
};
export default __fly_api;
