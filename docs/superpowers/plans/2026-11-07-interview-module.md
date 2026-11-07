# 面试模块 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在知识库助手中增加一个持久化的“面试模块” Tab，展示六个带日期和倒计时的面试准备任务，并支持第一模块的四个子 Todo。

**Architecture:** 将面试计划的类型、默认数据、存档规范化和日期计算放进无 DOM 的 `src/interview/interview-plan.ts`。`InterviewTabController` 只负责渲染和交互，通过回调保存状态；`KnowledgeBasePlugin` 将规范化后的计划放入既有插件数据设置中，`KnowledgeBaseView` 仅负责 Tab 注册和传递依赖。

**Tech Stack:** TypeScript strict mode、Obsidian ItemView/DOM helpers、Node test runner via `tsx`、esbuild、ESLint。

## Global Constraints

- 使用 npm 和现有 esbuild 构建链，不引入新的运行时依赖。
- 默认计划固定从 2026-11-07 开始，每个模块 8 天，截止日期依次为 11/14、11/22、11/30、12/08、12/16、12/24。
- 第一模块有 4 个可独立勾选的子 Todo，其余五个模块各有一个主 Todo。
- 计划状态保存到插件数据，关闭或重载 Obsidian 后保留。
- 倒计时按本地日期计算，并显示“还有 N 天”“今天截止”或“已逾期 N 天”。
- 不添加 AI 生成、通知推送、自动改期、重复任务或 Vault Markdown 存储。
- 所有新增 UI 文案使用句子大小写风格的中文短文案；所有 DOM 监听器通过视图生命周期清理。

## 文件结构与职责

- Create: `src/interview/interview-plan.ts` — 面试计划类型、默认值、规范化、不可变更新函数和日期倒计时。
- Create: `src/views/tabs/interview-tab.ts` — 面试 Tab 的渲染和交互控制器。
- Create: `tests/interview/interview-plan.test.ts` — 领域函数测试。
- Create: `tests/views/interview-tab.test.ts` — Tab 渲染与保存回调测试，复用每日计划测试的 MockElement 风格。
- Modify: `src/settings-model.ts` — 将 `interviewPlan` 加入可持久化设置，并在旧数据中补默认值。
- Modify: `src/views/knowledge-base-view.ts` — 增加 `interview` Tab、控制器实例和状态保存回调。
- Modify: `src/i18n/zh-CN.ts` — 增加 Tab、模块、按钮、日期和倒计时文案。
- Modify: `styles.css` — 增加六行任务、子 Todo、倒计时状态和窄侧栏响应式样式。
- Modify: `tests/settings/settings.test.ts` — 验证缺少面试字段的旧设置会补默认计划、部分存档会合并而不丢失完整默认结构。
- Modify: `README.md` — 在功能说明中补充面试模块和持久化行为。

### Task 1: 建立面试计划领域模型和日期函数

**Files:**
- Create: `src/interview/interview-plan.ts`
- Test: `tests/interview/interview-plan.test.ts`

**Interfaces:**
- Produces `InterviewSubtask`, `InterviewModule`, `InterviewPlanState`。
- Produces `DEFAULT_INTERVIEW_MODULES`, `createDefaultInterviewPlan()`。
- Produces `normalizeInterviewPlan(value: unknown): InterviewPlanState`。
- Produces `toggleInterviewModule(state, moduleId)`, `toggleInterviewSubtask(state, moduleId, subtaskId)`。
- Produces `updateInterviewModule(state, moduleId, patch)`，其中 patch 只能包含 `title`、`startDate`、`dueDate`。
- Produces `getInterviewCountdown(dueDate: string, today?: Date): { kind: 'upcoming' | 'due-today' | 'overdue'; days: number; label: string }`。

- [ ] **Step 1: Write failing tests for defaults, normalization, and countdown boundaries**

在 `tests/interview/interview-plan.test.ts` 写以下断言：

```ts
const plan = createDefaultInterviewPlan();
assert.equal(plan.modules.length, 6);
assert.deepEqual(plan.modules.map((module) => module.dueDate), [
  '2026-11-14', '2026-11-22', '2026-11-30',
  '2026-12-08', '2026-12-16', '2026-12-24',
]);
assert.equal(plan.modules[0]?.subtasks.length, 4);
assert.equal(plan.modules.slice(1).every((module) => module.subtasks.length === 0), true);
assert.equal(getInterviewCountdown('2026-11-14', new Date(2026, 10, 13)).label, '还有 1 天');
assert.equal(getInterviewCountdown('2026-11-14', new Date(2026, 10, 14)).label, '今天截止');
assert.equal(getInterviewCountdown('2026-11-14', new Date(2026, 10, 15)).label, '已逾期 1 天');
```

补充断言：`normalizeInterviewPlan(undefined)` 等于默认计划；部分模块存档会保留默认模块并覆盖已保存的标题/完成状态；非法日期字段回退到对应默认值；更新函数不修改原对象。

- [ ] **Step 2: Run the focused test and verify it fails**

Run: `npm test -- tests/interview/interview-plan.test.ts`

Expected: FAIL because `src/interview/interview-plan.ts` and its exported functions do not exist。

- [ ] **Step 3: Implement the minimal pure model**

使用 `YYYY-MM-DD` 字符串保存日期；用本地日期的 `Date(year, month, day)` 解析，并以 `Math.round((due - today) / 86400000)` 计算日历差。默认模块 ID 固定为 `basic-knowledge`、`fullstack-core`、`project-highlights`、`performance-engineering`、`database-basics`、`ai-agent`。`normalizeInterviewPlan` 只接受对象、模块数组和合法日期，未知模块忽略、缺失模块补默认值，返回全新的对象。

- [ ] **Step 4: Run the focused test and verify it passes**

Run: `npm test -- tests/interview/interview-plan.test.ts`

Expected: PASS。

- [ ] **Step 5: Commit the domain model**

```bash
git add src/interview/interview-plan.ts tests/interview/interview-plan.test.ts
git commit -m "feat: add interview plan domain model"
```

### Task 2: 将面试计划接入持久化设置

**Files:**
- Modify: `src/settings-model.ts:15-73`
- Modify: `tests/settings/settings.test.ts`

**Interfaces:**
- Consumes `InterviewPlanState` and `createDefaultInterviewPlan` from Task 1。
- Produces `KnowledgeBaseSettings.interviewPlan: InterviewPlanState`。
- `normalizeSettings` must call `normalizeInterviewPlan(data?.interviewPlan)` while preserving all existing provider normalization behavior。

- [ ] **Step 1: Add failing settings tests**

在现有设置测试中加入：

```ts
const normalized = normalizeSettings({});
assert.equal(normalized.interviewPlan.modules.length, 6);
assert.equal(normalized.interviewPlan.modules[0]?.subtasks.length, 4);

const partial = normalizeSettings({
  interviewPlan: {
    version: 1,
    startDate: '2026-11-07',
    modules: [{ id: 'basic-knowledge', completed: true, subtasks: [{ id: 'basic-1', text: '自定义', completed: true }] }],
  } as never,
});
assert.equal(partial.interviewPlan.modules[0]?.completed, true);
assert.equal(partial.interviewPlan.modules[0]?.subtasks[0]?.text, '自定义');
assert.equal(partial.interviewPlan.modules.length, 6);
```

- [ ] **Step 2: Run the settings test and verify it fails**

Run: `npm test -- tests/settings/settings.test.ts`

Expected: FAIL because the settings type and default object do not contain `interviewPlan`。

- [ ] **Step 3: Add the field and normalization**

Import the interview types and functions, add `interviewPlan` to `KnowledgeBaseSettings`, initialize it with `createDefaultInterviewPlan()` in `DEFAULT_SETTINGS`, and set `interviewPlan: normalizeInterviewPlan(data?.interviewPlan)` in `normalizeSettings`. Keep the returned state fresh so `DEFAULT_SETTINGS` is never mutated by UI changes。

- [ ] **Step 4: Run focused settings and domain tests**

Run: `npm test -- tests/settings/settings.test.ts tests/interview/interview-plan.test.ts`

Expected: PASS。

- [ ] **Step 5: Commit persistence wiring**

```bash
git add src/settings-model.ts tests/settings/settings.test.ts
git commit -m "feat: persist interview plan settings"
```

### Task 3: 实现面试 Tab 控制器

**Files:**
- Create: `src/views/tabs/interview-tab.ts`
- Create: `tests/views/interview-tab.test.ts`
- Modify: `src/i18n/zh-CN.ts`

**Interfaces:**
- Consumes Task 1 state types and update/countdown functions。
- Produces `InterviewTabController` with `render(container: HTMLElement, state: InterviewPlanState, save: (state: InterviewPlanState) => void): void`。
- `render` must be deterministic for the supplied state and must not call `loadData` or `saveData` directly。

- [ ] **Step 1: Write failing rendering tests**

复用 `tests/views/daily-plan-tab.test.ts` 的 MockElement 结构，扩展必要的 `options.attr`、`setText`、`type` 和事件记录能力。测试：渲染六个 `.interview-module-row`；第一行包含四个 `.interview-subtask`；显示“还有 1 天”“今天截止”“已逾期 1 天”边界文案；点击保存后的复选框事件调用 `save` 且不改变其他模块。

- [ ] **Step 2: Run the focused view test and verify it fails**

Run: `npm test -- tests/views/interview-tab.test.ts`

Expected: FAIL because the controller and i18n keys do not exist。

- [ ] **Step 3: Add concise Chinese UI copy**

在 `zhCN.tabs` 增加 `interview: '面试模块'`；在 `zhCN.interview` 增加 heading、description、reset、startDate、dueDate、completed、subtask、countdown labels、due-today 和 overdue 文案，以及六个模块标题和四个基础知识子 Todo 默认标题。

- [ ] **Step 4: Implement the controller**

渲染标题、说明、重置按钮和六个任务行。每行使用日期输入和文本输入，`change` 时调用不可变更新函数并执行 `save(next)`；复选框和第一行子 Todo 只更新对应项。渲染时将 `getInterviewCountdown(module.dueDate)` 转为状态 class。使用 `setInterval` 刷新倒计时时，控制器保存 interval ID，并在 `destroy()` 中清理；视图会在 `onClose` 调用 `destroy()`。

- [ ] **Step 5: Run the focused view test and verify it passes**

Run: `npm test -- tests/views/interview-tab.test.ts`

Expected: PASS。

- [ ] **Step 6: Commit the controller**

```bash
git add src/views/tabs/interview-tab.ts tests/views/interview-tab.test.ts src/i18n/zh-CN.ts
git commit -m "feat: render interview module tab"
```

### Task 4: 接入知识库助手 Tab 和插件保存链路

**Files:**
- Modify: `src/views/knowledge-base-view.ts:8-82`
- Modify: `src/main.ts:24-52`
- Modify: `src/i18n/zh-CN.ts`
- Modify: `tests/views/knowledge-base-view.test.ts` if present, otherwise create it using the existing view test harness。

**Interfaces:**
- Consumes `InterviewTabController` and `KnowledgeBaseSettings.interviewPlan`。
- `KnowledgeBaseView` keeps the controller instance while switching tabs and calls `plugin.saveSettings()` after state changes。

- [ ] **Step 1: Add failing integration assertions**

测试 Tab label 数量为 3、包含“面试模块”，默认 active Tab 仍为分类导航；切换到面试 Tab 时渲染六个任务行；控制器保存回调更新 `plugin.settings.interviewPlan` 并调用 `plugin.saveSettings()`。

- [ ] **Step 2: Run the view integration test and verify it fails**

Run: `npm test -- tests/views/knowledge-base-view.test.ts`

Expected: FAIL because `KnowledgeBaseTab` and tab label list currently only contain two entries。

- [ ] **Step 3: Wire the third Tab**

Import the controller and extend `KnowledgeBaseTab` to `'classification' | 'daily-plan' | 'interview'`。在构造函数中建立 `InterviewTabController`；Tab 列表增加 `['interview', zhCN.tabs.interview]`；active 为 `interview` 时调用 `render(body, plugin.settings.interviewPlan, async (state) => { plugin.settings.interviewPlan = state; await plugin.saveSettings(); })`。在 `onClose` 调用控制器 `destroy()`。

- [ ] **Step 4: Verify plugin load/save compatibility**

确认 `KnowledgeBasePlugin.loadSettings()` 通过 `normalizeSettings` 为旧插件数据补齐面试计划，`saveSettings()` 仍保存完整 settings 对象；不新增 Vault 文件、不改变现有命令和视图类型。

- [ ] **Step 5: Run integration and regression tests**

Run: `npm test -- tests/views/knowledge-base-view.test.ts tests/views/daily-plan-tab.test.ts tests/settings/settings.test.ts`

Expected: PASS。

- [ ] **Step 6: Commit Tab integration**

```bash
git add src/main.ts src/views/knowledge-base-view.ts src/i18n/zh-CN.ts tests/views/knowledge-base-view.test.ts
git commit -m "feat: add interview module tab"
```

### Task 5: 增加样式、说明和完整验证

**Files:**
- Modify: `styles.css`
- Modify: `README.md`

- [ ] **Step 1: Add the interview layout styles**

增加 `.interview-plan-*` 样式：桌面侧栏使用单列六行布局；任务行使用 `display: grid`，标题区、日期区和倒计时区在窄宽度下自动换行；`.is-due-today` 使用 warning 色，`.is-overdue` 使用 error 色，`.is-completed` 降低文字强调；子 Todo 使用缩进和独立复选框。所有颜色使用 Obsidian CSS variables。

- [ ] **Step 2: Document the feature**

在 README 的功能说明中加入：面试模块入口、六个默认模块、第一模块四个子 Todo、8 天默认排期、倒计时显示和状态持久化；说明“重置默认安排”会覆盖用户对面试计划的自定义修改。

- [ ] **Step 3: Run all tests**

Run: `npm test`

Expected: all tests pass。

- [ ] **Step 4: Run lint and production build**

Run: `npm run lint && npm run build`

Expected: ESLint exits 0，TypeScript typecheck exits 0，esbuild 生成当前项目要求的构建产物。

- [ ] **Step 5: Review the final diff**

Run: `git diff HEAD~5..HEAD --stat && git status --short`

确认只包含面试模块相关源码、测试、样式、README 和设计/计划文档；不提交 `node_modules/`、`main.js` 或其他生成文件。

- [ ] **Step 6: Commit final documentation and styling**

```bash
git add styles.css README.md
git commit -m "docs: document interview module"
```
