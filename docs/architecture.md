# 架构说明

本文档描述 `bae-gihong` 的分层结构、模块边界、核心流程与错误模型。使用方式与命令示例见 [usage.md](./usage.md)，项目入口与快速开始见 [README.md](../README.md)。

## 设计目标

- **零第三方依赖**：运行时只用 Node.js 内置模块，Node.js 直接运行 TypeScript（类型擦除），无需构建步骤。
- **清晰分层**：领域逻辑、校验、存储、服务编排与入口适配彼此隔离，内层不得反向依赖外层。
- **可预测的错误行为**：所有预期错误继承自 `AppError`，携带稳定 `code` 与结构化 `details`；入口层统一映射状态码与退出码。
- **可测试性**：时间与 ID 通过 `Clock` / `IdGenerator` 注入；存储通过 `NoteRepository` 接口替换；入口层 `runCli` 支持注入 IO、环境变量与服务工厂。

## 分层与依赖方向

```text
┌─────────────────────────────────────────────────────────────┐
│  cli.ts（进程薄入口） / index.ts（公共 API 出口）            │
└───────────────────────────┬─────────────────────────────────┘
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  interfaces/  入口适配层                                     │
│    error_handler.ts   错误分类、状态码 / 退出码、可读输出    │
│    cli/args.ts        严格参数解析与帮助文本                 │
│    cli/run.ts         runCli：配置加载 → 命令执行 → 渲染     │
└───────────────────────────┬─────────────────────────────────┘
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  service/  应用服务层（NoteService）                         │
│    用例编排：校验 → 协作者调用 → 领域逻辑 → 持久化           │
└───────────────────────────┬─────────────────────────────────┘
                            ▼
┌───────────────────────────┴─────────────────────────────────┐
│  config/          validation/          storage/             │
│  配置解析与校验    外部输入校验与规范化  NoteRepository 实现  │
└───────────────────────────┬─────────────────────────────────┘
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  core/  领域模型与纯函数      errors/  统一错误体系          │
│  不依赖任何其他业务模块                                      │
└─────────────────────────────────────────────────────────────┘
```

依赖方向（箭头表示「可依赖」）：

```text
errors / core  <-  config / validation / storage  <-  service  <-  interfaces/cli  <-  cli.ts / index.ts
```

约束：

- `core`、`errors` 不引用其他业务模块；`errors` 内部由 `app_error.ts` 提供基类，`application_errors.ts`、`storage_errors.ts`、`validation_errors.ts` 分别扩展，避免循环依赖。
- `config`、`validation`、`storage` 只依赖 `core` 与 `errors`。
- `service` 编排上述各层，但不直接操作文件系统（文件读写全部封装在 `FileNoteRepository` 中）。
- `interfaces` 是唯一接触 `process`、`console` / `stdout` / `stderr` 的层；`runCli` 通过注入的 IO 输出，便于测试。
- `src/index.ts` 仅做聚合导出；`src/cli.ts` 仅委托 `runCli` 并设置 `process.exitCode`。
- 相对导入必须显式带 `.ts` 扩展名；仅类型导入必须使用 `import type`；只使用可擦除语法（无 `enum`、`namespace`、构造函数参数属性）。

## 模块职责

| 模块 | 核心文件 | 职责 |
| --- | --- | --- |
| `core` | `types.ts` | `Note`、`NoteDraft`、`NotePatch`、`NoteQuery`、`NotePage`、`Clock`、`IdGenerator` 等类型 |
| | `note_model.ts` | 字段上限与格式常量（`MAX_TITLE_LENGTH`、`NOTE_ID_PATTERN`、`NOTE_SORT_FIELDS`、`NOTE_SORT_ORDERS` 等）、`NoteTimestamps` 值对象、`normalizeTitle` / `normalizeContent` / `normalizeTag` / `normalizeTags`、`createNote`、`applyNotePatch`、`cloneNote`、`isIsoTimestamp`、`timestampToMillis` |
| | `note.ts` | `matchesQuery`、`sortNotes`、`queryNotes`（过滤 / 排序 / 分页），并重导出 `note_model.ts` 的公共 API |
| `errors` | `app_error.ts` | `AppError` 基类、`AppErrorCode`、`isAppError` |
| | `application_errors.ts` | `ValidationError`、`NotFoundError`、`ConflictError`、`ServiceError`、错误守卫、`mapServiceError`、`serializeError` |
| | `storage_errors.ts` | `StorageError`（`reason` / `path` / `operation`）、`StorageErrorReason`、`isStorageError`、`isFileNotFoundError`、`wrapStorageError` |
| | `validation_errors.ts` | `ValidationIssue`、`ValidationIssueCode`、`createValidationIssue`、`copyValidationIssue(s)`、`formatValidationIssues` |
| `validation` | `note_validator.ts` | 字段级校验器、组合校验器（草稿 / 补丁 / 查询 / 完整记录） |
| | `service_validation.ts` | 服务层用例请求校验：`validateCreateNoteRequest`、`validateUpdateNoteRequest`（合并 ID 与补丁问题）、`validateGetNoteRequest`、`validateDeleteNoteRequest`、`validateListNotesRequest`、`validateGeneratedNoteId`、`validateClockTimestamp` |
| `storage` | `repository.ts` | `NoteRepository` 接口、`isNoteLike` 结构守卫、`cloneNotes` / `cloneCheckedNotes`（拒绝非法记录与重复 `id`） |
| | `memory.ts` | `InMemoryNoteRepository`：懒加载快照、防御性拷贝、`replaceAll` |
| | `file.ts` | `FileNoteRepository`：JSON 文件懒加载与校验、唯一临时文件 + `fsync` + 原子重命名、串行写队列、失败回滚、`replaceAll`、`createTempFilePath` |
| | `index.ts` | 工厂 `createNoteRepository({ filePath?, initialNotes? })` 与导出聚合 |
| `service` | `note-service.ts` | `NoteService` 用例编排、边界处理、协作者错误映射；`systemClock`、`createRandomIdGenerator` |
| `config` | `index.ts` | `AppConfig`、`defaultConfig`、`resolveCliConfig`（CLI 参数 > 环境变量 > 默认值）、`ENV_VARS`、`ConfigError` / `isConfigError` |
| `interfaces` | `error_handler.ts` | `CliUsageError`、`classifyError`、`formatCliError`、`writeCliError`、`ERROR_STATUS_CODES`、`CLI_EXIT_CODES` |
| | `cli/args.ts` | `parseCliArgs`、`HELP_TEXT`：`--flag=value`、`--` 终止符、未知 / 重复 / 缺值 / 不适用选项拒绝 |
| | `cli/run.ts` | `runCli`：解析参数 → 加载配置 → 构造服务 → 执行命令 → 输出 JSON 或错误，返回退出码 |
| 入口 | `src/index.ts` | 公共 API 聚合导出 |
| | `src/cli.ts` | 进程入口薄封装：`process.exitCode = runCli()` |

## 核心流程

### 1. CLI 启动流程

```text
node src/cli.ts ...
  └─ cli.ts
       └─ runCli(argv, options)
            ├─ parseCliArgs：语法 / 选项 / 枚举 / 整数校验 → 命中帮助则打印并返回 0
            ├─ resolveCliConfig：合并 CLI 覆盖 + 环境变量 + 默认值 → ConfigError 可在此抛出
            ├─ createNoteRepository({ filePath }) → FileNoteRepository
            ├─ new NoteService({ repository })
            ├─ 分派子命令（create / list / get / update / delete）
            │    ├─ 成功：JSON.stringify 输出到 stdout，返回 0
            │    └─ 失败：抛出 ValidationError / NotFoundError / ConflictError / ServiceError / StorageError
            └─ catch：classifyError → formatCliError → 写入 stderr → 返回 1
```

- 成功输出统一为 JSON：`create` 返回笔记对象、`get` / `update` 返回笔记对象、`list` 返回 `{ items, total, limit, offset }`、`delete` 返回 `{ deleted: "<id>" }`。
- `--help` / `-h` 输出帮助文本并以退出码 `0` 结束。
- 退出码只有两种：`0` 成功，`1` 任何失败。状态码映射（`400 / 404 / 409 / 500`）保留在 `FormattedCliError.statusCode` 中，供 HTTP 适配层复用。

### 2. 服务层用例编排

`NoteService` 的每个用例都遵循同一模式：

```text
校验请求（service validation）
  → 读取协作者（Clock / IdGenerator / NoteRepository）
  → 领域操作（createNote / applyNotePatch / queryNotes）
  → 持久化（save / deleteById）
  → 返回防御性拷贝
```

错误归一化规则（`mapServiceError`）：

- 已是 `AppError` 的错误原样传播（包括 `ValidationError`、`NotFoundError`、`ConflictError`、`StorageError`）。
- 仅写入路径（`createNote` / `updateNote` 保存阶段）遇到 `StorageError.reason === "DUPLICATE_ID"` 时映射为带 `cause` 的 `ConflictError`；读取 / 解析阶段的 `DUPLICATE_ID` 仍以 `StorageError` 返回。
- 协作者抛出非应用层异常，或仓储违反契约（`list` / `findById` 返回非法记录、`deleteById` 返回非布尔值等）时，包装为带 `operation` 与 `cause` 的 `ServiceError`。

边界行为：

| 边界场景 | 行为 |
| --- | --- |
| `updateNote` 传入非法 ID 且补丁也非法 | 一次性合并为单个 `ValidationError`（`issues` 同时包含 ID 与补丁问题） |
| 时钟倒退出 `updatedAt < createdAt` | `ValidationError`，原记录不被修改、不写入仓储 |
| 空仓库或 `offset` 超出总数 | `listNotes` 返回 `items: []` 且保留正确的 `total` |
| 删除后重建同 ID | 不保留残留状态，可重新创建 |
| 重复删除 / 目标不存在 | `NotFoundError` |
| ID 生成器产生已存在 ID 或写入冲突 | `ConflictError` |

### 3. 存储层流程

`FileNoteRepository`：

1. **懒加载**：首次读取 / 写入时读取数据文件；`ENOENT` 视为空仓库。
2. **加载校验**：校验顶层结构、`version === 1`、条目字段类型与 `id` 唯一性；对应失败分别抛出 `reason` 为 `EMPTY_FILE`、`PARSE_FAILED`、`UNSUPPORTED_FORMAT`、`CORRUPT_DATA`、`DUPLICATE_ID`、`READ_FAILED` 的 `StorageError`，不覆盖原文件。
3. **原子写入**：同一实例内写操作串行执行；先写入唯一临时文件，`fsync` 后重命名覆盖目标文件；失败时关闭句柄并清理临时文件。
4. **失败回滚**：保存 / 删除 / `replaceAll` 持久化失败时，将内存缓存恢复到操作前的完整快照，保证缓存与磁盘一致。
5. **防御性拷贝**：所有读写均返回深拷贝，外部修改不会影响仓库内部状态。

`InMemoryNoteRepository` 与文件实现共享相同契约：`replaceAll(notes)` 批量替换；`save` / `replaceAll` 拒绝非法记录与重复 `id`（`StorageError`，`reason: "INVALID_INPUT"`）。

假定单进程单写者；不支持多进程并发写同一文件。

## 错误模型

所有预期错误继承自 `AppError`，具有 `code`、`details`、可选 `cause` 与 `message`；未预期异常保持原样，由入口层分类为 `UNEXPECTED`。

| 错误类 | `code` | 入口状态码 | 说明 |
| --- | --- | --- | --- |
| `CliUsageError`（不继承 `AppError`） | `CLI_USAGE` | 400 | 参数语法、未知 / 重复 / 缺值 / 不适用选项、非法数字或枚举、命令缺失 |
| `ConfigError` | `CONFIG_ERROR` | 400 | 环境变量或配置值非法；`option` 标明来源（如 `BAE_GIHONG_NOTES_LIMIT`） |
| `ValidationError` | `VALIDATION_ERROR` | 400 | 输入不合法；`issues` 为 `{ field, message, code? }` 列表 |
| `NotFoundError` | `NOT_FOUND` | 404 | 笔记不存在或已删除 |
| `ConflictError` | `CONFLICT` | 409 | 生成的 `id` 已存在，或写入阶段 `DUPLICATE_ID` |
| `ServiceError` | `SERVICE_ERROR` | 500 | 协作者异常或仓储契约违约；`operation` 标识失败步骤 |
| `StorageError` | `STORAGE_ERROR` | 500 | 文件读取 / 解析 / 校验 / 写入失败；`reason` + `path` + `operation` |
| 其他异常 | `UNEXPECTED` | 500 | 未被归类的异常，入口层输出可读文本并返回退出码 `1` |

`STORAGE_ERROR` 状态码映射在入口层为 500（与 `ServiceError` 一致）。`ValidationIssue.code` 取值：`REQUIRED`、`INVALID_TYPE`、`EMPTY`、`TOO_LONG`、`TOO_MANY_ITEMS`、`OUT_OF_RANGE`、`INVALID_FORMAT`、`UNKNOWN_FIELD`。

错误处理工具：

- 类型守卫：`isAppError`、`isValidationError`、`isNotFoundError`、`isConflictError`、`isServiceError`、`isStorageError`、`isFileNotFoundError`、`isConfigError`、`isCliUsageError`。
- 转换与输出：`serializeError`（可序列化结构）、`mapServiceError`（协作者错误归一化）、`wrapStorageError`（避免重复包装）、`classifyError` / `formatCliError` / `writeCliError`（入口输出）。

## 校验模型

| 层级 | 入口 | 关注点 |
| --- | --- | --- |
| 字段级 | `validateNoteTitle`、`validateNoteContent`、`validateNoteTag`、`validateNoteTags`、`validateNoteId`、`validateTimestamp`、`validateNoteTimestamps` | 单字段类型、空值、长度、数量、格式、日历与顺序 |
| 组合级 | `validateNoteDraft`、`validateNotePatch`、`validateNoteQuery`、`validateNoteRecord` | 未知字段拒绝、默认值填充、跨字段约束（如 `updatedAt >= createdAt`） |
| 服务级 | `validateCreateNoteRequest`、`validateUpdateNoteRequest`、`validateGetNoteRequest`、`validateDeleteNoteRequest`、`validateListNotesRequest`、`validateGeneratedNoteId`、`validateClockTimestamp` | 用例语义与错误消息上下文（如合并 ID 与补丁问题、固定时钟字段 `now`） |

校验器一次收集全部问题并抛出 `ValidationError`；`ValidationError` 构造时复制问题列表与问题对象，外部修改原始数组不会影响已抛出的错误。

## 测试结构

```text
tests/
  helpers.ts                 临时目录、可注入时钟、顺序 ID、样例笔记
  errors.test.ts             错误层：基类、守卫、序列化、存储错误原因
  error-handler.test.ts      入口错误分类、状态码 / 退出码、格式化输出
  note-model.test.ts         领域模型：规范化、时间戳、打补丁、排序过滤分页
  core-note.test.ts          核心笔记纯函数
  validation.test.ts         字段级 / 组合级校验器与结构化错误码
  service-validation.test.ts 服务层请求校验器
  service.test.ts            NoteService 用例与边界、错误映射
  storage-repository.test.ts 仓储契约与记录守卫
  storage-memory.test.ts     内存仓储
  storage-file.test.ts       文件仓储：懒加载、损坏数据、原子写入、回滚
  config.test.ts             配置优先级与非法配置分支
  cli.test.ts                CLI 冒烟与命令行为
  cli-entry.test.ts          runCli 注入 IO / 环境变量 / 服务工厂
  regression.test.ts         回归与可重复性：共享枚举、解析元数据、错误分类防护与失败清理
```

- 使用 Node.js 内置 `node:test` 与 `node:assert/strict`，零测试依赖。
- 文件存储测试只在 `tests/.tmp/`（已加入 `.gitignore`）内创建临时目录并在结束后清理。
- 当前共 137 个测试用例，全部通过。

## 扩展指南

### 新增领域字段

1. 在 `core/types.ts` 与 `core/note_model.ts` 增加类型、常量、规范化与默认值。
2. 在 `validation/note_validator.ts` 增加字段校验；必要时在 `validation/service_validation.ts` 补充用例校验。
3. 在 `storage/repository.ts` 的 `isNoteLike` / 加载校验中同步结构约束，并在 `file.ts` 的加载校验中加入字段校验。
4. 补充 `note-model`、`validation`、`storage-*`、`service` 测试，并更新 [usage.md](./usage.md) 中的校验规则表。

### 新增 CLI 子命令

1. 在 `interfaces/cli/args.ts` 的 `CliCommand` 与选项白名单中加入新命令及其合法选项，更新 `HELP_TEXT`。
2. 在 `interfaces/cli/run.ts` 中分派新命令并复用 `NoteService` 或新增服务方法。
3. 为新命令补充用法错误、成功输出与失败分类测试；同步更新 [usage.md](./usage.md) 与 `CHANGELOG.md`。

### 新增存储实现

1. 在 `storage/` 中实现 `NoteRepository` 接口，遵守防御性拷贝、输入校验与错误 `reason` 约定。
2. 视需要在 `storage/repository.ts` 补充结构守卫，并在 `storage/index.ts` 的工厂中暴露选择逻辑。
3. 复用 `tests/helpers.ts` 编写契约测试，覆盖空集合、重复 `id`、非法记录、批量替换与失败场景。
