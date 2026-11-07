# 隐藏分类导航 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 从插件当前 UI 和入口中隐藏“分类导航”，同时保留分类源码和 Vault 数据。

**Architecture:** 保留分类服务和源码，只收窄 `KnowledgeBaseView` 的 Tab 集合为 `daily-plan` 与 `interview`，并从插件生命周期中移除知识库助手 Ribbon/命令注册。每日计划和面试模块的现有持久化链路不变。

**Tech Stack:** TypeScript、Obsidian API、Node test runner、npm、esbuild。

## Global Constraints

- 不删除 Vault 中任何文件夹、笔记或插件数据。
- 只隐藏“分类导航”Tab、知识库助手 Ribbon 图标和“打开知识库助手”命令。
- 保留“打开每日计划”命令、每日计划 Tab 和面试模块 Tab。
- 必须运行 `npm test`、`npm run lint` 和 `npm run build`。

### Task 1: 移除分类入口并更新回归测试

**Files:**
- Modify: `src/main.ts`
- Modify: `src/views/knowledge-base-view.ts`
- Modify: `tests/views/knowledge-base-view.test.ts`

- [ ] 删除 `KnowledgeBasePlugin.onload` 中知识库助手 Ribbon 和命令注册；保留每日计划入口。
- [ ] 将 `KnowledgeBaseTab` 收窄为 `'daily-plan' | 'interview'`，默认 active Tab 改为 `'daily-plan'`，移除分类 Tab 渲染分支和标签。
- [ ] 保留分类服务创建和分类源码，不删除相关模块。
- [ ] 更新集成测试，断言只有每日计划和面试两个 Tab，默认 Tab 为每日计划，分类入口和分类标签不存在。
- [ ] 运行 `npm test -- tests/views/knowledge-base-view.test.ts` 和 `npm run build`。
- [ ] 提交：`feat: hide classification navigation entry`。

### Task 2: 更新文档、构建并安装到目标 Vault

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-11-07-hide-classification-navigation.md`

- [ ] 更新 README，说明当前 UI 只提供每日计划速览和面试模块，分类源码仍保留但不作为当前入口。
- [ ] 运行全量 `npm test`、`npm run lint`、`npm run build` 和 `git diff --check`。
- [ ] 将构建后的 `main.js`、`manifest.json`、`styles.css` 安装到 `/Users/henryheng/Code/personCode/obsidian_life/.obsidian/plugins/prompt-daily-todo/`。
- [ ] 仅在目标插件目录已有同名文件时建立备份；不触碰 Vault 其他路径。
- [ ] 提交文档并确认工作树干净。
