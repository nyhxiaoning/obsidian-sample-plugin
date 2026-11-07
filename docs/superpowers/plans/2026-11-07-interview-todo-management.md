# 面试模块 Todo 管理 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为六个面试模块增加可持久化的新建、完成和删除 Todo 能力。

**Architecture:** 扩展现有面试计划纯函数模型，允许默认子 Todo 与用户新增子 Todo 共存；视图控制器为每个模块渲染 Todo 列表和添加表单，并沿用现有 `plugin.settings.interviewPlan` 保存链路。日期、倒计时、三个 Tab 和已有入口保持不变。

**Tech Stack:** TypeScript、Obsidian DOM helpers、Node test runner、npm、esbuild。

## Global Constraints

- 第一模块默认保留 4 个 Todo；其余模块默认 Todo 列表为空。
- 六个模块都支持新增和删除 Todo，不设置数量上限。
- 空白文本不得创建 Todo。
- 新增、完成、删除结果通过现有 `saveSettings()` 持久化。
- 不改变模块日期、倒计时和现有三个 Tab 功能。

### Task 1: 扩展面试计划纯函数和存档规范化

**Files:**
- Modify: `src/interview/interview-plan.ts`
- Modify: `tests/interview/interview-plan.test.ts`

- [ ] 新增 `addInterviewSubtask(state, moduleId, text, id): InterviewPlanState`，trim 文本，空文本返回原状态；允许向任意模块追加 Todo。
- [ ] 新增 `removeInterviewSubtask(state, moduleId, subtaskId): InterviewPlanState`，只删除指定模块中的指定 Todo。
- [ ] 新增 `updateInterviewSubtask(state, moduleId, subtaskId, patch): InterviewPlanState`，至少支持 `text` 和 `completed`，空文本编辑保持原状态。
- [ ] 修改 `normalizeSubtasks`，保留默认子 Todo，并追加已保存且 ID 不属于默认列表的合法用户 Todo；过滤非法 ID、空文本和非布尔完成状态。
- [ ] 测试新增、空文本、删除、切换完成、跨模块隔离、用户 Todo 重载规范化和不可变性。
- [ ] 运行 `npm test -- tests/interview/interview-plan.test.ts`。
- [ ] 提交：`feat: support interview todo state management`。

### Task 2: 扩展面试 Tab UI

**Files:**
- Modify: `src/views/tabs/interview-tab.ts`
- Modify: `tests/views/interview-tab.test.ts`
- Modify: `styles.css`

- [ ] 为每个模块渲染全部子 Todo，每项包含复选框、文本和“删除”按钮。
- [ ] 为每个模块渲染文本输入和“新建 Todo”按钮；点击后调用 `addInterviewSubtask`，保存并重新渲染。
- [ ] 删除按钮调用 `removeInterviewSubtask`；复选框调用 `toggleInterviewSubtask`；空文本不调用保存。
- [ ] 保留现有模块完成、标题/日期编辑、倒计时和重置行为。
- [ ] 扩展 MockElement 测试覆盖六个模块均有添加控件、第一模块 4 个默认 Todo、其他模块新增/删除/完成操作和空文本保护。
- [ ] 增加添加区域和删除按钮的响应式样式，使用 Obsidian CSS variables。
- [ ] 运行面试领域和视图测试。
- [ ] 提交：`feat: add interview todo controls`。

### Task 3: 文档、全量验证和重新安装

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/plans/2026-11-07-interview-todo-management.md`

- [ ] README 补充六个模块均可新增/删除 Todo，第一模块默认 4 个 Todo，数据会持久化。
- [ ] 运行 `npm test`、`npm run lint`、`npm run build` 和 `git diff --check`。
- [ ] 将最新 `main.js`、`manifest.json`、`styles.css` 安装到 `/Users/henryheng/Code/personCode/obsidian_life/.obsidian/plugins/prompt-daily-todo/`，并校验文件一致。
- [ ] 重新生成压缩包 `/Users/henryheng/Code/personCode/obsidian-sample-plugin/dist/prompt-daily-todo-1.0.0.zip`。
- [ ] 确认工作树只保留预期提交和无误的生成文件。
