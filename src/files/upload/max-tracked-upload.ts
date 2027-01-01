/**
 * 上传分片区间跟踪与合并（files 模块）。
 */

const MAX_TRACKED_UPLOAD_RANGES = 4096;

interface UploadRange {
  start: number;
  end: number;
}

interface CapacityResult {
  index: number;
  removeCount: number;
  mergedStart: number;
  mergedEnd: number;
}

import __fly_dep_0 from "../../shared/app-error.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const AppError = __fly_dep_0.AppError;

  function assertUploadRangeCapacity(
    ranges: UploadRange[],
    start: number,
    end: number,
    maxRanges: number = MAX_TRACKED_UPLOAD_RANGES
  ): CapacityResult {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= end) {
      throw new AppError("MAX_TRACKED_UPLOAD_ERROR", "Access denied: Invalid upload tracking range");
    }
    let index = 0;
    while (index < ranges.length && ranges[index]!.end < start) {
      index += 1;
    }
    let mergedStart = start;
    let mergedEnd = end;
    let removeCount = 0;
    while (index + removeCount < ranges.length && ranges[index + removeCount]!.start <= mergedEnd) {
      mergedStart = Math.min(mergedStart, ranges[index + removeCount]!.start);
      mergedEnd = Math.max(mergedEnd, ranges[index + removeCount]!.end);
      removeCount += 1;
    }
    const result = { index, removeCount, mergedStart, mergedEnd };
    if (ranges.length - removeCount + 1 > maxRanges) {
      throw new AppError("MAX_TRACKED_UPLOAD_ERROR", "Access denied: Upload range count exceeds " + maxRanges);
    }
    return result;
  }

  function mergeTrackedUploadRange(
    ranges: UploadRange[],
    start: number,
    end: number,
    maxRanges: number = MAX_TRACKED_UPLOAD_RANGES
  ): void {
    const capacity = assertUploadRangeCapacity(ranges, start, end, maxRanges);
    ranges.splice(capacity.index, capacity.removeCount, {
      start: capacity.mergedStart,
      end: capacity.mergedEnd,
    });
  }

  __fly_exp_0 = MAX_TRACKED_UPLOAD_RANGES;
  __fly_exp_1 = assertUploadRangeCapacity;
  __fly_exp_2 = mergeTrackedUploadRange;
}
const __fly_api = {
  MAX_TRACKED_UPLOAD_RANGES: __fly_exp_0,
  assertUploadRangeCapacity: __fly_exp_1,
  mergeTrackedUploadRange: __fly_exp_2,
};
export default __fly_api;
