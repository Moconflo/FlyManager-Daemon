import __fly_ext_0 from "iconv-lite";
/**
 * 进程输出解码（iconv-lite）（platform 模块）。
 */

let __fly_exp_0;
{
  const iconvLite = __fly_ext_0 as unknown as { decode(buffer: Buffer, encoding?: string): string };

  __fly_exp_0 = function decodeProcessOutput(text: unknown, encoding: string): string {
    if (text instanceof Error) {
      return "[Process stream error] " + (text.stack || text.message || String(text)) + "\n";
    } else if (typeof text === "string") {
      return text;
    } else if (Buffer.isBuffer(text)) {
      return iconvLite.decode(text, encoding);
    } else if (text instanceof Uint8Array) {
      return iconvLite.decode(Buffer.from(text), encoding);
    }
    return String(text ?? "");
  };
}
const __fly_api = {
  decodeProcessOutput: __fly_exp_0,
};
export default __fly_api;
