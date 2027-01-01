/**
 * 容器健康状态快照与描述（containers 模块）。
 */

function buildOutput(input: unknown): string {
  return String(input ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1000);
}

/** docker inspect 的健康检查日志项。 */
interface DockerHealthLogEntry {
  Output?: unknown;
  ExitCode?: unknown;
  Start?: unknown;
  End?: unknown;
}

/** docker inspect 返回的状态源（本模块用到的字段）。 */
interface DockerHealthSource {
  Status?: unknown;
  Running?: unknown;
  Restarting?: unknown;
  Paused?: unknown;
  Dead?: unknown;
  Health?: { Status?: unknown; Log?: DockerHealthLogEntry[]; FailingStreak?: unknown };
}

/** 对外健康快照。 */
interface DockerHealthSnapshot {
  runtimeStatus: string;
  healthStatus: string;
  message: string;
  failingStreak: number;
  lastCheck?: { exitCode: number; output: string; startedAt: unknown; finishedAt: unknown };
}

function describeDockerHealthFailure(value: DockerHealthLogEntry | undefined): string {
  const output = buildOutput(value?.Output);
  if (/not an http or ftp url|unsupported.*proxy|socks5/i.test(output)) {
    return "代理格式不支持";
  }
  if (/connection refused|econnrefused/i.test(output)) {
    return "连接拒绝";
  }
  if (/timed out|timeout/i.test(output)) {
    return "请求超时";
  }
  if (/not found|no such file|command not found/i.test(output)) {
    return "检查命令不存在";
  }
  if (typeof value?.ExitCode === "number" && value.ExitCode !== 0) {
    return output || "健康检查退出码 " + value.ExitCode;
  }
  return output || "健康检查失败";
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  __fly_exp_0 = function shouldTreatContainerAsRunning(value: { runtimeStatus: string }): boolean {
    return (
      value.runtimeStatus === "running" || value.runtimeStatus === "healthy" || value.runtimeStatus === "unhealthy"
    );
  };

  __fly_exp_1 = describeDockerHealthFailure;

  __fly_exp_2 = function readDockerHealthSnapshot(value: DockerHealthSource): DockerHealthSnapshot {
    const lowerText = String(value.Status || "").toLowerCase();
    const health = value.Health;
    const item = health?.Log?.at(-1);
    const healthStatus =
      health?.Status === "healthy" || health?.Status === "unhealthy" || health?.Status === "starting"
        ? health.Status
        : health
          ? "unknown"
          : "none";
    let runtimeStatus = "unknown";
    if (value.Restarting || lowerText === "restarting") {
      runtimeStatus = "restarting";
    } else if (lowerText === "running" || value.Running) {
      runtimeStatus = healthStatus === "unhealthy" ? "unhealthy" : healthStatus === "healthy" ? "healthy" : "running";
    } else if (lowerText === "exited" || lowerText === "created") {
      runtimeStatus = lowerText;
    } else if (lowerText === "paused" || value.Paused) {
      runtimeStatus = "paused";
    } else if (lowerText === "dead" || value.Dead) {
      runtimeStatus = "dead";
    }
    return {
      runtimeStatus,
      healthStatus,
      message:
        healthStatus === "unhealthy"
          ? describeDockerHealthFailure(item)
          : healthStatus === "healthy"
            ? "健康检查通过"
            : runtimeStatus === "running"
              ? "健康检查尚未返回结果"
              : "Docker 状态：" + (lowerText || "未知"),
      failingStreak: Number(health?.FailingStreak || 0),
      ...(item
        ? {
            lastCheck: {
              exitCode: Number(item.ExitCode || 0),
              output: buildOutput(item.Output),
              startedAt: item.Start,
              finishedAt: item.End,
            },
          }
        : {}),
    };
  };
}
const __fly_api = {
  shouldTreatContainerAsRunning: __fly_exp_0,
  describeDockerHealthFailure: __fly_exp_1,
  readDockerHealthSnapshot: __fly_exp_2,
};
export default __fly_api;
