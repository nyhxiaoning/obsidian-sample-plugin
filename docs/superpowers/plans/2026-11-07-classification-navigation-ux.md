# Classification navigation UX implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make classification navigation start with the Vault root `README.md`, provide a default entry plus three explicit first-level system tabs, support collapsible README guidance, and expose a clear `AI 分析当前分类` action for the selected file.

**Architecture:** Keep `ClassificationTabController` as the owner of browsing and AI state. Add a nullable first-level selection separate from the existing drill-down segments, render fixed tabs from the classification tree, and reuse the existing tree service's README fallback. Render guidance as a native disclosure section and preserve the current AI upload confirmation, stale-response protection, move preview, and confirmation flow.

**Tech Stack:** TypeScript, Obsidian DOM helpers, existing classification tree/AI services, Node test runner, esbuild, ESLint.

## Global Constraints

- The initial view activates `默认选择` and shows the Vault root `README.md` expanded.
- Fixed tabs are `默认选择`, `01-个人成长系统`, `02-个人第二大脑`, and `03-价值写作系统` in that order.
- A selected first-level tab shows its README and only direct child folders.
- README guidance is expanded by default and can be collapsed to title-only display.
- AI requests still require prepare-preview and explicit upload confirmation.
- Do not add dependencies, network behavior, or generated build artifacts to Git.
- Preserve existing stale-result, move-preview, and final-confirmation safeguards.

---

### Task 1: Model first-level navigation and README disclosure behavior

**Files:**
- Modify: `src/views/tabs/classification-tab.ts`
- Modify: `tests/views/classification-tab.test.ts`
- Modify: `src/i18n/zh-CN.ts`

**Interfaces:**
- Consumes: `ClassificationTree.nodes`, `ClassificationTabState`, `getClassificationChildNodes`, and `findNode`.
- Produces: a `selectedTopLevelPath: string | null` state field, tab selection/reset behavior, and rendering hooks for tabs and an expandable README section.

- [ ] **Step 1: Add failing state tests for root-first navigation**

Add tests covering:

```ts
const state = createClassificationTabState('Inbox/note.md');
assert.equal(state.selectedTopLevelPath, null);
```

Selecting `kb/01-个人成长系统` must set that path and clear `selectedSegments`; selecting the root must set the path back to `null` and clear segments. Selecting a tab must not clear `selectedFilePath`.

- [ ] **Step 2: Run the focused tests and verify the new assertions fail**

Run:

```bash
rtk npx tsx --test tests/views/classification-tab.test.ts
```

Expected: FAIL because `selectedTopLevelPath` and the selection helper are not implemented.

- [ ] **Step 3: Implement explicit first-level selection state**

Extend `ClassificationTabState` with:

```ts
selectedTopLevelPath: string | null;
```

Initialize it to `null`. Add a pure helper with this contract:

```ts
export function selectClassificationTopLevel(state: ClassificationTabState, path: string | null): void
```

The helper sets `selectedTopLevelPath`, clears `selectedSegments`, `recommendation`, `recommendedPath`, `movePreview`, and `status`, and leaves `selectedFilePath` intact. Clear `preparedFile` and `preparedSnapshot` only when the selected top-level path changes, so an old upload snapshot cannot be analyzed against a different taxonomy context.

- [ ] **Step 4: Render fixed tabs and root breadcrumb behavior**

Add a tab row before the breadcrumb. Render `默认选择` first; it calls `selectClassificationTopLevel(state, null)` and rerenders as the active root view. When the default view renders, read `README.md` from the Vault root and pass its parsed description to the disclosure renderer. Render the three exact system labels from localized copy, resolve each label against `tree.nodes`, and disable a system button when absent. A system tab calls the helper with the matching node path and rerenders. Keep breadcrumb segments relative to the selected top-level node so root navigation and parent navigation remain deterministic.

- [ ] **Step 5: Render README guidance as native disclosure**

Change `renderDescriptionContent` to render a `<details open>` containing a `<summary>` with the current folder title/path and the existing rendered Markdown body. Keep the explorer button and warning inside the details body. The `open` attribute makes each newly entered root or folder expanded by default, while the browser/Obsidian disclosure control lets the user collapse it to the summary only.

- [ ] **Step 6: Rename the AI action copy and add rendering-hook assertions**

Change `zhCN.classification.analyze` to `AI 分析当前分类`. Add test assertions that the rendered tree includes three tab buttons, root starts without an active tab, a selected tab renders its README disclosure, and the file panel contains the new action label.

- [ ] **Step 7: Run focused tests and commit the navigation slice**

Run:

```bash
rtk npx tsx --test tests/views/classification-tab.test.ts tests/classification/*.test.ts
```

Expected: all focused tests pass. Commit:

```bash
rtk git add src/views/tabs/classification-tab.ts src/i18n/zh-CN.ts tests/views/classification-tab.test.ts
rtk git commit -m "feat: add classification system tabs"
```

### Task 2: Align card and disclosure layout for Obsidian panes

**Files:**
- Modify: `styles.css`
- Modify: `tests/views/classification-tab.test.ts`

**Interfaces:**
- Consumes: `classification-system-tabs`, `classification-description`, `classification-card-grid`, `classification-card`, and `classification-card-summary` classes.
- Produces: readable fixed tabs, expanded/collapsed README content, stable card heights, and narrow-sidebar behavior.

- [ ] **Step 1: Add DOM contract coverage for the disclosure**

Extend the existing fixture assertions to require the `classification-description` section to contain a `details` element and a `summary` element. Keep CSS behavior visual rather than asserting computed styles in Node.

- [ ] **Step 2: Implement layout rules**

Add styles for the tab row and disclosure, preserving theme variables:

```css
.classification-system-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 10px 0; }
.classification-system-tabs button { min-width: 0; padding: 8px 6px; white-space: normal; }
.classification-system-tabs button.is-active { color: var(--text-normal); background: var(--background-modifier-hover); border-color: var(--interactive-accent); }
.classification-description details > summary { cursor: pointer; font-weight: 600; overflow-wrap: anywhere; }
.classification-description details[open] > summary { margin-bottom: 8px; }
```

Retain the existing card minimum width, two-line summary clamp, wrapping rules, and 520px one-column breakpoint. Add narrow breakpoints that show four tabs in two columns and then one column without overflow.

- [ ] **Step 3: Run focused tests and full static checks**

Run:

```bash
rtk npx tsx --test tests/views/classification-tab.test.ts
rtk npm run lint
rtk git diff --check
```

Expected: tests pass, lint has no errors, and the diff is whitespace-clean.

- [ ] **Step 4: Commit the layout slice**

```bash
rtk git add styles.css tests/views/classification-tab.test.ts
rtk git commit -m "style: improve classification navigation layout"
```

### Task 3: Verify release build and installed plugin artifacts

**Files:**
- Verify: `src/views/tabs/classification-tab.ts`, `src/i18n/zh-CN.ts`, `styles.css`, and focused tests.
- Generate locally: `main.js` (do not commit).

**Interfaces:**
- Consumes: the completed navigation and layout slices.
- Produces: a passing production build and verified root/Tab/README/AI workflow.

- [ ] **Step 1: Run the complete test suite and production build**

Run:

```bash
rtk npm test
rtk npm run build
rtk npm run lint
rtk git diff --check
```

Expected: all tests, build, and lint pass.

- [ ] **Step 2: Inspect the final diff and generated-file status**

Run:

```bash
rtk git status --short
rtk git diff HEAD~2 --stat
```

Confirm `main.js` remains ignored/uncommitted and only source, style, localized copy, tests, and the committed plan/spec changed.

- [ ] **Step 3: Perform manual Obsidian verification if the installed vault is available**

Copy only `main.js`, `manifest.json`, and `styles.css` into the configured installed plugin directory, preserving `data.json`. Reload the plugin and verify: root README is initially expanded with no active Tab; each of the three Tabs shows its own README; README can collapse to title-only and reopen; cards show only direct children; the selected-file panel shows `AI 分析当前分类`; upload confirmation is still required; and the recommendation/move preview flow still works.

- [ ] **Step 4: Record final status**

Report test/build/lint results, whether manual Obsidian verification was available, and any pre-existing unrelated working-tree changes. Do not commit generated `main.js`.
