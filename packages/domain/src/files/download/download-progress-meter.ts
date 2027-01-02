/**
 * 下载进度计与下载文件名解析（files 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";

interface DownloadSnapshot {
  percentage: number;
  downloadedBytes: number;
  totalBytes: number;
  speed: number;
  eta: number;
}

class DownloadProgressMeter {
  snapshot: DownloadSnapshot = {
    percentage: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    speed: 0,
    eta: 0,
  };
  sampledBytes = 0;
  reportedAt = 0;
  sampledAt: number;

  constructor(sampledAt: number = __fly_clock_0.now()) {
    this.sampledAt = sampledAt;
  }

  setTotalBytes(value: unknown): void {
    const total = Number(value);
    this.snapshot.totalBytes = Number.isFinite(total) && total > 0 ? total : 0;
  }

  addChunk(value: number, sampledAt: number = __fly_clock_0.now()): void {
    this.snapshot.downloadedBytes += Math.max(0, value);
    this.updatePercentage();
    const elapsed = sampledAt - this.sampledAt;
    if (elapsed >= 1000) {
      const sampledBytes = this.snapshot.downloadedBytes - this.sampledBytes;
      this.snapshot.speed = sampledBytes / (elapsed / 1000);
      this.snapshot.eta = this.remainingSeconds();
      this.sampledAt = sampledAt;
      this.sampledBytes = this.snapshot.downloadedBytes;
    }
  }

  shouldReport(reportedAt: number = __fly_clock_0.now(), interval = 1000): boolean {
    if (!(reportedAt - this.reportedAt < interval)) {
      this.reportedAt = reportedAt;
      return !0;
    }
    return false;
  }

  finish(): void {
    this.snapshot.percentage = 100;
    if (this.snapshot.totalBytes > 0) {
      this.snapshot.downloadedBytes = this.snapshot.totalBytes;
    }
    this.snapshot.eta = 0;
  }

  updatePercentage(): void {
    if (this.snapshot.totalBytes <= 0) {
      return;
    }
    const ratio = this.snapshot.downloadedBytes / this.snapshot.totalBytes;
    this.snapshot.percentage = Math.min(100, Math.round(ratio * 100));
  }

  remainingSeconds(): number {
    if (this.snapshot.speed <= 0 || this.snapshot.totalBytes <= 0) {
      return 0;
    }
    return Math.max(0, this.snapshot.totalBytes - this.snapshot.downloadedBytes) / this.snapshot.speed;
  }
}

function resolveDownloadArtifactName(url: string, extension: string, fallbackName: string): string {
  if (extension === ".zip") {
    return fallbackName;
  }
  const fallback = "application" + (/^\.[a-zA-Z0-9]{1,16}$/.test(extension) ? extension : ".bin");
  const pathname = new URL(url).pathname;
  const basename = pathname.slice(pathname.lastIndexOf("/") + 1);
  if (!basename) {
    return fallback;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(basename);
  } catch {
    return fallback;
  }
  const stem = decoded.split(".")[0]!.toUpperCase();
  if (
    decoded === "." ||
    decoded === ".." ||
    decoded.length > 255 ||
    // eslint-disable-next-line no-control-regex -- 与既有 Windows 文件名校验保持一致
    /[\\/\0:\u0001-\u001f]/.test(decoded) ||
    decoded.endsWith(".") ||
    decoded.endsWith(" ") ||
    /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/.test(stem)
  ) {
    return fallback;
  }
  return decoded;
}

let __fly_exp_0;
let __fly_exp_1;
{
  __fly_exp_0 = DownloadProgressMeter;
  __fly_exp_1 = resolveDownloadArtifactName;
}
const __fly_api = {
  DownloadProgressMeter: __fly_exp_0,
  resolveDownloadArtifactName: __fly_exp_1,
};
export default __fly_api;
