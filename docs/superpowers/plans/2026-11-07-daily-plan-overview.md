# 每日计划速览 Implementation Plan

> **For agentic workers:** Execute this plan task-by-task with tests and checkpoints.

**Goal:** 保留分类导航并新增一个不持久化的每日计划速览，按四个分组管理 Todo，每组最多 3 条。

**Architecture:** 新增独立的 `DailyPlanTabController` 和内存状态纯函数；`KnowledgeBaseView` 只保留分类导航与每日计划两个入口。每日计划只由当前视图实例持有，不调用插件数据存储、不读写 Vault。

**Tech Stack:** TypeScript、Obsidian DOM API、Node test runner、esbuild、ESLint。

## Global Constraints

- 使用 npm 和现有 esbuild 构建流程。
- Todo 只存放在内存，不调用 `loadData`/`saveData`，不写入 Vault。
- 每组最多 3 条 Todo，分组固定为工作、学习、家庭、其他。
- 分类导航现有 README、Tab 切换和折叠能力保持不变。
- 不删除其他模块文件，只移除知识库助手中的旧 Tab 入口。

---

### Task 1: 建立每日计划内存状态

**Files:**
- Create: `src/views/tabs/daily-plan-tab.ts`
- Test: `tests/views/daily-plan-tab.test.ts`

**Interfaces:**
- Produces `DailyPlanCategory`, `DailyPlanTodo`, `DailyPlanState`。
- Produces `createDailyPlanState`, `addDailyPlanTodo`, `updateDailyPlanTodo`, `toggleDailyPlanTodo`, `removeDailyPlanTodo`。
- 每个操作都返回新状态或安全地拒绝无效操作，不产生文件或存储副作用。

- [ ] 写测试：初始化包含四个空分组；新增最多三条；第四条被拒绝；编辑、完成、删除按 id 生效。
- [ ] 运行 `npm test -- tests/views/daily-plan-tab.test.ts`，确认新接口测试失败。
- [ ] 实现固定分组、唯一 id、三条上限和不可变状态操作。
- [ ] 重新运行目标测试，确认通过。

### Task 2: 实现每日计划速览界面

**Files:**
- Modify: `src/views/tabs/daily-plan-tab.ts`
- Modify: `styles.css`
- Test: `tests/views/daily-plan-tab.test.ts`

**Interfaces:**
- `DailyPlanTabController.render(container)` 渲染当天日期、四个分组、新增输入、Todo 编辑/完成/删除控件。
- 组件状态只保存在 controller 实例内；render 不加载或保存任何数据。

- [ ] 写渲染测试：显示四个分组、每组新增入口、达到三条后禁用新增入口、完成态有 CSS 类、界面不出现 AI/规则/索引字段。
- [ ] 运行目标测试确认新增渲染断言失败。
- [ ] 使用 Obsidian `createEl`/`createDiv` 实现表单事件和局部重渲染；日期只生成当前展示文本。
- [ ] 增加分组卡片、Todo 行、完成态和响应式布局样式。
- [ ] 运行目标测试确认通过。

### Task 3: 收缩知识库助手入口

**Files:**
- Modify: `src/views/knowledge-base-view.ts`
- Modify: `src/i18n/zh-CN.ts`
- Modify: `tests/views/knowledge-base-view.test.ts` if present, otherwise add focused assertions to existing view tests.

**Interfaces:**
- `KnowledgeBaseTab` 仅保留 `'classification' | 'daily-plan'`。
- 顶部 Tab 仅显示“分类导航”和“每日计划速览”。
- `KnowledgeBaseView` 持有一个 `DailyPlanTabController` 实例，使两个 Tab 切换时内存状态不丢失。

- [ ] 写测试或扩展现有测试，确认旧四个 Tab 不再渲染、每日计划入口存在。
- [ ] 移除旧 Tab 的渲染分支和不再用于两个入口的上下文传递；保留其他模块文件以避免影响共享服务。
- [ ] 更新中文 UI 文案。
- [ ] 运行相关测试确认通过。

### Task 4: 完整验证与安装验证

**Files:**
- Modify: no source files unless verification exposes a defect.

- [ ] 运行 `npm test`。
- [ ] 运行 `npm run build`。
- [ ] 运行 `npm run lint`，确认 0 errors。
- [ ] 运行 `git diff --check`。
- [ ] 将构建产物同步到测试 Vault 插件目录并重新加载 Obsidian。
- [ ] 验证只显示两个入口、四个分组、单组最多三条，且重载后计划清空。
- [ ] 提交实现变更。
