# Hierarchical Classification and AI Filing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a three-level classification browser that reads local folder explanations, lets the user choose a Markdown note, obtains a constrained AI destination recommendation, and moves the note only after a separate preview and confirmation.

**Architecture:** A pure classification domain layer builds and caches an immutable three-level tree from Vault paths and explanation documents. Dedicated AI prompt/parser contracts constrain both custom API and local CLI providers to current third-level destinations. A stateful Obsidian tab renders breadcrumb/card navigation and delegates confirmed moves to the existing preview and change-application boundary.

**Tech Stack:** TypeScript 5.8 in strict mode, Obsidian API, Node test runner through `tsx`, existing OpenAI-compatible and local CLI adapters, esbuild, ESLint.

## Global Constraints

- The configured knowledge-base root is a container and does not count as one of the three displayed levels.
- AI may select only an existing third-level folder; it may not create, rename, or delete folders.
- `README.md` takes precedence over `_索引.md`; missing descriptions fall back without blocking navigation.
- No Vault content is sent before an upload preview and explicit consent.
- AI output is advisory; moving requires a separate preview and final confirmation.
- Preserve the source filename, reject collisions and stale state, never overwrite or delete files.
- Keep `src/main.ts` focused on lifecycle and service wiring; place feature logic in focused modules.
- Register Vault listeners through Obsidian cleanup helpers.
- Do not add runtime dependencies or commit generated `main.js`.
- All user-facing copy uses concise Simplified Chinese and sentence case.

---

## File map

- `src/classification/types.ts`: immutable tree, destination, AI request, recommendation, and Vault adapter contracts.
- `src/classification/folder-description.ts`: Markdown description parsing and README/index precedence.
- `src/classification/classification-tree-service.ts`: three-level scan, stable ordering, cache, revision, and invalidation.
- `src/classification/classification-prompt.ts`: strict classification-only system/user prompt.
- `src/classification/classification-response.ts`: JSON extraction and exact candidate validation.
- `src/classification/classification-workflow.ts`: source filtering, upload preview, destination path, and stale-tree guards.
- `src/changes/obsidian-vault-adapter.ts`: runtime-independent mutation adapter whose rename dependency uses Obsidian link-aware moves.
- `src/views/tabs/markdown-file-picker.ts`: searchable Vault Markdown picker.
- `src/views/tabs/classification-tab.ts`: stateful breadcrumb/card workflow and explicit confirmations.
- `src/views/knowledge-base-view.ts`: tab registration, controller lifetime, and Vault-event refresh.
- `src/main.ts`: Obsidian adapters and file-manager-backed rename wiring.
- `src/ai/openai-compatible-client.ts`, `src/ai/local-cli-client.ts`, `src/ai/cli-provider-adapters.ts`, `src/ai/ai-client-router.ts`: classification transport for every provider.
- `src/i18n/zh-CN.ts`, `styles.css`, `README.md`: copy, responsive UI, and feature documentation.
- `tests/classification/*.test.ts`, `tests/ai/*.test.ts`, `tests/views/classification-tab.test.ts`: domain, provider, and pure UI-state coverage.
- `tests/changes/obsidian-vault-adapter.test.ts`: link-aware rename dependency delegation.

---

### Task 1: Build the three-level classification tree

**Files:**
- Create: `src/classification/types.ts`
- Create: `src/classification/folder-description.ts`
- Create: `src/classification/classification-tree-service.ts`
- Create: `tests/classification/folder-description.test.ts`
- Create: `tests/classification/classification-tree-service.test.ts`

**Interfaces:**
- Consumes: Vault-relative folder paths and optional Markdown text supplied by `ClassificationVault`.
- Produces: `ClassificationTreeService.getTree(rootPath): Promise<ClassificationTree>`, `ClassificationTreeService.invalidate(): void`, and immutable `ClassificationTree.destinations` used by every later task.

- [ ] **Step 1: Define the failing description tests**

```ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractFolderDescription, resolveFolderDescription } from '../../src/classification/folder-description';

void describe('folder descriptions', () => {
	void it('removes frontmatter and derives the first useful paragraph', () => {
		const result = extractFolderDescription('---\ntitle: 资产\n---\n# 资产\n\n已理解、已验证并可复用的知识。\n\n## 规则\n后文。', '资产');
		assert.equal(result.title, '资产');
		assert.equal(result.summary, '已理解、已验证并可复用的知识。');
		assert.match(result.markdown, /## 规则/);
	});

	void it('prefers README and falls back to _索引 then the folder name', async () => {
		const files = new Map([['kb/资产/README.md', '# 资产\n\nREADME 说明。'], ['kb/资产/_索引.md', '# 索引\n\n索引说明。']]);
		const vault = { readOptional: async (path: string) => files.get(path) ?? null };
		assert.equal((await resolveFolderDescription(vault, 'kb/资产')).summary, 'README 说明。');
		files.delete('kb/资产/README.md');
		assert.equal((await resolveFolderDescription(vault, 'kb/资产')).summary, '索引说明。');
		files.clear();
		assert.equal((await resolveFolderDescription(vault, 'kb/资产')).summary, '暂无说明');
	});
});
```

- [ ] **Step 2: Define the failing tree tests**

```ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ClassificationTreeService } from '../../src/classification/classification-tree-service';

void describe('ClassificationTreeService', () => {
	void it('keeps three levels, sorts paths, and exposes only depth-three destinations', async () => {
		let scans = 0;
		const service = new ClassificationTreeService({
			listFolderPaths: async () => {
				scans += 1;
				return ['kb/02-第二大脑/02-资产/技术', 'kb/01-成长/02-计划', 'kb/02-第二大脑', 'kb/02-第二大脑/02-资产', 'kb/02-第二大脑/02-资产/技术/更深'];
			},
			readOptional: async () => null,
		});
		const first = await service.getTree('kb');
		const second = await service.getTree('kb');
		assert.deepEqual(first.nodes.map((node) => node.path), ['kb/01-成长', 'kb/02-第二大脑']);
		assert.deepEqual(first.destinations.map((node) => node.path), ['kb/02-第二大脑/02-资产/技术']);
		assert.equal(first, second);
		assert.equal(scans, 1);
		service.invalidate();
		const rebuilt = await service.getTree('kb');
		assert.notEqual(rebuilt, first);
		assert.equal(scans, 2);
	});

	void it('changes the revision when a path or explanation changes', async () => {
		let summary = '# 技术\n\n第一版。';
		const service = new ClassificationTreeService({
			listFolderPaths: async () => ['kb/体系/资产/技术'],
			readOptional: async (path) => path.endsWith('README.md') ? summary : null,
		});
		const before = await service.getTree('kb');
		summary = '# 技术\n\n第二版。';
		service.invalidate();
		const after = await service.getTree('kb');
		assert.notEqual(after.revision, before.revision);
	});
});
```

- [ ] **Step 3: Run the focused tests and verify the missing modules fail**

Run: `rtk npx tsx --test tests/classification/folder-description.test.ts tests/classification/classification-tree-service.test.ts`

Expected: FAIL with module resolution errors for `src/classification/*`.

- [ ] **Step 4: Implement the contracts and description reader**

```ts
// src/classification/types.ts
import type { KnowledgeRules } from '../rules/rule-schema';

export interface FolderDescription { title: string; summary: string; markdown: string; sourcePath: string | null; warning: string | null }
export interface ClassificationNode { name: string; path: string; depth: 1 | 2 | 3; description: FolderDescription; children: ClassificationNode[] }
export interface ClassificationDestination { path: string; name: string; description: string }
export interface ClassificationTree { rootPath: string; rootDescription: FolderDescription; revision: string; nodes: ClassificationNode[]; destinations: ClassificationDestination[] }
export interface ClassificationVault {
	listFolderPaths(rootPath: string): Promise<string[]>;
	readOptional(path: string): Promise<string | null>;
}
export interface ClassificationRequest {
	file: { path: string; content: string };
	candidates: ClassificationDestination[];
	taxonomyRevision: string;
	ruleGuidance: string;
	activeRules: KnowledgeRules | null;
}
export interface ClassificationRecommendation { destinationPath: string; rationale: string; taxonomyRevision: string }
```

Implement `extractFolderDescription(markdown, fallbackTitle)` by removing one leading YAML frontmatter block, taking the first H1 as the title, and using the first non-heading/non-list paragraph as a whitespace-normalized summary capped at 180 characters. Implement `resolveFolderDescription(vault, folderPath)` with exact `README.md`, `_索引.md`, fallback precedence and `sourcePath` reporting. Catch read failures, continue to the next source, and retain a concise message in `warning`; missing files return `warning: null`.

- [ ] **Step 5: Implement cached tree construction**

```ts
export class ClassificationTreeService {
	private cache: { rootPath: string; tree: ClassificationTree } | null = null;
	constructor(private readonly vault: ClassificationVault) {}
	invalidate(): void { this.cache = null; }
	async getTree(rootPath: string): Promise<ClassificationTree> {
		const normalizedRoot = normalizeVaultPath(rootPath);
		if (this.cache?.rootPath === normalizedRoot) return this.cache.tree;
		const tree = await buildClassificationTree(this.vault, normalizedRoot);
		this.cache = { rootPath: normalizedRoot, tree };
		return tree;
	}
}
```

Add private `normalizeVaultPath` and `buildClassificationTree` functions in the same module. Normalize slashes and trim leading/trailing separators. Reject any listed path outside `rootPath`. Ignore paths deeper than three relative segments. Build missing parents only when their actual folder path was listed. Resolve `rootDescription` from the configured root itself so the main classification guide is included in AI guidance. Sort siblings with `localeCompare('zh-CN', { numeric: true })`. Compute `revision` with the existing FNV-1a strategy over ordered `path + '\n' + summary + '\n' + markdown` values, including the root description, so path or explanation edits make recommendations stale.

- [ ] **Step 6: Run the focused tests**

Run: `rtk npx tsx --test tests/classification/folder-description.test.ts tests/classification/classification-tree-service.test.ts`

Expected: 4 tests PASS.

- [ ] **Step 7: Commit the tree slice**

```bash
rtk git add src/classification/types.ts src/classification/folder-description.ts src/classification/classification-tree-service.ts tests/classification
rtk git commit -m "feat: build hierarchical classification tree"
```

---

### Task 2: Constrain classification prompts and responses

**Files:**
- Create: `src/classification/classification-prompt.ts`
- Create: `src/classification/classification-response.ts`
- Create: `tests/classification/classification-ai.test.ts`

**Interfaces:**
- Consumes: `ClassificationRequest` and its exact `ClassificationDestination[]`.
- Produces: `buildClassificationPrompt(request): AiPrompt` and `parseClassificationRecommendation(text, request): ClassificationRecommendation`.

- [ ] **Step 1: Write failing prompt/parser tests**

```ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildClassificationPrompt } from '../../src/classification/classification-prompt';
import { parseClassificationRecommendation } from '../../src/classification/classification-response';
import type { ClassificationRequest } from '../../src/classification/types';

const request: ClassificationRequest = {
	file: { path: 'Inbox/原理.md', content: '# 原理\n已验证的技术结论。' },
	candidates: [
		{ path: 'kb/02-个人第二大脑/02-资产/技术知识', name: '技术知识', description: '已验证的技术原理。' },
		{ path: 'kb/02-个人第二大脑/03-资源/文章', name: '文章', description: '尚未消化的外部文章。' },
	],
	taxonomyRevision: 'abc123',
	ruleGuidance: '# 分类指南\n成长系统管行动，第二大脑管知识，价值写作管输出。',
	activeRules: null,
};

void describe('classification AI contract', () => {
	void it('includes only supplied candidates and forbids operations', () => {
		const prompt = buildClassificationPrompt(request);
		assert.match(prompt.system, /must select exactly one supplied destination/i);
		assert.match(prompt.system, /cannot create, move, rename, write, or delete/i);
		assert.match(prompt.user, /技术知识/);
		assert.match(prompt.user, /abc123/);
		assert.match(prompt.user, /成长系统管行动/);
	});

	void it('accepts one exact candidate and preserves the request revision', () => {
		assert.deepEqual(parseClassificationRecommendation(JSON.stringify({
			destinationPath: request.candidates[0]?.path,
			rationale: '这是已验证的技术结论。',
		}), request), {
			destinationPath: request.candidates[0]?.path,
			rationale: '这是已验证的技术结论。',
			taxonomyRevision: 'abc123',
		});
	});

	void it('rejects invented, shallow, absolute, and empty results', () => {
		for (const destinationPath of ['kb/02-个人第二大脑/02-资产', '/tmp/技术', 'kb/新分类', '']) {
			assert.throws(() => parseClassificationRecommendation(JSON.stringify({ destinationPath, rationale: '理由' }), request), /candidate/);
		}
		assert.throws(() => parseClassificationRecommendation('{}', request), /destinationPath/);
	});
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `rtk npx tsx --test tests/classification/classification-ai.test.ts`

Expected: FAIL because both classification AI modules are missing.

- [ ] **Step 3: Implement the strict prompt**

Return `{ system, user }`, reusing the exported `AiPrompt` type from `src/ai/prompt-builder.ts`. The system message must demand a JSON object only:

```json
{"destinationPath":"one exact supplied path","rationale":"concise Chinese explanation"}
```

Serialize the file, candidate paths/descriptions, taxonomy revision, root-document guidance, and active structured rules in the user message. Do not ask for a move operation or target filename.

- [ ] **Step 4: Implement exact response validation**

Parse plain or fenced JSON. Require a non-empty `destinationPath` and `rationale`. Accept a path only when `request.candidates.some(candidate => candidate.path === destinationPath)`; do not normalize a near-match into validity. Return the request revision rather than trusting any revision emitted by the provider.

- [ ] **Step 5: Run the focused test**

Run: `rtk npx tsx --test tests/classification/classification-ai.test.ts`

Expected: 3 tests PASS.

- [ ] **Step 6: Commit the AI contract**

```bash
rtk git add src/classification/classification-prompt.ts src/classification/classification-response.ts tests/classification/classification-ai.test.ts
rtk git commit -m "feat: constrain AI classification results"
```

---

### Task 3: Route classification through every configured provider

**Files:**
- Modify: `src/ai/openai-compatible-client.ts`
- Modify: `src/ai/local-cli-client.ts`
- Modify: `src/ai/cli-provider-adapters.ts`
- Modify: `src/ai/ai-client-router.ts`
- Modify: `tests/ai/openai-compatible-client.test.ts`
- Modify: `tests/ai/local-cli-client.test.ts`
- Modify: `tests/ai/ai-client-router.test.ts`
- Modify: `tests/ai/cli-provider-adapters.test.ts`

**Interfaces:**
- Consumes: Task 2's prompt and parser.
- Produces: `AiClient.classify(request, signal?): Promise<ClassificationRecommendation>` for custom API, Codex, Claude, Gemini, and OpenCode.

- [ ] **Step 1: Add failing custom-client and router assertions**

Add a shared `classificationRequest` fixture and tests that call `client.classify(classificationRequest)`. For the OpenAI-compatible client, return:

```ts
new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ destinationPath: classificationRequest.candidates[0]?.path, rationale: '匹配。' }) } }] }), { status: 200 })
```

Assert the parsed result contains the request revision. In router tests, add `classify: async () => classificationRecommendation` to every `AiClient` fake, assert custom routing, assert untested CLI rejection, and assert a tested CLI receives one request.

- [ ] **Step 2: Add failing local CLI adapter assertions**

Extend the local CLI runner test to return provider-wrapped JSON containing the classification object. Assert `classify()` returns the exact destination. Extend adapter tests to assert the generated prompt contains candidate descriptions and the parser rejects a destination outside the supplied candidates.

- [ ] **Step 3: Run focused AI tests and verify type failures**

Run: `rtk npx tsx --test tests/ai/openai-compatible-client.test.ts tests/ai/local-cli-client.test.ts tests/ai/ai-client-router.test.ts tests/ai/cli-provider-adapters.test.ts`

Expected: FAIL because `AiClient.classify` and adapter classification methods do not exist.

- [ ] **Step 4: Extend the shared AI interface and custom client**

```ts
export interface AiClient {
	analyze(request: AiRequest, signal?: AbortSignal): Promise<AiSuggestion[]>;
	classify(request: ClassificationRequest, signal?: AbortSignal): Promise<ClassificationRecommendation>;
	generateDailyPlan(request: DailyPlanRequest, signal?: AbortSignal): Promise<string>;
}
```

Implement `OpenAICompatibleClient.classify()` with `buildClassificationPrompt`, the existing private `requestCompletion`, and `parseClassificationRecommendation(content, request)`.

- [ ] **Step 5: Extend local CLI adapters and client**

Add these exact methods to `CliProviderAdapter`:

```ts
buildClassificationPrompt(request: ClassificationRequest): string;
parseClassificationOutput(stdout: string, stderr: string, request: ClassificationRequest): ClassificationRecommendation;
```

Reuse the existing wrapper-string extraction helpers, but parse classification output with `parseClassificationRecommendation`. Add `LocalCliAiClient.classify()` using the same `runPrompt(false, ...)`, `assertSuccessful(..., '分析')`, safe error mapping, and output-size behavior as `analyze()`.

- [ ] **Step 6: Extend dynamic routing**

Add `AiClientRouter.classify()` with the same custom-versus-tested-local selection logic as `analyze()`. Keep the Chinese configuration error `请先测试当前本机 AI 服务商，再开始分析` for untested local providers.

- [ ] **Step 7: Run focused AI tests**

Run: `rtk npx tsx --test tests/ai/openai-compatible-client.test.ts tests/ai/local-cli-client.test.ts tests/ai/ai-client-router.test.ts tests/ai/cli-provider-adapters.test.ts`

Expected: all focused tests PASS.

- [ ] **Step 8: Run the complete test suite to update every `AiClient` fake**

Run: `rtk npm test`

Expected: PASS. If TypeScript reports an `AiClient` fake without `classify`, add `classify: async () => ({ destinationPath: 'kb/体系/分类/目录', rationale: '测试', taxonomyRevision: 'test' })` to that fake before rerunning.

- [ ] **Step 9: Commit provider routing**

```bash
rtk git add src/ai tests/ai tests/daily tests/views
rtk git commit -m "feat: route classification through AI providers"
```

---

### Task 4: Add pure filing workflow guards

**Files:**
- Create: `src/classification/classification-workflow.ts`
- Create: `tests/classification/classification-workflow.test.ts`

**Interfaces:**
- Consumes: a selected file, `ClassificationTree`, and `ClassificationRecommendation`.
- Produces: searchable file filtering, upload preview data, and `createClassificationMovePlan(...)` for the UI.

- [ ] **Step 1: Write failing workflow tests**

```ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createClassificationMovePlan, filterClassificationFiles, isRecommendationCurrent } from '../../src/classification/classification-workflow';
import type { ClassificationTree } from '../../src/classification/types';

const tree: ClassificationTree = {
	rootPath: 'kb',
	rootDescription: { title: '知识库', summary: '分类指南', markdown: '# 分类指南', sourcePath: 'kb/README.md', warning: null },
	revision: 'r1', nodes: [],
	destinations: [{ path: 'kb/体系/资产/技术', name: '技术', description: '技术说明' }],
};

void describe('classification workflow', () => {
	void it('excludes explanation documents and searches paths case-insensitively', () => {
		const files = ['Inbox/AI Note.md', 'kb/体系/README.md', 'kb/体系/_索引.md', 'Inbox/image.png'];
		assert.deepEqual(filterClassificationFiles(files, 'ai'), ['Inbox/AI Note.md']);
	});

	void it('preserves the filename and creates a confirmation-only move plan', () => {
		assert.deepEqual(createClassificationMovePlan('Inbox/原理.md', { destinationPath: tree.destinations[0]!.path, rationale: '匹配', taxonomyRevision: 'r1' }, tree), {
			kind: 'move', target: 'kb/体系/资产/技术/原理.md', reason: '匹配', risk: 'medium', requiresConfirmation: true, action: 'moveFile',
		});
	});

	void it('reports an already-correct location and rejects stale or unknown destinations', () => {
		assert.equal(createClassificationMovePlan('kb/体系/资产/技术/原理.md', { destinationPath: tree.destinations[0]!.path, rationale: '匹配', taxonomyRevision: 'r1' }, tree), null);
		assert.equal(isRecommendationCurrent({ destinationPath: tree.destinations[0]!.path, rationale: '匹配', taxonomyRevision: 'old' }, tree), false);
		assert.throws(() => createClassificationMovePlan('Inbox/原理.md', { destinationPath: 'kb/未知', rationale: '匹配', taxonomyRevision: 'r1' }, tree), /current third-level destination/);
	});
});
```

- [ ] **Step 2: Run the workflow test and verify it fails**

Run: `rtk npx tsx --test tests/classification/classification-workflow.test.ts`

Expected: FAIL because the workflow module is missing.

- [ ] **Step 3: Implement pure helpers**

Export:

```ts
export function filterClassificationFiles(paths: readonly string[], query: string): string[];
export function buildClassificationUploadPreview(file: { path: string; content: string }, tree: ClassificationTree): string;
export function isRecommendationCurrent(recommendation: ClassificationRecommendation, tree: ClassificationTree): boolean;
export function createClassificationMovePlan(sourcePath: string, recommendation: ClassificationRecommendation, tree: ClassificationTree): ChangePlan | null;
```

`filterClassificationFiles` accepts `.md` only, rejects basename `README.md` and `_索引.md` case-insensitively, matches the lowercase query against the full path, and sorts with Chinese numeric collation. `createClassificationMovePlan` extracts the final source segment, requires a current revision and exact destination, returns `null` when the source parent already equals the destination, and never changes the filename.

`buildClassificationUploadPreview` returns a readable local preview containing the selected note, `tree.rootDescription.markdown`, and every destination path/description. This exact information set is what the tab later passes to `AiClient.classify`; the preview must not omit guidance that will be sent.

- [ ] **Step 4: Run the workflow tests**

Run: `rtk npx tsx --test tests/classification/classification-workflow.test.ts`

Expected: 3 tests PASS.

- [ ] **Step 5: Commit workflow guards**

```bash
rtk git add src/classification/classification-workflow.ts tests/classification/classification-workflow.test.ts
rtk git commit -m "feat: guard confirmed classification moves"
```

---

### Task 5: Build the breadcrumb classification tab

**Files:**
- Create: `src/views/tabs/markdown-file-picker.ts`
- Create: `src/views/tabs/classification-tab.ts`
- Create: `tests/views/classification-tab.test.ts`
- Modify: `src/i18n/zh-CN.ts`

**Interfaces:**
- Consumes: `ClassificationTreeService`, `AiClient`, `ChangeApplier`, `RuleStore`, and Obsidian `App`.
- Produces: `ClassificationTabController.render(container, context): Promise<void>` and pure state guards tested without Obsidian runtime.

- [ ] **Step 1: Write failing tab-state tests**

Define and test exported pure helpers before importing any Obsidian runtime values:

```ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canAnalyzeClassification, createClassificationTabState, selectClassificationPath } from '../../src/views/tabs/classification-tab';

void describe('classification tab state', () => {
	void it('requires a prepared preview and explicit upload confirmation', () => {
		const state = createClassificationTabState('Inbox/完成.md');
		assert.equal(canAnalyzeClassification(state), false);
		state.preparedFile = { path: 'Inbox/完成.md', content: '# 完成' };
		assert.equal(canAnalyzeClassification(state), false);
		state.uploadConfirmed = true;
		assert.equal(canAnalyzeClassification(state), true);
	});

	void it('resets recommendation and preview when the selected file changes', () => {
		const state = createClassificationTabState('Inbox/一.md');
		state.recommendation = { destinationPath: 'kb/体系/资产/技术', rationale: '匹配', taxonomyRevision: 'r1' };
		state.movePreview = { plan: { kind: 'move', target: 'kb/体系/资产/技术/一.md', reason: '匹配', risk: 'medium', requiresConfirmation: true }, beforeHash: 'hash' };
		selectClassificationPath(state, 'Inbox/二.md');
		assert.equal(state.selectedFilePath, 'Inbox/二.md');
		assert.equal(state.uploadConfirmed, false);
		assert.equal(state.recommendation, null);
		assert.equal(state.movePreview, null);
	});
});
```

- [ ] **Step 2: Run the tab-state test and verify it fails**

Run: `rtk npx tsx --test tests/views/classification-tab.test.ts`

Expected: FAIL because the tab module is missing.

- [ ] **Step 3: Implement the searchable Markdown picker**

Extend `FuzzySuggestModal<TFile>`. `getItems()` returns Vault Markdown files filtered with `filterClassificationFiles`; `getItemText(file)` returns `file.path`; `onChooseItem(file)` invokes a constructor callback. The tab button label is **选择其他文件**. The active Markdown file is selected on first render unless it is `README.md` or `_索引.md`.

- [ ] **Step 4: Implement persistent tab state and guards**

```ts
export interface ClassificationTabState {
	selectedSegments: string[];
	selectedFilePath: string | null;
	preparedFile: { path: string; content: string } | null;
	uploadConfirmed: boolean;
	recommendation: ClassificationRecommendation | null;
	movePreview: ChangePreview | null;
	status: string;
}
```

`createClassificationTabState`, `selectClassificationPath`, and `canAnalyzeClassification` must not import runtime-only Obsidian values so Node tests can load them. Keep this state on one `ClassificationTabController` instance owned by `KnowledgeBaseView`; do not recreate it on every render.

- [ ] **Step 5: Render breadcrumb, cards, descriptions, and folder reveal**

At each depth, render only the current node list. Card selection updates `selectedSegments` and rerenders. Breadcrumb buttons slice the selection. Cards show `description.summary`; the selected node at every depth shows its full Markdown through `MarkdownRenderer.render(...)`, plus the exact path and an **在文件管理器中显示** action. Only depth three is marked as an AI destination.

If a description carries `warning`, show it as a non-blocking warning below that card/detail. If the tree has no third-level destinations, explain that AI classification is unavailable while keeping shallower navigation usable. When classification throws `AiClientError('configuration', ...)`, render the message and a **打开插件设置** button. Use a local structural type `type SettingsApp = App & { setting: { open(): void; openTabById(id: string): void } }`, cast `app` once, then call `setting.open()` and `setting.openTabById(plugin.manifest.id)`; never send a fallback request.

Use semantic CSS hooks:

```text
classification-breadcrumb
classification-card-grid
classification-card
classification-card is-selected
classification-description
classification-file-panel
classification-recommendation
classification-move-preview
classification-actions
```

- [ ] **Step 6: Implement the three-gate AI and move workflow**

The button sequence is exact:

1. **准备上传预览** reads the selected `TFile`, loads the latest tree, sets `preparedFile`, resets consent/recommendation/preview, and displays the note plus candidate paths/descriptions.
2. A checkbox **确认将以上内容发送给当前 AI 服务商** enables **AI 推荐分类**.
3. **AI 推荐分类** reloads the latest effective rules and calls `aiClient.classify({ file, candidates: tree.destinations, taxonomyRevision: tree.revision, ruleGuidance: tree.rootDescription.markdown, activeRules })`, reloads the tree again, rejects a stale result, navigates to the recommended three segments, and renders rationale plus `source → destination/filename`.
4. **预览移动** loads effective rules, creates a move plan with Task 4, and calls `createChangePreview` without applying it.
5. **确认移动** reloads the tree, checks the recommendation revision, then calls `changeApplier.apply([preview], rules.actions)` and reports the exact result.

If `createClassificationMovePlan` returns `null`, show **当前位置已合适，无需移动。** and omit both move buttons.

- [ ] **Step 7: Add all Chinese copy in one namespace**

Add `tabs.classification = '分类导航'` and a `classification` object to `zhCN` containing every heading, button, consent, empty state, stale state, provider error prefix, collision message, and success message used by the tab. Do not hard-code duplicate user-facing strings in the renderer.

- [ ] **Step 8: Run the tab-state and classification tests**

Run: `rtk npx tsx --test tests/views/classification-tab.test.ts tests/classification/*.test.ts`

Expected: all focused tests PASS.

- [ ] **Step 9: Commit the classification tab**

```bash
rtk git add src/views/tabs/markdown-file-picker.ts src/views/tabs/classification-tab.ts src/i18n/zh-CN.ts tests/views/classification-tab.test.ts
rtk git commit -m "feat: add classification navigation tab"
```

---

### Task 6: Wire Vault refresh, safe moves, and responsive styling

**Files:**
- Modify: `src/main.ts`
- Modify: `src/views/knowledge-base-view.ts`
- Modify: `src/classification/classification-tree-service.ts`
- Create: `src/changes/obsidian-vault-adapter.ts`
- Modify: `styles.css`
- Modify: `tests/changes/change-applier.test.ts`
- Create: `tests/changes/obsidian-vault-adapter.test.ts`
- Modify: `tests/classification/classification-tree-service.test.ts`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces: live feature wiring in Obsidian with lifecycle-safe refresh and file-manager-backed renames.

- [ ] **Step 1: Add a failing rename-delegation test fixture**

Create a runtime-independent factory contract and test it without loading Obsidian:

```ts
export interface VaultMutationDependencies {
	read(path: string): Promise<string>;
	exists(path: string): Promise<boolean>;
	modify(path: string, data: string): Promise<void>;
	renameWithLinkUpdate(path: string, newPath: string): Promise<void>;
}

export function createObsidianVaultAdapter(deps: VaultMutationDependencies): VaultMutationLike;
```

Add `tests/changes/obsidian-vault-adapter.test.ts` with spies for all four dependencies. Call `adapter.rename('Inbox/note.md', 'kb/体系/分类/目录/note.md')` and assert `renameWithLinkUpdate` receives those exact arguments once. Keep `ChangeApplier` tests unchanged for collision and stale-content behavior.

- [ ] **Step 2: Run the adapter test and verify it fails**

Run: `rtk npx tsx --test tests/changes/obsidian-vault-adapter.test.ts tests/changes/change-applier.test.ts`

Expected: FAIL because the Obsidian mutation adapter module is missing.

- [ ] **Step 3: Wire classification services in `main.ts`**

Create one `ClassificationTreeService` per knowledge-base view with:

```ts
{
	listFolderPaths: async (rootPath) => {
		const root = rootPath ? this.app.vault.getAbstractFileByPath(rootPath) : this.app.vault.getRoot();
		if (!(root instanceof TFolder)) throw new Error(zhCN.classification.rootMissing(rootPath));
		const paths: string[] = [];
		const visit = (folder: TFolder, depth: number) => {
			if (depth > 3) return;
			for (const child of folder.children) if (child instanceof TFolder) { paths.push(child.path); visit(child, depth + 1); }
		};
		visit(root, 1);
		return paths;
	},
	readOptional: async (path) => {
		const file = this.app.vault.getAbstractFileByPath(path);
		return file instanceof TFile ? this.app.vault.cachedRead(file) : null;
	},
}
```

Create `src/changes/obsidian-vault-adapter.ts` with the exact pure factory from Step 1; its `rename` method delegates to `renameWithLinkUpdate`. In `main.ts`, pass a `renameWithLinkUpdate` dependency that resolves the source to `TFile`, rejects a missing/non-file source with `zhCN.common.fileNotFound(path)`, and calls `this.app.fileManager.renameFile(file, newPath)`. This replaces the current direct `vault.rename` mutation so Obsidian's configured link-update behavior is respected.

- [ ] **Step 4: Register the new tab and refresh listeners**

Add `'classification'` to `KnowledgeBaseTab`, make it the initial active tab, and add it first in `tabLabels`. Instantiate one `ClassificationTabController` as a view field. Pass the classification service into `KnowledgeBaseViewServices`.

In `onOpen`, register `vault.on('create')`, `vault.on('delete')`, `vault.on('rename')`, and `vault.on('modify')`. For folder paths within the first three levels and for `README.md`/`_索引.md` at the root or under those folders, call `classificationService.invalidate()` and rerender only when the classification tab is active. Continue using the existing `file-open` listener to update the default selected file without discarding an explicit picker selection.

Export `shouldInvalidateClassificationTree(path, rootPath): boolean` from `classification-tree-service.ts` and add assertions to `tests/classification/classification-tree-service.test.ts`: root `README.md`, depth-one folder creation, depth-three rename paths, and depth-three `_索引.md` return `true`; unrelated Markdown files and depth-four folders return `false`. Use this helper in every Vault listener so event filtering is deterministic and tested.

- [ ] **Step 5: Add responsive styles**

Use CSS grid with `minmax(180px, 1fr)` cards in wider views and one column below 520px. Breadcrumbs wrap, paths use `overflow-wrap: anywhere`, selected/recommended cards use Obsidian theme variables, and action rows wrap. Do not introduce fixed colors that break dark mode.

- [ ] **Step 6: Run focused and complete verification**

Run:

```bash
rtk npx tsx --test tests/changes/obsidian-vault-adapter.test.ts tests/changes/change-applier.test.ts tests/views/classification-tab.test.ts tests/classification/*.test.ts
rtk npm test
rtk npm run build
rtk npm run lint
```

Expected: all tests PASS; TypeScript and esbuild complete without errors; ESLint exits 0. Remove the generated untracked `main.js` only if the build created it and it is not ignored; never stage it.

- [ ] **Step 7: Commit integration and styling**

```bash
rtk git add src/main.ts src/views/knowledge-base-view.ts src/changes/obsidian-vault-adapter.ts styles.css tests/changes
rtk git commit -m "feat: integrate confirmed AI filing"
```

---

### Task 7: Document and manually verify the completed workflow

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-11-06-hierarchical-classification-design.md` only if implementation reveals a factual discrepancy.

**Interfaces:**
- Consumes: the completed feature.
- Produces: user-facing setup and verification instructions matching actual behavior.

- [ ] **Step 1: Update README feature and privacy sections**

Document **分类导航** as the first panel tab. State that the root contains three displayed folder levels, descriptions come from `README.md` then `_索引.md`, the active note is selected by default, AI can choose only an existing third-level folder, and moving requires upload consent, move preview, and final confirmation. Keep the existing provider setup instructions intact.

- [ ] **Step 2: Run repository verification from a clean index**

Run:

```bash
rtk git status --short
rtk npm test
rtk npm run build
rtk npm run lint
rtk git diff --check
```

Expected: tests, build, lint, and diff check PASS. `main.js` remains ignored. Only intended source, test, style, and documentation changes appear in status.

- [ ] **Step 3: Perform the Obsidian smoke test**

Build and load the plugin in a test Vault containing this exact fixture:

```text
kb/
├── 01-个人成长系统/README.md
│   └── 01-愿景与目标/
│       └── 长期愿景/
├── 02-个人第二大脑/README.md
│   └── 02-资产/README.md
│       └── 技术知识/README.md
└── 03-价值写作系统/README.md
    └── 01-选题库/
        └── 已立项/
```

Verify: breadcrumb forward/back navigation; README summary and detail rendering; fallback for a folder without a description; active-note default; searchable alternate selection; upload button disabled before consent; recommendation highlighting; exact path preview; already-correct result; collision refusal; final confirmed move; link update behavior; refresh after README edit and folder rename; usable one-column layout in a narrow right sidebar.

- [ ] **Step 4: Commit documentation**

```bash
rtk git add README.md docs/superpowers/specs/2026-11-06-hierarchical-classification-design.md
rtk git commit -m "docs: explain hierarchical AI filing"
```

- [ ] **Step 5: Record final evidence**

Run `rtk git log -7 --oneline` and `rtk git status --short`. The handoff must report the test/build/lint results, smoke-test outcome, and commit hashes. Do not claim the feature is complete if any required command or smoke-test case failed.
