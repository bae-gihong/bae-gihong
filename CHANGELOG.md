# Changelog

本文件记录项目的重要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循语义化版本。

## [Unreleased]

### Added

- 回归测试 `tests/regression.test.ts`：覆盖排序 / 方向枚举在核心常量、校验、配置与 CLI 解析 / 帮助文本间的一致性，`cloneCheckedNotes` 自定义 `operation` / `reason` 元数据，文件仓储解析阶段错误上下文与连续重载可重复性，`withTempDir` 失败清理，入口错误分类对非应用异常与原型链键的防护，以及草稿 / 记录共享可选字段规范化（新增 7 个用例，共 137 个）。
- 文档 `docs/architecture.md`：补充分层与依赖方向图、模块职责表、CLI 启动 / 服务编排 / 存储写入三条核心流程、错误模型与状态码映射、校验模型、测试结构说明与扩展指南。
- 文档 `docs/usage.md`：补充环境要求与安装（零依赖、无需 `npm install`）、CLI 命令与参数语法参考、环境变量配置与示例、成功 / 失败输出示例与退出码说明、库 API 用法（仓储工厂、校验器、错误处理、配置解析与 `runCli`）、数据文件格式、校验规则速查与测试命令。
- 配置模块 `src/config/index.ts`：新增 `AppConfig`、`CliQueryConfig`、`CliConfigOverrides`、`ResolveCliConfigOptions`、`defaultConfig`、`resolveCliConfig`、`ENV_VARS`、`DEFAULT_NOTES_FILE`、`MAX_NOTES_FILE_PATH_LENGTH` 与 `ConfigError` / `isConfigError`；按「CLI 参数 > 环境变量 > 默认值」解析数据文件与 `list` 默认查询（`BAE_GIHONG_NOTES_FILE` / `LIMIT` / `OFFSET` / `SORT` / `ORDER`），并校验空路径、空字节、长度、整数、取值范围与枚举值。
- 入口错误处理 `src/interfaces/error_handler.ts`：新增 `CliUsageError`、`CLI_EXIT_CODES`、`ERROR_STATUS_CODES`、`classifyError`、`formatCliError`、`writeCliError` 及类型 `CliErrorCategory`、`CliExitCode`、`FormattedCliError`，统一输出用法提示、配置错误前缀、校验问题列表与 `[CODE] message` 格式，并映射状态码（400 / 404 / 409 / 500）。
- CLI 入口层 `src/interfaces/cli/`：`args.ts` 提供严格参数解析（`--flag=value`、`--` 终止符、未知 / 重复 / 缺值选项拒绝、按命令校验可用选项、`list` 最多一个 `--tag`、数字整数校验、`sort` / `order` 枚举校验与帮助文本），`run.ts` 提供可注入 IO / 环境变量 / 服务工厂的 `runCli`，`index.ts` 聚合导出；`src/cli.ts` 精简为委托 `runCli` 的薄入口。
- 测试：新增 `tests/config.test.ts`、`tests/error-handler.test.ts`、`tests/cli-entry.test.ts`，扩充 `tests/cli.test.ts`，覆盖配置优先级与全部非法配置分支、错误分类 / 状态码 / 输出格式、参数解析边界与 CLI 环境变量 / 用法错误行为（共 130 个用例）。
- 服务层请求校验模块 `src/validation/service_validation.ts`：新增 `validateCreateNoteRequest`、`validateGetNoteRequest`、`validateDeleteNoteRequest`、`validateUpdateNoteRequest`（合并 ID 与补丁问题）、`validateListNotesRequest`、`validateGeneratedNoteId`、`validateClockTimestamp` 与 `UpdateNoteRequest` 类型。
- 应用错误模块 `src/errors/application_errors.ts`：集中定义 `ValidationError`、`NotFoundError`、`ConflictError`、`ServiceError`、`serializeError`，新增错误守卫 `isValidationError`、`isNotFoundError`、`isConflictError`、`isServiceError` 与错误归一化函数 `mapServiceError`、`ServiceErrorContext`、`ServiceErrorOptions`、`ApplicationErrorOptions`；`AppErrorCode` 新增 `SERVICE_ERROR`。
- 测试：新增 `tests/service-validation.test.ts`，扩充 `tests/service.test.ts` 与 `tests/errors.test.ts`，覆盖多字段合并校验、非法时钟与 ID 生成器输出、仓库契约违约映射、`DUPLICATE_ID` 写入冲突映射、空集合与越界分页、删除后重建、错误守卫与 `mapServiceError`（共 103 个用例）。
- 核心模型 `src/core/note_model.ts`：集中定义标题、正文、标签、ID 与查询上限常量，新增 `NoteTimestamps` 值对象（`createNoteTimestamps`、`updateNoteTimestamps`）、`isIsoTimestamp`、`timestampToMillis`、`NOTE_ID_PATTERN` 与 `ISO_TIMESTAMP_PATTERN`。
- 结构化校验错误 `src/errors/validation_errors.ts`：`ValidationIssue` 增加可选 `code`（`ValidationIssueCode`），新增 `ValidationErrorDetails`、`createValidationIssue`、`copyValidationIssue`、`copyValidationIssues` 与 `formatValidationIssues`。
- 校验器 `src/validation/note_validator.ts`：新增字段级校验器 `validateNoteTitle`、`validateNoteContent`、`validateNoteTag`、`validateNoteTags`、`validateTimestamp`、`validateNoteTimestamps`，以及完整记录校验器 `validateNoteRecord`。
- 测试：新增 `tests/note-model.test.ts`，扩充 `tests/validation.test.ts` 与 `tests/errors.test.ts`，覆盖值对象、时间戳日历与闰年边界、ID 格式、字段级校验、结构化错误码与错误复制（71 个用例）。
- 存储错误模块 `src/errors/storage_errors.ts`：`StorageError` 增加 `reason`（`StorageErrorReason`）、`path`、`operation` 字段及 `details` 派生，新增 `createStorageErrorDetails`、`isStorageError`、`isFileNotFoundError`、`wrapStorageError`。
- 基础错误模块 `src/errors/app_error.ts`：抽出 `AppError`、`AppErrorCode`、`AppErrorOptions` 与 `isAppError`，解除错误模块间的循环依赖。
- 存储仓库抽象 `src/storage/repository.ts`：`NoteRepository` 增加可选 `replaceAll(notes)` 批量替换约定；新增 `isNoteLike` 结构守卫、`cloneCheckedNotes` 批校验（拒绝非法记录与重复 `id`）与 `cloneNotes`。
- 存储工厂 `createNoteRepository` 与 `createTempFilePath`（`src/storage/index.ts`、`src/storage/file.ts`）：按是否提供 `filePath` 选择文件实现或内存默认实现。
- 测试：新增 `tests/storage-repository.test.ts`，扩充 `tests/storage-file.test.ts` 与 `tests/errors.test.ts`，覆盖空文件、损坏数据原因分类、临时文件清理、写入/删除/批量替换回滚、记录守卫与工厂选择（共 84 个用例）。

### Changed

- 清理重复逻辑：排序字段与方向枚举统一定义为 `NOTE_SORT_FIELDS` / `NOTE_SORT_ORDERS` 并由查询校验、配置解析、CLI 解析与帮助文本共同复用；配置枚举解析合并为泛型 `parseEnumConfig` 与 `resolveEnvValue`；入口错误分类改为 `APP_ERROR_CATEGORIES` 单表映射并对 `code` 做自有属性校验；校验器抽出 `runFieldValidation` 与可选字段读取辅助函数。
- 统一实现细节：`FileNoteRepository` 复用带 `operation` 选项的 `cloneCheckedNotes` 完成条目与重复 `id` 校验（保留 `parse` 阶段上下文）；`NoteService` 合并时钟与 ID 生成器错误映射辅助函数；`mapServiceError` 复用 `ConflictError` 默认消息；CLI 参数解析直接使用 `NoteSortField` / `SortOrder` 类型，`runCli` 移除多余断言与宽松补丁类型。
- README 新增发布前检查清单并补充共享排序枚举约定，更新测试文件数与用例数；同步 `docs/architecture.md` 与 `docs/usage.md` 的测试结构说明与用例数量（137 个）。
- README 重组为项目门户：新增文档导航、环境要求与安装、快速开始（`npm start` 与 `node src/cli.ts`）、`docs/` 目录说明、架构边界摘要、CLI 配置与命令速查、错误行为与 `stderr` 输出示例、测试命令（130 个用例）与变更流程，并将详细示例下沉到 `docs/usage.md` 与 `docs/architecture.md`。
- 合并 `CHANGELOG.md` 中多轮重复的“更新 README”条目为一条汇总记录，并按 Added / Changed / Fixed 分类补全本次文档改动。
- `AppErrorCode` 新增 `CONFIG_ERROR`；`src/index.ts` 导出配置模块（`ConfigError`、`resolveCliConfig`、`ENV_VARS` 等）、入口错误处理（`classifyError`、`formatCliError`、`writeCliError`、状态码与退出码常量）与 CLI 解析 / `runCli` 公共 API。
- `src/cli.ts` 不再内联参数解析与错误打印，改为调用 `src/interfaces/cli/run.ts` 的 `runCli` 并以返回的退出码设置 `process.exitCode`；帮助文本补充全部环境变量与默认值说明。
- `list` 在未显式传入查询选项时应用配置默认的 `limit` / `offset` / `sort` / `order`，CLI 标志优先于环境变量。
- 多轮同步更新 README：补充目录结构、依赖方向、CLI 参数与配置说明（`ConfigError`、`CliUsageError` 与状态码 / 退出码约定）、服务层用例与边界处理、服务层校验器、存储行为约定与存储错误细分表、校验规则与字段级校验器说明以及结构化错误与错误处理表。
- `NoteService` 用例编排重构：`createNote`、`getNote`、`updateNote`、`deleteNote`、`listNotes` 统一通过服务层校验器校验输入，并在读取时钟 / ID 生成器 / 仓储时统一映射错误；写入路径的 `StorageError`（`reason: "DUPLICATE_ID"`）转为带 `cause` 的 `ConflictError`，读取 / 解析阶段的存储错误保持原样传播，协作者非应用层异常与仓储契约违约包装为带 `operation` / `cause` 的 `ServiceError`。
- `updateNote` 在应用补丁后校验时间戳顺序，时钟回退产生 `updatedAt < createdAt` 时抛出 `ValidationError` 且不写入仓储；`deleteNote` 对非布尔返回值报 `ServiceError`；`listNotes` 校验仓储返回的数组与记录结构。
- `ValidationError`、`NotFoundError`、`ConflictError` 构造函数支持可选 `cause`，保持原有参数签名兼容。
- `src/errors/index.ts` 改为重导出 `application_errors.ts` 的公共类型与函数，原有导入路径与导出名称保持兼容；`src/validation/index.ts` 与 `src/index.ts` 导出新增的服务层校验器、错误类型、守卫与 `mapServiceError`。
- `FileNoteRepository` 写入流程改为「唯一临时文件 + `writeFile` + `fsync` + 原子重命名」，失败时关闭句柄并清理临时文件；读取失败、空文件、解析失败、格式不支持、数据损坏、重复 `id` 分别以对应 `reason` 包装为 `StorageError`，保留原始 `cause`。
- `FileNoteRepository` 新增 `replaceAll` 原子批量替换并在持久化失败时恢复整个缓存快照；`save` 在写入前校验记录结构，非法记录以 `INVALID_INPUT` 拒绝且不触碰磁盘。
- `InMemoryNoteRepository` 新增 `replaceAll` 与 `save` 输入校验，行为与文件实现保持一致。
- `src/errors/index.ts` 改为聚合出口，`StorageError` 及相关类型迁移至 `storage_errors.ts`，原有导入路径与导出名称保持兼容；`src/index.ts` 新增存储工厂、错误辅助函数与类型导出。
- `validateNoteId` 新增字符集与格式校验；时间戳校验校验真实日历日期、闰年、时区偏移及 `updatedAt >= createdAt` 顺序。
- `src/core/note.ts`、`src/validation/index.ts` 调整为聚合出口，实体构建与字段校验实现迁移至 `note_model.ts`、`note_validator.ts`，原有导出路径保持兼容。
- 校验问题补充机器可读 `code`；`ValidationError` 复制问题时保留 `code` 且不再污染原始对象。
- `src/index.ts` 导出新增的模型常量、时间戳工具、校验器与错误辅助函数。

### Fixed

- 修正文档中缺失或易误解的说明：明确环境变量一旦设置为空字符串或纯空白会触发 `ConfigError`（不会被当作未设置），安装与运行无需 `npm install`，`--file` 可位于命令前后，`delete` 输出 `{ "deleted": "<id>" }`。
- 在 README 与 `docs/usage.md` 中补充与实现一致的错误输出示例（用法、配置、校验、未找到）与状态码 / 退出码对照，并补全 `Fixed` 分类记录。

## [0.1.0] - 2026-12-16

### Added

- 建立分层模块目录：`src/core`、`src/errors`、`src/validation`、`src/storage`、`src/service`、`src/index.ts`、`src/cli.ts` 与 `tests/`。
- 领域层：笔记规范化、`createNote`、`applyNotePatch`、`matchesQuery`、`sortNotes`、`queryNotes`（过滤、排序、分页）及防御性拷贝。
- 校验层：`validateNoteDraft`、`validateNotePatch`、`validateNoteQuery`、`validateNoteId`，拒绝未知字段并限制长度、标签数量与分页范围。
- 错误层：`AppError`、`ValidationError`、`NotFoundError`、`ConflictError`、`StorageError`，以及 `isAppError`、`serializeError`。
- 存储层：`NoteRepository` 接口、`InMemoryNoteRepository` 与 `FileNoteRepository`（懒加载、原子写入、串行写入队列、格式校验、失败回滚）。
- 服务层：`NoteService` 编排校验、仓储、可注入时钟 `Clock` 与 ID 生成器 `IdGenerator`。
- 命令行入口：`create`、`list`、`get`、`update`、`delete` 子命令，统一 JSON 输出与非零退出码错误处理。
- 测试：53 个 `node:test` 用例，覆盖错误层、校验层、领域逻辑、内存与文件存储、服务层及 CLI 冒烟测试。
- 工程配置：`package.json`（ESM、原生 TypeScript 与测试脚本）、`tsconfig.json`（`noEmit` 严格配置，启用 `verbatimModuleSyntax` 与 `erasableSyntaxOnly`）、`.gitignore`。
- 文档：README 补充目录结构、依赖方向、CLI 与库用法、校验规则、错误说明及开发测试约定。

### Changed

- 将 README 的占位描述替换为完整的项目说明与使用文档。
- 将原有零散活动记录整理为结构化变更日志。
