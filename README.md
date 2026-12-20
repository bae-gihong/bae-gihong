# bae-gihong

个人开发者笔记与沙盒项目。当前版本提供一个零依赖、分层清晰的「活动笔记」核心：支持笔记的创建、查询、更新、删除，按标签与全文筛选、排序分页，提供内存 / JSON 文件两种存储实现以及命令行入口。

## 文档导航

| 文档 | 内容 |
| --- | --- |
| [README.md](./README.md) | 项目概览、快速开始、目录结构、架构边界与核心约定 |
| [docs/usage.md](./docs/usage.md) | 安装与运行、CLI 命令参考、配置与环境变量、错误示例、库 API 用法、测试命令 |
| [docs/architecture.md](./docs/architecture.md) | 分层架构、模块职责、核心流程、错误模型、校验模型、测试结构与扩展指南 |
| [CHANGELOG.md](./CHANGELOG.md) | 版本变更日志 |

## 功能概览

- **领域模型**：标题、正文、标签规范化，`NoteTimestamps` 值对象，以及纯函数式创建、更新、过滤、排序、分页
- **边界校验**：字段级校验（标题、正文、标签、ID、时间戳）、组合校验与服务层请求校验，拒绝未知字段，限制长度、标签数量、分页范围及 ID / 时间戳格式
- **结构化校验错误**：`ValidationIssue` 携带机器可读 `code`（如 `REQUIRED`、`EMPTY`、`TOO_LONG`、`INVALID_FORMAT`、`OUT_OF_RANGE`、`UNKNOWN_FIELD`）
- **结构化错误**：`ValidationError`、`NotFoundError`、`ConflictError`、`ServiceError`、`StorageError`（带 `reason` / `path` / `operation` 细分字段）
- **存储抽象**：`NoteRepository` 接口（含批量 `replaceAll`），`InMemoryNoteRepository`、`FileNoteRepository` 与工厂 `createNoteRepository`
- **应用服务**：`NoteService` 编排创建、查询、更新、删除、列表用例，统一校验传播与错误映射，处理重复记录、目标不存在、空集合、时钟倒退与仓库契约违约等边界
- **命令行入口**：`create`、`list`、`get`、`update`、`delete` 子命令，统一 JSON 输出，支持 `--flag=value` 与 `--` 终止符，严格拒绝未知、重复、缺少值或不属于当前命令的选项
- **配置读取**：CLI 参数 > 环境变量 > 内置默认值，读取并校验数据文件路径与列表查询默认值，非法配置统一抛出 `ConfigError`
- **入口错误输出**：`CliUsageError`、`ConfigError` 与领域 / 存储错误统一分类为可读 `stderr` 文本，映射稳定状态码与一致的退出码（成功 `0`、失败 `1`）
- **测试**：Node.js 内置 `node:test`，零测试依赖，当前 137 个用例

## 环境要求与安装

- Node.js >= 22.18.0（原生运行 TypeScript，无需编译步骤）
- 无第三方运行时依赖，**无需 `npm install`**，克隆后直接运行即可

```bash
# Node 版本需 >= 22.18.0
node --version

# 查看 CLI 帮助
node src/cli.ts --help
```

可选类型检查（需本地安装 `typescript` 与 `@types/node`）：

```bash
npm install --no-save typescript @types/node
npx tsc -p tsconfig.json
```

## 快速开始

```bash
# 通过 npm 脚本运行 CLI
npm start -- --help

# 运行全部测试
npm test

# 监听模式（开发时）
npm run test:watch
```

CLI 示例（默认数据文件为 `data/notes.json`，可用 `--file` 覆盖）：

```bash
node src/cli.ts create "重构笔记模块" --content "拆分校验与存储层" --tag refactor --tag docs
node src/cli.ts list --tag refactor --limit 10
node src/cli.ts get <id>
node src/cli.ts update <id> --title "重构笔记模块 v2" --content "补充边界校验"
node src/cli.ts delete <id>
```

`create` / `get` / `update` 输出笔记对象 JSON，`list` 输出 `{ items, total, limit, offset }`，`delete` 输出 `{ "deleted": "<id>" }`。所有命令成功退出码为 `0`，任何失败退出码为 `1` 且错误信息输出到 `stderr`。

更多命令、选项语法、环境变量示例与完整错误输出示例见 [docs/usage.md](./docs/usage.md)。

## 目录结构

```text
docs/
  architecture.md # 分层架构、模块职责、核心流程、错误模型与扩展指南
  usage.md        # 安装运行、CLI 命令、配置、错误示例、库用法与测试命令
src/
  config/        # 配置默认值、环境变量读取与非法配置校验
    index.ts     # AppConfig、defaultConfig、resolveCliConfig、ConfigError 与环境变量名常量
  core/          # 领域模型与纯函数逻辑
    types.ts     # Note、查询、分页、Clock、IdGenerator 等类型
    note_model.ts # 字段上限、格式与排序枚举常量、NoteTimestamps 值对象、规范化、实体创建与打补丁
    note.ts      # 过滤、排序、分页（并重导出 note_model 的实体与规范化函数）
  errors/        # 统一错误类型、错误判断与序列化
    app_error.ts # AppError 基类、错误码与 isAppError
    application_errors.ts # ValidationError、NotFoundError、ConflictError、ServiceError、错误守卫与 mapServiceError
    storage_errors.ts # StorageError、失败原因枚举、ENOENT 判断与错误包装
    validation_errors.ts # 结构化校验问题类型与工具（ValidationIssue、code、格式化）
  validation/    # 外部输入校验与规范化
    note_validator.ts # 字段级与组合校验器（草稿、补丁、查询、ID、时间戳、完整记录）
    service_validation.ts # 服务层用例请求校验（更新请求合并问题、生成 ID 与时钟校验）
    index.ts     # 校验层公共出口
  storage/       # NoteRepository 接口、内存实现与文件实现
    repository.ts # NoteRepository 接口、记录结构守卫与批量校验
    memory.ts    # InMemoryNoteRepository（默认实现）
    file.ts      # FileNoteRepository（懒加载、原子写入、回滚）
    index.ts     # 仓储工厂 createNoteRepository 与存储层出口
  service/       # NoteService：校验 -> 领域逻辑 -> 仓储
    note-service.ts # 用例编排、边界条件处理与协作者错误映射
  interfaces/    # 入口适配层
    error_handler.ts # CliUsageError、错误分类、状态码 / 退出码映射与可读错误输出
    cli/         # 命令行参数解析、帮助文本与命令执行
      args.ts    # 严格参数解析（未知 / 重复 / 缺值 / 不适用选项拒绝）
      run.ts     # runCli：加载配置、执行命令、统一渲染错误并返回退出码
      index.ts   # 入口适配层公共出口
  index.ts       # 公共 API 入口
  cli.ts         # 命令行入口（薄封装，委托给 interfaces/cli）
tests/
  helpers.ts     # 测试辅助：临时目录、可注入时钟、顺序 ID、样例笔记
  *.test.ts      # 按模块划分的单元测试、回归与 CLI 冒烟 / 入口测试（14 个测试文件）
package.json     # ESM 配置、原生 TypeScript 运行与测试脚本
tsconfig.json    # noEmit 严格配置，用于编辑器/可选类型检查
```

## 架构边界与依赖方向

```text
errors / core  <-  config / validation / storage  <-  service  <-  interfaces/cli  <-  cli.ts / index.ts
```

- `errors` / `core`：不依赖其他业务模块，只包含类型、纯函数与错误类
- `config` / `validation` / `storage`：只依赖 `errors` 与 `core`；`storage` 通过 `NoteRepository` 接口隔离持久化细节
- `service`：编排校验 → 领域逻辑 → 仓储，不直接操作文件系统
- `interfaces`：唯一接触 `process`、`stdout` / `stderr` 的层；`runCli` 通过注入的 IO 输出
- `src/index.ts`：公共 API 聚合出口；`src/cli.ts`：进程入口薄封装，仅委托 `runCli` 并设置 `process.exitCode`
- 内层不得反向依赖外层；核心逻辑不得直接引用存储实现

详见 [docs/architecture.md](./docs/architecture.md)。

## CLI 参数与配置

- 选项支持 `--flag value` 与 `--flag=value`；`--` 之后的所有参数按位置参数处理（可用于以 `-` 开头的标题）
- 未知选项、重复选项（`--tag` 在 `create` / `update` 中可重复）、缺少值的选项、无效数字 / 枚举值、不属于当前命令的选项、`list` 传入多个 `--tag` 均以用法错误拒绝
- 配置优先级：CLI 参数 > 环境变量 > 内置默认值；非法配置在启动时即抛出 `ConfigError`，错误信息中注明具体环境变量名

| 环境变量 | 说明 | 默认值 |
| --- | --- | --- |
| `BAE_GIHONG_NOTES_FILE` | 数据文件路径（非空、≤ 1024 字符、不含空字节） | `data/notes.json` |
| `BAE_GIHONG_NOTES_LIMIT` | `list` 默认分页大小（整数 1–200） | `50` |
| `BAE_GIHONG_NOTES_OFFSET` | `list` 默认偏移量（非负整数） | `0` |
| `BAE_GIHONG_NOTES_SORT` | `list` 默认排序字段（`createdAt` \| `updatedAt` \| `title`） | `createdAt` |
| `BAE_GIHONG_NOTES_ORDER` | `list` 默认排序方向（`asc` \| `desc`） | `desc` |

CLI 显式传入的 `--limit` / `--offset` / `--sort` / `--order` 会覆盖对应环境变量默认值；`--file` 覆盖 `BAE_GIHONG_NOTES_FILE`。

| 命令 | 说明 |
| --- | --- |
| `create <title> [--content <text>] [--tag <tag>]...` | 创建笔记（`--tag` 可重复） |
| `list [--text <text>] [--tag <tag>] [--limit <n>] [--offset <n>] [--sort createdAt\|updatedAt\|title] [--order asc\|desc]` | 列出、筛选与分页 |
| `get <id>` | 获取单条笔记 |
| `update <id> [--title <title>] [--content <text>] [--tag <tag>]...` | 更新笔记（提供 `--tag` 时整体替换标签） |
| `delete <id>` | 删除笔记 |
| `--file <path>` | 指定数据文件，默认 `data/notes.json` |
| `-h, --help` | 显示帮助 |

完整的参数语法规则与示例见 [docs/usage.md](./docs/usage.md)。

## 作为库使用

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

测试或需要确定性输出时，可注入自定义 `clock` 与 `idGenerator`：

```ts
import { InMemoryNoteRepository, NoteService } from "./src/index.ts";

const service = new NoteService({
  repository: new InMemoryNoteRepository(),
  clock: { now: () => "2026-12-16T10:00:00.000Z" },
  idGenerator: { next: () => "note_1" },
});
```

更多用法（仓储工厂、校验器、错误处理、配置解析、`runCli` 注入）见 [docs/usage.md](./docs/usage.md)。

## 服务层用例与边界处理

`NoteService` 将每个用例编排为「校验输入 -> 读取协作者（时钟 / ID 生成器 / 仓储）-> 领域逻辑 -> 持久化 -> 返回防御性拷贝」，并在边界统一处理异常情况：

| 用例方法 | 编排流程 | 边界行为 |
| --- | --- | --- |
| `createNote(input)` | 校验草稿 -> 生成并校验 ID -> 查询是否重复 -> 读取并校验时钟 -> 创建 -> 保存 | 非法草稿 / ID / 时钟 -> `ValidationError`；ID 已存在，或写入时仓储报告 `DUPLICATE_ID` -> `ConflictError`；ID 生成器抛错 -> `ServiceError` |
| `getNote(id)` | 校验 ID -> 查询 -> 返回拷贝 | 非法 ID -> `ValidationError`；目标不存在 -> `NotFoundError` |
| `updateNote(id, patch)` | 合并校验 ID 与补丁 -> 读取存在性 -> 应用补丁 -> 校验时间顺序 -> 保存 | 任一输入非法 -> 一次性合并问题的 `ValidationError`；目标不存在 -> `NotFoundError`；时钟倒退导致 `updatedAt < createdAt` -> `ValidationError`，原记录不变 |
| `deleteNote(id)` | 校验 ID -> 删除 | 目标不存在或重复删除 -> `NotFoundError`；非法 ID -> `ValidationError` |
| `listNotes(query)` | 校验查询 -> 读取集合 -> 过滤 / 排序 / 分页 | 空集合或 `offset` 超出总数时返回空 `items` 并保留 `total`；非法查询 -> `ValidationError` |

协作者错误通过 `mapServiceError` 统一归一化：

- 已有 `AppError`（含 `ValidationError`、`NotFoundError`、`ConflictError`、`StorageError`）原样向上传播
- 仅写入路径（`createNote` / `updateNote` 的保存阶段）中 `StorageError.reason === "DUPLICATE_ID"` 映射为 `ConflictError` 并保留原始 `cause`；读取 / 解析阶段的同名 `DUPLICATE_ID` 仍按 `StorageError` 返回
- 仓储违反契约（`list` 返回非数组或非法记录、`findById` 返回非法记录、`deleteById` 返回非布尔值）或抛出非应用层异常时，包装为带 `operation` 与 `cause` 的 `ServiceError`

## 数据与存储

JSON 文件格式（`NOTES_FILE_VERSION = 1`）：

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

`FileNoteRepository` 行为约定：

- 文件不存在视为空仓库，首次写入时自动创建目录与文件
- 写入采用「唯一临时文件 + fsync + 重命名」的原子方式，同一实例内的写操作串行执行；失败时清理临时文件，不留下半写入状态
- 加载时校验 `version`、条目结构与 `id` 唯一性；文件为空、JSON 损坏、条目非法、`id` 重复或版本不兼容时抛出带 `reason` 的 `StorageError`，不会覆盖原文件
- 写入或删除失败时回滚内存缓存（`replaceAll` 同样回滚到完整快照），保证缓存与磁盘一致
- 空仓库对应 `{ "version": 1, "notes": [] }`；写入空集合同样生成合法文件
- 假定单进程单写者，不支持多进程并发写同一文件

`InMemoryNoteRepository` 与 `FileNoteRepository` 均返回防御性拷贝，外部修改查询结果不会影响仓库内部状态；两者都实现 `replaceAll(notes)` 批量替换，并拒绝非法记录或重复 `id`（`StorageError`，`reason: "INVALID_INPUT"`）。

`createNoteRepository({ filePath?, initialNotes? })` 是默认工厂：传入 `filePath` 时返回 `FileNoteRepository`（空白路径抛 `StorageError`），否则返回 `InMemoryNoteRepository`。

### 存储错误细分

`StorageError` 额外暴露 `reason`、`path`、`operation` 三个只读字段，并同步写入 `details`（未显式传入 `details` 时）：

| `reason` | `operation` | 场景 |
| --- | --- | --- |
| `INVALID_INPUT` | `construct` / `validate` | 仓储路径为空、保存或批量替换的记录结构非法或 `id` 重复 |
| `READ_FAILED` | `read` | 读取数据文件失败（非 `ENOENT`，如权限或路径是目录） |
| `EMPTY_FILE` | `parse` | 数据文件为空或仅含空白字符 |
| `PARSE_FAILED` | `parse` | 数据文件不是合法 JSON，`cause` 保留原始 `SyntaxError` |
| `UNSUPPORTED_FORMAT` | `parse` | `version` 不匹配或顶层结构非法 |
| `CORRUPT_DATA` | `parse` | 条目字段类型非法 |
| `DUPLICATE_ID` | `parse` | 文件中存在重复的笔记 `id` |
| `WRITE_FAILED` | `write` | 创建目录、写临时文件、fsync 或重命名失败 |

可配合 `isStorageError`、`isFileNotFoundError`、`wrapStorageError`、`createStorageErrorDetails` 使用；`wrapStorageError` 遇到已是 `StorageError` 的错误会原样返回，避免重复包装。

## 校验规则

| 输入 | 规则 |
| --- | --- |
| `title` | 必填字符串；折叠连续空白；1–200 字符 |
| `content` | 可选字符串，默认 `""`；统一换行并裁剪首尾空白；≤ 20000 字符 |
| `tags` | 可选字符串数组；≤ 20 个；每个标签折叠空白并转为小写，1–32 字符；自动去重并保持顺序 |
| 更新补丁 | 必须为对象，至少包含 `title`、`content`、`tags` 之一；禁止未知字段 |
| 查询 `text` | 可选字符串；≤ 200 字符；纯空白视为未提供 |
| 查询 `tag` | 可选字符串；规范化后 1–32 字符 |
| 查询 `limit` / `offset` | 整数；`limit` 1–200（默认 50），`offset` ≥ 0（默认 0） |
| 查询 `sort` / `order` | `createdAt` \| `updatedAt` \| `title`（默认 `createdAt`）；`asc` \| `desc`（默认 `desc`） |
| `id` | 非空字符串，裁剪首尾空白后 ≤ 128 字符；须以字母或数字开头，仅允许字母、数字及 `.` `_` `:` `-` |
| `createdAt` / `updatedAt` | 必填 ISO 8601 时间戳（必须携带 `Z` 或 `±HH:MM` 时区，校验真实日历日期、闰年与时分秒 / 偏移范围）；`updatedAt` 不得早于 `createdAt` |

草稿、补丁与查询对象均拒绝未知字段，便于尽早发现拼写错误。

排序字段与方向枚举统一定义在 `src/core/note_model.ts` 的 `NOTE_SORT_FIELDS` / `NOTE_SORT_ORDERS`，由查询校验、配置解析、CLI 参数解析与帮助文本共同复用，避免多处枚举漂移。

服务层请求校验器（`validateCreateNoteRequest`、`validateUpdateNoteRequest`、`validateGetNoteRequest`、`validateDeleteNoteRequest`、`validateListNotesRequest`、`validateGeneratedNoteId`、`validateClockTimestamp`）在上述规则之上补充用例语义：`validateUpdateNoteRequest` 一次性合并 ID 与补丁的全部问题；`validateGeneratedNoteId` 与 `validateClockTimestamp` 分别给出生成 ID 失败与时钟输出非法的专用消息，其中时钟问题字段固定为 `now`。

### 字段级校验器

除组合校验器 `validateNoteDraft`、`validateNotePatch`、`validateNoteQuery`、`validateNoteRecord` 外，校验层还导出可单独复用的字段校验器：

| 校验器 | 说明 |
| --- | --- |
| `validateNoteTitle(input, field?)` | 必填、非空白，折叠空白后 ≤ 200 字符 |
| `validateNoteContent(input, field?)` | 必填字符串（允许空字符串），统一换行后 ≤ 20000 字符 |
| `validateNoteTag(input, field?)` / `validateNoteTags(input, field?)` | 单个标签非空且折叠空白并转小写后 ≤ 32 字符；标签数组 ≤ 20 个并自动去重 |
| `validateNoteId(input)` | 裁剪首尾空白后校验长度与字符集格式 |
| `validateTimestamp(input, field?)` / `validateNoteTimestamps(input)` | 校验 ISO 8601 格式，以及 `updatedAt >= createdAt` 的顺序约束 |
| `validateNoteRecord(input)` | 校验完整持久化记录（含 `id` 与时间戳），`content` / `tags` 可省略并取默认值 |

每个校验问题均为 `{ field, message, code? }`，其中 `code` 取值：
`REQUIRED`、`INVALID_TYPE`、`EMPTY`、`TOO_LONG`、`TOO_MANY_ITEMS`、`OUT_OF_RANGE`、`INVALID_FORMAT`、`UNKNOWN_FIELD`。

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

## 错误处理

预期错误均继承自 `AppError`，包含稳定的 `code`、`details` 与可选 `cause`；可使用 `isAppError` 判断、使用 `serializeError` 转换为可序列化对象。

| 错误类 | code | 场景 |
| --- | --- | --- |
| `ValidationError` | `VALIDATION_ERROR` | 输入不合法；`issues` 列出 `{ field, message, code? }`，可用 `createValidationIssue` / `formatValidationIssues` 构建与格式化 |
| `NotFoundError` | `NOT_FOUND` | 笔记不存在或已被删除 |
| `ConflictError` | `CONFLICT` | 生成的 `id` 已存在，或写入阶段仓储报告 `DUPLICATE_ID` |
| `ServiceError` | `SERVICE_ERROR` | 服务编排中协作者抛出非应用层异常或违反仓储契约；`operation` 与 `details.operation` 标明失败步骤，`cause` 保留原始错误 |
| `StorageError` | `STORAGE_ERROR` | 文件读取 / 解析 / 校验 / 写入失败；`reason`（如 `EMPTY_FILE`、`PARSE_FAILED`、`WRITE_FAILED`）标识具体原因，`path` 与 `operation` 定位上下文 |
| `ConfigError` | `CONFIG_ERROR` | 环境变量或配置路径为空、格式错误、超出范围或包含非法字符；`option` 标明来源（如 `BAE_GIHONG_NOTES_LIMIT`） |

入口层还定义不继承 `AppError` 的 `CliUsageError`（`code: "CLI_USAGE"`），用于参数解析与命令分发错误；`classifyError` / `formatCliError` 将上述所有错误与未预期异常统一转换为 `{ category, code, statusCode, exitCode, message, lines, stderr }`，`writeCliError` 输出到 `stderr` 并返回退出码。

状态码与退出码：用法 / 配置 / 校验 `400`、未找到 `404`、冲突 `409`、服务 / 存储 / 未预期 `500`；成功退出码 `0`，失败退出码 `1`。

`stderr` 输出示例：

```text
# 用法错误（exit 1）
Error: unknown option: --wat
Run with --help for usage.

# 配置错误（exit 1）
[CONFIG_ERROR] BAE_GIHONG_NOTES_LIMIT must be between 1 and 200

# 校验错误（exit 1）
Invalid note draft
  - title: title is required

# 未找到（exit 1）
[NOT_FOUND] Note not found: missing-id
```

`ValidationError` 在构造时复制问题列表（包含 `code`），外部修改原始数组或问题对象不会影响已抛出的错误。`ValidationError`、`NotFoundError`、`ConflictError`、`ServiceError` 均支持通过可选 `cause` 保留底层原因。

可使用类型守卫 `isValidationError`、`isNotFoundError`、`isConflictError`、`isServiceError` 区分具体错误，或用 `mapServiceError(error, { operation, resource?, id?, mapDuplicateIdToConflict? })` 将协作者异常归一化为应用层错误。

`StorageError` 同样保留原始 `cause`，可通过 `isStorageError(error)` 判断，或使用 `serializeError` 输出包含 `details`（`reason` / `path` / `operation`）的结构化结果。

## 开发与测试约定

### 运行测试

```bash
# 运行全部测试（当前 137 个用例）
npm test

# 等价命令
node --test "tests/**/*.test.ts"

# 监听模式
npm run test:watch

# 运行单个测试文件
node --test tests/service.test.ts

# 可选类型检查（需本地安装 typescript 与 @types/node）
npx tsc -p tsconfig.json
```

### 原生 TypeScript 约束

项目由 Node.js 直接运行 `.ts` 文件（类型擦除），因此：

- 相对导入必须显式携带 `.ts` 扩展名
- 仅类型导入必须使用 `import type`（或 `import { type X }`）
- 只使用可擦除语法：不使用 `enum`、`namespace`、构造函数参数属性等
- 遵循 `tsconfig.json` 中的 `strict`、`verbatimModuleSyntax`、`erasableSyntaxOnly` 与 `noUncheckedIndexedAccess`

### 分层边界

- `src/core`、`src/errors`：不依赖其他业务模块，只包含类型、纯函数与错误类
- `src/config`、`src/validation`、`src/storage`：只依赖 `core` 与 `errors`，分别负责配置解析、输入校验与仓储实现
- `src/service`：依赖以上各层，编排流程（校验 → 领域逻辑 → 仓储），不直接操作文件系统
- `src/interfaces`：依赖 `service`、`config`、`storage`、`errors`，负责参数解析、错误分类与输出
- `src/index.ts`：公共 API 出口；`src/cli.ts`：进程入口，仅解析参数并调用服务
- 禁止反向依赖；核心逻辑不得直接引用存储实现

### 测试约定

- 测试文件放在 `tests/`，命名 `<模块>.test.ts`，使用 `node:test` 与 `node:assert/strict`，不引入第三方测试库
- 时间与 ID 通过 `clock` / `idGenerator` 注入，保证测试确定性
- 文件存储测试仅在 `tests/.tmp/`（已加入 `.gitignore`）内创建临时目录，并在结束后清理
- 新增或修改行为时，同步补充成功路径、边界条件与错误分支测试

### 发布前检查

每次发布前按顺序确认：

1. `npm test` 全部通过（当前 137 个用例，含回归与可重复性用例），且 `tests/.tmp/` 无残留临时文件
2. 可行时执行 `npx tsc -p tsconfig.json` 完成严格类型检查
3. `git status` 仅包含本次发布相关改动，不提交 `tests/.tmp/`、数据文件或临时日志
4. 如准备发版，将 `CHANGELOG.md` 的 `[Unreleased]` 整理为带版本号与日期的条目，并同步 `package.json` 版本号
5. 核对 `README.md`、`docs/usage.md`、`docs/architecture.md` 中的命令、环境变量、错误格式与用例数量是否与实现一致

### 变更流程

1. 明确改动所属分层，必要时先调整该层类型与接口
2. 实现逻辑与边界校验
3. 补充或更新测试，确保 `npm test` 全部通过
4. 更新 `README.md`、`docs/` 与 `CHANGELOG.md`

## 变更日志

见 [CHANGELOG.md](./CHANGELOG.md)。
