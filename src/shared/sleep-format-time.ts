/**
 * sleep / formatTime（shared 模块）。
 */
function formatTime(value: number): string {
  if (value < 60) {
    return Math.round(value) + "s";
  }
  return Math.floor(value / 60) + "m " + Math.round(value % 60) + "s";
}

function sleep(value: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, value);
  });
}

const api = {
  formatTime,
  sleep,
};
export default api;
