# Changelog

本文件记录项目的重要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循语义化版本。

## [Unreleased]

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
