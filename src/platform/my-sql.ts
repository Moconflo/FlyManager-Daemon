/**
 * 查询包装器与本地文件/MySQL 数据源（platform 模块）。
 */

interface PageResult<T> {
  page: number;
  pageSize: number;
  maxPage: number;
  total?: number;
  data: T[];
}

function buildMaxPage(total: number, pageSize: number): number {
  return pageSize <= 0 ? 0 : Math.ceil(total / pageSize);
}

function buildData<T>(input: T[], page: number, pageSize: number): T[] {
  const offset = (page - 1) * pageSize;
  return input.slice(offset, offset + pageSize);
}

function buildPage<T>(input: T[], page: number, pageSize: number, withTotal: boolean): PageResult<T> {
  const options: PageResult<T> = {
    page,
    pageSize,
    maxPage: buildMaxPage(input.length, pageSize),
    data: buildData(input, page, pageSize),
  };
  if (withTotal) {
    options.total = input.length;
  }
  return options;
}

import __fly_dep_0 from "../shared/type-guards.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const asString = __fly_dep_0.asString;
  const asRecord = __fly_dep_0.asRecord;

  class QueryMapWrapper<T = unknown> {
    map: Map<unknown, T>;

    constructor(mapped: Map<unknown, T>) {
      this.map = mapped;
    }

    select(callback: (item: T) => boolean): T[] {
      const items: T[] = [];
      this.map.forEach((item) => {
        if (callback(item)) {
          items.push(item);
        }
      });
      return items;
    }

    page(value: T[], page = 1, pageSize = 10): PageResult<T> {
      return buildPage(value, page, pageSize, false);
    }
  }

  class MySqlSource<T = unknown> {
    data: T;

    constructor(data: T) {
      this.data = data;
    }

    selectPage(_queryObject: unknown, page: number, pageSize: number): PageResult<unknown> {
      return { page, pageSize, maxPage: 0, total: 0, data: [] };
    }

    select(_queryObject: unknown): unknown[] {
      return [];
    }

    update(_query: unknown, _value: unknown): void {}
    delete(_query: unknown): void {}
    insert(_value: unknown): void {}
  }

  class LocalFileSource<T = unknown> {
    data: T[] | Map<unknown, T>;

    constructor(data: T[] | Map<unknown, T>) {
      this.data = data;
    }

    selectPage(queryObject: Record<string, string>, page = 1, pageSize = 10): PageResult<T> {
      const rows = this.data instanceof Map ? Array.from(this.data.values()) : this.data;
      const filtered = rows.filter((item) => {
        const row = asRecord(item);
        for (const key in queryObject) {
          const value = asString(row[key]) ?? "";
          const expected = queryObject[key];
          if (expected![0] == "%") {
            if (!value.includes(expected!.slice(1, expected!.length - 1))) {
              return false;
            }
          } else if (expected !== value) {
            return false;
          }
        }
        return true;
      });
      return this.page(filtered, page, pageSize);
    }

    page(value: T[], page = 1, pageSize = 10): PageResult<T> {
      return buildPage(value, page, pageSize, true);
    }

    select(_query: unknown): unknown[] {
      return [];
    }

    update(_query: unknown, _value: unknown): void {}
    delete(_query: unknown): void {}
    insert(_value: unknown): void {}
  }

  class QueryWrapper<T = unknown> {
    dataSource: { selectPage(query: unknown, page?: number, pageSize?: number): PageResult<T> };

    constructor(dataSource: { selectPage(query: unknown, page?: number, pageSize?: number): PageResult<T> }) {
      this.dataSource = dataSource;
    }

    selectPage(query: unknown, page = 1, pageSize = 10): PageResult<T> {
      return this.dataSource.selectPage(query, page, pageSize);
    }
  }

  __fly_exp_0 = QueryMapWrapper;
  __fly_exp_1 = MySqlSource;
  __fly_exp_2 = LocalFileSource;
  __fly_exp_3 = QueryWrapper;
}
const __fly_api = {
  QueryMapWrapper: __fly_exp_0,
  MySqlSource: __fly_exp_1,
  LocalFileSource: __fly_exp_2,
  QueryWrapper: __fly_exp_3,
};
export default __fly_api;
