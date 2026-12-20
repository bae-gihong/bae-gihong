# 使用指南

本文档覆盖安装与运行、CLI 命令、配置项、错误行为、库 API 用法与测试命令。设计细节见 [architecture.md](./architecture.md)。

## 环境要求与安装

- Node.js >= 22.18.0（原生运行 TypeScript，无需编译步骤）
- 无第三方运行时依赖，**无需 `npm install`**

直接运行即可：

```bash
node src/cli.ts --help
```

可选类型检查（需要本地安装 `typescript` 与 `@types/node`）：

```bash
npm install --no-save typescript @types/node
npx tsc -p tsconfig.json
```

## 快速开始

```bash
# 通过 npm 脚本运行 CLI（等价于 node src/cli.ts）
npm start -- --help

# 直接运行
node src/cli.ts --help

# 默认数据文件为 data/notes.json，可用 --file 覆盖
node src/cli.ts create "重构笔记模块" --content "拆分校验与存储层" --tag refactor --tag docs
node src/cli.ts list --tag refactor --limit 10
node src/cli.ts get <id>
node src/cli.ts update <id> --title "重构笔记模块 v2" --content "补充边界校验"
node src/cli.ts delete <id>
```

## CLI 命令参考

全局用法：

```text
node src/cli.ts [--file <path>] <command> [args] [options]
```

`--file` 可以放在命令前或命令后的任意位置；`-h` / `--help` 打印帮助并以退出码 `0` 结束。

| 命令 | 说明 | 输出（stdout JSON） |
| --- | --- | --- |
| `create <title> [--content <text>] [--tag <tag>]...` | 创建笔记；`--tag` 可重复，标签去重并转小写 | 笔记对象 |
| `list [--text <text>] [--tag <tag>] [--limit <n>] [--offset <n>] [--sort createdAt\|updatedAt\|title] [--order asc\|desc]` | 筛选、排序、分页列出笔记；`--tag` 最多一个 | `{ items, total, limit, offset }` |
| `get <id>` | 获取单条笔记 | 笔记对象 |
| `update <id> [--title <title>] [--content <text>] [--tag <tag>]...` | 更新笔记；至少提供 `--title` / `--content` / `--tag` 之一；提供 `--tag` 时整体替换标签 | 笔记对象 |
| `delete <id>` | 删除笔记 | `{ "deleted": "<id>" }` |
| `--file <path>` | 全局选项：数据文件路径，默认 `data/notes.json` | — |
| `-h, --help` | 全局选项：显示帮助文本 | 帮助文本（退出码 `0`） |

### 参数语法规则

- 支持 `--flag value` 与 `--flag=value` 两种写法。
- `--` 之后的所有参数按位置参数处理，可用于以 `-` 开头的标题或正文（需要放在对应位置参数处）。
- 以下情况均以 `CliUsageError` 拒绝并输出用法提示：
  - 未知选项（如 `--wat`）
  - 重复传入单值选项（`--tag` 在 `create` / `update` 中可重复，在 `list` 中最多一次）
  - 缺少值的选项（如末尾的 `--content`）
  - 不属于当前命令的选项（如 `get <id> --limit 1`）
  - 非整数或越界的 `--limit` / `--offset`，未知的 `--sort` / `--order` 枚举值
  - 缺少命令、未知命令、缺少必需位置参数（如 `create` 的标题）
- 位置参数数量超出命令要求（如 `get id1 id2`）同样视为用法错误。

### 示例：创建与查询

```bash
node src/cli.ts --file ./demo.json create "示例笔记" --content "拆分校验与存储层" --tag refactor --tag docs
```

```json
{
  "id": "note_922b8ff9-8118-4661-bc97-ef4686038652",
  "title": "示例笔记",
  "content": "拆分校验与存储层",
  "tags": ["refactor", "docs"],
  "createdAt": "2026-12-20T11:21:29.757Z",
  "updatedAt": "2026-12-20T11:21:29.757Z"
}
```

```bash
node src/cli.ts --file ./demo.json list --tag refactor --sort updatedAt --order desc --limit 10 --offset 0
```

```json
{
  "items": [
    {
      "id": "note_922b8ff9-8118-4661-bc97-ef4686038652",
      "title": "示例笔记",
      "content": "拆分校验与存储层",
      "tags": ["refactor", "docs"],
      "createdAt": "2026-12-20T11:21:29.757Z",
      "updatedAt": "2026-12-20T11:21:29.757Z"
    }
  ],
  "total": 1,
  "limit": 10,
  "offset": 0
}
```

### 示例：更新与删除

```bash
# 只更新标题，content / tags / createdAt 保持不变，updatedAt 刷新
node src/cli.ts --file ./demo.json update <id> --title "重构笔记模块 v2"

# 整体替换标签；不带 --tag 时保留原有标签
node src/cli.ts --file ./demo.json update <id> --tag refactor --tag boundary

# 删除，输出 { "deleted": "<id>" }
node src/cli.ts --file ./demo.json delete <id>
```

### 示例：以 `-` 开头的标题

```bash
node src/cli.ts --file ./demo.json create -- "-虚线标题"
```

### 示例：筛选与分页

- `--text`：对标题与正文（不区分大小写，纯空白视为未提供）做全文筛选。
- `--tag`：按规范化后的标签筛选（规范化 = 折叠空白 + 转小写）。
- `--sort`：`createdAt`（默认）| `updatedAt` | `title`；`--order`：`asc` | `desc`（默认）。
- `--limit`：1–200，默认 50；`--offset`：>= 0，默认 0。`offset` 超出总数时返回 `items: []` 并保留 `total`。

## 配置与环境变量

优先级：**CLI 参数 > 环境变量 > 内置默认值**。

| 环境变量 | 说明 | 默认值 | 校验规则 |
| --- | --- | --- | --- |
| `BAE_GIHONG_NOTES_FILE` | 数据文件路径 | `data/notes.json` | 非空、≤ 1024 字符、不含空字节 |
| `BAE_GIHONG_NOTES_LIMIT` | `list` 默认分页大小 | `50` | 整数 1–200 |
| `BAE_GIHONG_NOTES_OFFSET` | `list` 默认偏移量 | `0` | 非负整数 |
| `BAE_GIHONG_NOTES_SORT` | `list` 默认排序字段 | `createdAt` | `createdAt` \| `updatedAt` \| `title` |
| `BAE_GIHONG_NOTES_ORDER` | `list` 默认排序方向 | `desc` | `asc` \| `desc` |

- CLI 显式传入的 `--limit` / `--offset` / `--sort` / `--order` 覆盖对应环境变量默认值；`--file` 覆盖 `BAE_GIHONG_NOTES_FILE`。
- 非法配置在启动时即抛出 `ConfigError`，错误信息注明具体环境变量名。
- 环境变量一旦设置即参与校验：空字符串或纯空白值会被 `ConfigError` 拒绝（取消该环境变量即可回退默认值）。

示例（bash）：

```bash
BAE_GIHONG_NOTES_FILE=./demo.json BAE_GIHONG_NOTES_LIMIT=10 node src/cli.ts list
BAE_GIHONG_NOTES_SORT=title BAE_GIHONG_NOTES_ORDER=asc node src/cli.ts list --limit 5
```

## 输出与错误行为

- 所有命令成功时向 `stdout` 输出 JSON，退出码 `0`。
- 任何失败都向 `stderr` 输出可读文本，退出码 `1`；`stdout` 不会输出半成品结果。
- `runCli` 同时为错误维护状态码映射（供 HTTP 适配层复用）：

| 错误类别 | 错误来源 | 状态码 | 退出码 | `stderr` 示例 |
| --- | --- | --- | --- | --- |
| 用法错误 | `CliUsageError` | 400 | 1 | `Error: unknown option: --wat`<br>`Run with --help for usage.` |
| 配置错误 | `ConfigError` | 400 | 1 | `[CONFIG_ERROR] BAE_GIHONG_NOTES_LIMIT must be between 1 and 200` |
| 校验错误 | `ValidationError` | 400 | 1 | `Invalid note draft`<br>`  - title: title is required` |
| 未找到 | `NotFoundError` | 404 | 1 | `[NOT_FOUND] Note not found: missing-id` |
| 冲突 | `ConflictError` | 409 | 1 | `[CONFLICT] Note already exists: <id>` |
| 服务错误 | `ServiceError` | 500 | 1 | `[SERVICE_ERROR] ...`（含失败操作说明） |
| 存储错误 | `StorageError` | 500 | 1 | `[STORAGE_ERROR] ...`（含 `reason` / 文件路径说明） |
| 未预期异常 | 其他 | 500 | 1 | 原始错误消息 |

### 错误示例

```bash
$ node src/cli.ts --file ./demo.json get missing-id
# stderr:
[NOT_FOUND] Note not found: missing-id
# exit code: 1

$ node src/cli.ts --file ./demo.json create
# stderr:
Invalid note draft
  - title: title is required
# exit code: 1

$ node src/cli.ts --file ./demo.json update <id>
# stderr:
Invalid note update request
  - patch: patch must include at least one of: title, content, tags
# exit code: 1

$ node src/cli.ts --file ./demo.json list --limit abc
# stderr:
Error: --limit must be a number
Run with --help for usage.
# exit code: 1

$ BAE_GIHONG_NOTES_LIMIT=0 node src/cli.ts list
# stderr:
[CONFIG_ERROR] BAE_GIHONG_NOTES_LIMIT must be between 1 and 200
# exit code: 1
```

## 作为库使用

### 基本用法

```ts
import { FileNoteRepository, NoteService } from "./src/index.ts";

const service = new NoteService({
  repository: new FileNoteRepository("data/notes.json"),
});

const note = await service.createNote({
  title: "Design notes",
  content: "REST API checklist",
  tags: ["dev"],
});

const page = await service.listNotes({ tag: "dev", limit: 10 });
const updated = await service.updateNote(note.id, { title: "Design notes v2" });
await service.deleteNote(updated.id);
```

### 注入时钟与 ID 生成器（测试 / 确定性输出）

```ts
import { InMemoryNoteRepository, NoteService } from "./src/index.ts";

const service = new NoteService({
  repository: new InMemoryNoteRepository(),
  clock: { now: () => "2026-12-16T10:00:00.000Z" },
  idGenerator: { next: () => "note_1" },
});
```

`NoteService` 还导出默认实现 `systemClock` 与 `createRandomIdGenerator`，不传 `clock` / `idGenerator` 时使用它们。

### 选择仓储

```ts
import { createNoteRepository } from "./src/index.ts";

// 传入 filePath → FileNoteRepository；否则 → InMemoryNoteRepository
const repo = createNoteRepository({ filePath: "data/notes.json" });
const memoryRepo = createNoteRepository();
```

### 直接使用校验器与领域函数

```ts
import { ValidationError, validateNoteTitle } from "./src/index.ts";

try {
  validateNoteTitle("   ");
} catch (error) {
  if (error instanceof ValidationError) {
    console.error(error.issues);
    // [{ field: "title", message: "title must not be empty", code: "EMPTY" }]
  }
}
```

### 错误处理

```ts
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  isAppError,
  isConflictError,
  isNotFoundError,
  isServiceError,
  isStorageError,
  isValidationError,
  serializeError,
} from "./src/index.ts";

try {
  await service.updateNote(id, { title: "new title" });
} catch (error) {
  if (isValidationError(error)) {
    console.error(error.issues);
  } else if (isNotFoundError(error) || isConflictError(error)) {
    console.error(error.code, error.message);
  } else if (isStorageError(error) || isServiceError(error)) {
    console.error(error.code, error.message);
  } else if (!isAppError(error)) {
    throw error;
  }
  console.error(serializeError(error));
}
```

### 解析配置与程序化调用 CLI

```ts
import { resolveCliConfig, runCli } from "./src/index.ts";

const config = resolveCliConfig({ overrides: { limit: 20 }, env: process.env });

// runCli 支持注入 IO、环境变量与服务工厂，适合在测试或其它入口中复用
const exitCode = await runCli(["list", "--limit", "5"], {
  io: { stdout: (text) => process.stdout.write(text), stderr: (text) => process.stderr.write(text) },
  env: process.env,
});
```

## 数据文件格式

默认数据文件 `data/notes.json`（版本 `NOTES_FILE_VERSION = 1`）：

```json
{
  "version": 1,
  "notes": [
    {
      "id": "note_...",
      "title": "重构笔记模块",
      "content": "拆分校验与存储层",
      "tags": ["refactor", "docs"],
      "createdAt": "2026-12-16T10:00:00.000Z",
      "updatedAt": "2026-12-16T10:00:00.000Z"
    }
  ]
}
```

- 文件不存在视为空仓库，首次写入自动创建目录与文件。
- 写入采用原子方式（唯一临时文件 + `fsync` + 重命名），失败不留下半写入文件。
- 文件为空、JSON 损坏、条目非法、`id` 重复或版本不兼容时抛出对应 `reason` 的 `StorageError`，不会覆盖原文件。
- 假定单进程单写者，不支持多进程并发写同一文件。

## 校验规则速查

| 输入 | 规则 |
| --- | --- |
| `title` | 必填字符串；折叠连续空白；1–200 字符 |
| `content` | 可选字符串，默认 `""`；统一换行并裁剪首尾空白；≤ 20000 字符 |
| `tags` | 可选字符串数组；≤ 20 个；每个标签折叠空白并转小写，1–32 字符；自动去重并保持顺序 |
| 更新补丁 | 必须为对象，至少包含 `title`、`content`、`tags` 之一；禁止未知字段 |
| 查询 `text` | 可选字符串；≤ 200 字符；纯空白视为未提供 |
| 查询 `tag` | 可选字符串；规范化后 1–32 字符 |
| 查询 `limit` / `offset` | 整数；`limit` 1–200（默认 50），`offset` ≥ 0（默认 0） |
| 查询 `sort` / `order` | `createdAt` \| `updatedAt` \| `title`（默认 `createdAt`）；`asc` \| `desc`（默认 `desc`） |
| `id` | 非空字符串，裁剪首尾空白后 ≤ 128 字符；须以字母或数字开头，仅允许字母、数字及 `.` `_` `:` `-` |
| `createdAt` / `updatedAt` | 必填 ISO 8601 时间戳（必须携带 `Z` 或 `±HH:MM` 时区，校验真实日历日期、闰年与时分秒 / 偏移范围）；`updatedAt` 不得早于 `createdAt` |

草稿、补丁、查询与完整记录均拒绝未知字段。排序字段与方向枚举统一定义在 `src/core/note_model.ts`（`NOTE_SORT_FIELDS` / `NOTE_SORT_ORDERS`），供校验、配置与 CLI 共同复用。

## 测试与开发命令

```bash
# 运行全部测试（当前 137 个用例）
npm test

# 等价命令
node --test "tests/**/*.test.ts"

# 监听模式
npm run test:watch

# 运行单个测试文件
node --test tests/service.test.ts

# 运行回归与可重复性测试
node --test tests/regression.test.ts

# 可选类型检查（需本地安装 typescript 与 @types/node）
npx tsc -p tsconfig.json
```

- 测试使用 Node.js 内置 `node:test` 与 `node:assert/strict`，零第三方测试依赖。
- 文件存储测试只在 `tests/.tmp/` 内创建临时目录并在结束后清理。
- 原生 TypeScript 约束：相对导入带 `.ts` 扩展名、仅类型导入使用 `import type`、不使用 `enum` / `namespace` 等不可擦除语法。
