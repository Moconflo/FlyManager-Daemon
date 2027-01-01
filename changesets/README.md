# Changesets

每个待发布变更使用一个 JSON 文件描述 bump 级别与摘要，例如：

```json
{
  "bump": "minor",
  "summary": "增加代理 ID 品牌类型"
}
```

常用命令：

- `npm run changeset -- --bump minor --summary "..."`：创建变更集
- `npm run release:prepare`：按最高 bump 提升 `package.json` / `package-lock.json` 并消费变更集
- `npm run release:update`：确认发布后登记发布基线（带待发布 changeset 时会被阻断）

`check-release` 发布闸门：公共 API 变化时必须已有版本提升或待发布 changeset。
