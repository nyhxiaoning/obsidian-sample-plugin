import type { ChangePreview } from '../../changes/diff-preview';
import { createChangePreview } from '../../changes/diff-preview';
import type { ChangeApplier } from '../../changes/change-applier';
import type { AiClient, AiClientError } from '../../ai/openai-compatible-client';
import { buildClassificationUploadPreview, createClassificationMovePlan, filterClassificationFiles, isRecommendationCurrent } from '../../classification/classification-workflow';
import type { ClassificationNode, ClassificationTree, ClassificationRecommendation } from '../../classification/types';
import { extractFolderDescription } from '../../classification/folder-description';
import type { FolderDescription } from '../../classification/types';
import type { KnowledgeRules } from '../../rules/rule-schema';
import type { ClassificationTreeService } from '../../classification/classification-tree-service';
import type { RuleStore } from '../../rules/rule-store';
import { zhCN } from '../../i18n/zh-CN';

export interface ClassificationTabState {
	selectedTopLevelPath: string | null;
	selectedSegments: string[];
	selectedFilePath: string | null;
	preparedFile: { path: string; content: string } | null;
	preparedSnapshot: { tree: ClassificationTree; activeRules: KnowledgeRules | null } | null;
	uploadConfirmed: boolean;
	recommendation: ClassificationRecommendation | null;
	recommendedPath: string | null;
	movePreview: ChangePreview | null;
	classificationRequestId: number;
	pendingClassification: boolean;
	status: string;
}

export function createClassificationTabState(selectedFilePath: string | null = null): ClassificationTabState {
	return {
		selectedTopLevelPath: null,
		selectedSegments: [],
		selectedFilePath,
		preparedFile: null,
		preparedSnapshot: null,
		uploadConfirmed: false,
		recommendation: null,
		recommendedPath: null,
		movePreview: null,
		classificationRequestId: 0,
		pendingClassification: false,
		status: '',
	};
}

export function selectClassificationTopLevel(state: ClassificationTabState, path: string | null): void {
	const pathChanged = state.selectedTopLevelPath !== path;
	state.selectedTopLevelPath = path;
	state.selectedSegments = path ? [path] : [];
	if (pathChanged) {
		state.preparedFile = null;
		state.preparedSnapshot = null;
		state.uploadConfirmed = false;
	}
	state.recommendation = null;
	state.recommendedPath = null;
	state.movePreview = null;
	state.classificationRequestId += 1;
	state.pendingClassification = false;
	state.status = '';
}

export function selectClassificationPath(state: ClassificationTabState, path: string | null): void {
	if (state.selectedFilePath === path) return;
	state.selectedFilePath = path;
	state.preparedFile = null;
	state.preparedSnapshot = null;
	state.uploadConfirmed = false;
	state.recommendation = null;
	state.recommendedPath = null;
	state.movePreview = null;
	state.status = '';
	state.classificationRequestId += 1;
	state.pendingClassification = false;
}

export function goToParent(state: ClassificationTabState): void {
	if (state.selectedSegments.length > 1) state.selectedSegments.pop();
	else if (state.selectedSegments.length === 1) {
		state.selectedSegments = [];
		state.selectedTopLevelPath = null;
	}
}

export function beginClassificationRequest(state: ClassificationTabState): number {
	state.classificationRequestId += 1;
	state.pendingClassification = true;
	return state.classificationRequestId;
}

export function canApplyClassificationResponse(
	state: ClassificationTabState,
	requestId: number,
	filePath: string,
	snapshot: ClassificationTabState['preparedSnapshot'],
): boolean {
	return state.classificationRequestId === requestId
		&& state.selectedFilePath === filePath
		&& state.preparedSnapshot === snapshot;
}

export function canAnalyzeClassification(state: Pick<ClassificationTabState, 'preparedFile' | 'preparedSnapshot' | 'uploadConfirmed'>): boolean {
	return state.preparedFile !== null && state.preparedSnapshot !== null && state.uploadConfirmed;
}

export function canStartClassification(state: Pick<ClassificationTabState, 'preparedFile' | 'preparedSnapshot' | 'uploadConfirmed' | 'pendingClassification'>): boolean {
	return !state.pendingClassification && canAnalyzeClassification(state);
}

export interface ClassificationFile {
	path: string;
	extension?: string;
}

export interface ClassificationApp {
	vault: {
		getAbstractFileByPath(path: string): ClassificationFile | null;
		getMarkdownFiles(): ClassificationFile[];
		cachedRead(file: ClassificationFile): Promise<string>;
	};
	workspace: {
		getActiveFile(): ClassificationFile | null;
		openLinkText(linktext: string, sourcePath: string, newLeaf: boolean): Promise<void>;
	};
}

export interface ClassificationTabContext {
	app: ClassificationApp;
	plugin: { manifest: { id: string } };
	rootPath: string;
	classificationTreeService: ClassificationTreeService;
	ruleStore: RuleStore;
	aiClient: AiClient;
	changeApplier: ChangeApplier;
	chooseMarkdownFile?(onChoose: (path: string) => void): void;
	revealFolder?(path: string): Promise<void>;
	renderMarkdown?(markdown: string, container: HTMLElement): Promise<void>;
}

type SettingsApp = ClassificationApp & { setting: { open(): void; openTabById(id: string): void } };

function isMarkdownFile(file: ClassificationFile | null): file is ClassificationFile & { extension: string } {
	return typeof file?.extension === 'string' && file.extension.toLocaleLowerCase() === 'md';
}

function button(parent: HTMLElement, text: string, action: () => void, disabled = false): HTMLButtonElement {
	const element = parent.createEl('button');
	element.type = 'button';
	element.textContent = text;
	element.disabled = disabled;
	element.addEventListener('click', action);
	return element;
}

function findNode(nodes: readonly ClassificationNode[], path: string): ClassificationNode | null {
	for (const node of nodes) {
		if (node.path === path) return node;
		const found = findNode(node.children, path);
		if (found) return found;
	}
	return null;
}

export function getClassificationChildNodes(tree: ClassificationTree, segments: readonly string[]): ClassificationNode[] {
	if (segments.length === 0) return tree.nodes;
	const selected = findNode(tree.nodes, segments.at(-1) ?? '');
	return selected?.children ?? [];
}

export function getClassificationNavigationRoot(configuredRootPath: string, availableTopLevelPaths: readonly string[]): string {
	const configuredName = configuredRootPath.split('/').at(-1) ?? configuredRootPath;
	if (!zhCN.classification.systemTabs.some((name) => name === configuredName)) return configuredRootPath;
	const parentPath = configuredRootPath.slice(0, Math.max(0, configuredRootPath.lastIndexOf('/')));
	const hasAllSystems = zhCN.classification.systemTabs.every((name) => availableTopLevelPaths.includes([parentPath, name].filter(Boolean).join('/')));
	return hasAllSystems ? parentPath : configuredRootPath;
}

function pathForRecommendation(tree: ClassificationTree, destinationPath: string): string[] {
	const result: string[] = [];
	let node = findNode(tree.nodes, destinationPath);
	while (node) {
		result.unshift(node.path);
		const parentPath = node.path.slice(0, node.path.lastIndexOf('/'));
		node = findNode(tree.nodes, parentPath);
	}
	return result;
}

function filePathForRecommendation(sourcePath: string, destinationPath: string): string {
	const fileName = sourcePath.split('/').at(-1) ?? sourcePath;
	return `${destinationPath}/${fileName}`;
}

function isConfigurationError(error: unknown): boolean {
	return typeof error === 'object' && error !== null && 'code' in error && (error as AiClientError).code === 'configuration';
}

/** Stateful, runtime-agnostic renderer; Obsidian-specific adapters are provided by the view wiring. */
export class ClassificationTabController {
	private state = createClassificationTabState();
	private configurationError = false;

	async render(container: HTMLElement, context: ClassificationTabContext): Promise<void> {
		this.adoptActiveFile(context.app);
		container.replaceChildren();
		const heading = container.createEl('h3');
		heading.textContent = zhCN.classification.heading;
		const intro = container.createEl('p');
		intro.textContent = zhCN.classification.desc;

		const renderContext = await this.resolveNavigationContext(context);
		let tree: ClassificationTree;
		try {
			tree = await renderContext.classificationTreeService.getTree(renderContext.rootPath);
		} catch (error) {
			this.state.status = error instanceof Error ? error.message : String(error);
			this.renderStatus(container, context);
			return;
		}
		this.renderSystemTabs(container, tree, renderContext);
		this.renderBreadcrumb(container, tree, renderContext);
		const defaultDescription = this.state.selectedTopLevelPath === null
			? await this.loadDefaultDescription(renderContext)
			: null;
		this.renderNodes(container, tree, renderContext, defaultDescription ?? undefined);
		this.renderFilePanel(container, tree, renderContext);
		this.renderStatus(container, renderContext);
	}

	private async resolveNavigationContext(context: ClassificationTabContext): Promise<ClassificationTabContext> {
		const configuredName = context.rootPath.split('/').at(-1) ?? context.rootPath;
		if (!zhCN.classification.systemTabs.some((name) => name === configuredName)) return context;
		const parentPath = context.rootPath.slice(0, Math.max(0, context.rootPath.lastIndexOf('/')));
		try {
			const parentTree = await context.classificationTreeService.getTree(parentPath);
			const rootPath = getClassificationNavigationRoot(context.rootPath, parentTree.nodes.map((node) => node.path));
			return rootPath === context.rootPath ? context : { ...context, rootPath };
		} catch {
			return context;
		}
	}

	private async loadDefaultDescription(context: ClassificationTabContext): Promise<FolderDescription | null> {
		if (typeof context.app.vault.getAbstractFileByPath !== 'function' || typeof context.app.vault.cachedRead !== 'function') return null;
		const file = context.app.vault.getAbstractFileByPath('README.md');
		if (!isMarkdownFile(file)) return null;
		return extractFolderDescription(await context.app.vault.cachedRead(file), 'README');
	}

	private renderSystemTabs(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext): void {
		const tabs = container.createDiv();
		tabs.className = 'classification-system-tabs';
		const defaultTab = button(tabs, zhCN.classification.defaultTab, () => {
			selectClassificationTopLevel(this.state, null);
			void this.render(container, context);
		});
		if (this.state.selectedTopLevelPath === null) defaultTab.addClass('is-active');
		for (const name of zhCN.classification.systemTabs) {
			const path = context.rootPath ? `${context.rootPath}/${name}` : name;
			const node = tree.nodes.find((candidate) => candidate.path === path);
			const tab = button(tabs, name, () => {
				if (!node) return;
				selectClassificationTopLevel(this.state, node.path);
				void this.render(container, context);
			}, !node);
			if (this.state.selectedTopLevelPath === path) tab.addClass('is-active');
		}
	}

	private adoptActiveFile(app: ClassificationApp): void {
		if (this.state.selectedFilePath !== null) return;
		const active = app.workspace.getActiveFile();
		if (!isMarkdownFile(active)) return;
		if (!filterClassificationFiles([active.path], '').includes(active.path)) return;
		this.state.selectedFilePath = active.path;
	}

	private renderBreadcrumb(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext): void {
		const breadcrumb = container.createDiv();
		breadcrumb.className = 'classification-breadcrumb';
		button(breadcrumb, zhCN.classification.root, () => {
			selectClassificationTopLevel(this.state, null);
			void this.render(container, context);
		});
		for (const [index, path] of this.state.selectedSegments.entries()) {
			const node = findNode(tree.nodes, path);
			if (!node) continue;
			const separator = breadcrumb.createSpan();
			separator.textContent = ' › ';
			button(breadcrumb, node.name, () => {
				this.state.selectedSegments = this.state.selectedSegments.slice(0, index + 1);
				void this.render(container, context);
			});
		}
		if (this.state.selectedSegments.length > 0) {
			button(breadcrumb, zhCN.classification.backToParent, () => {
				goToParent(this.state);
				void this.render(container, context);
			});
		}
	}

	private renderNodes(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext, defaultDescription?: FolderDescription): void {
		const selected = this.state.selectedSegments.length > 0 ? findNode(tree.nodes, this.state.selectedSegments.at(-1) ?? '') : null;
		if (selected) this.renderDescription(container, selected, context);
		else this.renderRootDescription(container, tree, context, defaultDescription);

		const nodes = getClassificationChildNodes(tree, this.state.selectedSegments);
		const grid = container.createDiv();
		grid.className = 'classification-card-grid';
		for (const node of nodes) {
			const card = grid.createEl('button');
			card.type = 'button';
			card.className = 'classification-card';
			if (node.path === this.state.selectedSegments.at(-1)) card.addClass('is-current');
			if (node.path === this.state.recommendedPath) card.addClass('is-selected', 'is-recommended');
			const title = card.createEl('strong');
			title.textContent = node.name;
			const summary = card.createSpan();
			summary.className = 'classification-card-summary';
			summary.textContent = node.description.summary;
			card.addEventListener('click', () => {
				this.state.selectedSegments = [...this.state.selectedSegments, node.path];
				void this.render(container, context);
			});
		}
		if (tree.destinations.length === 0) {
			const empty = container.createEl('p');
			empty.textContent = zhCN.classification.noDestinations;
		}
	}

	private renderRootDescription(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext, description = tree.rootDescription): void {
		this.renderDescriptionContent(container, tree.rootPath, description.title, description.markdown, description.warning, context);
	}

	private renderDescription(container: HTMLElement, node: ClassificationNode, context: ClassificationTabContext): void {
		this.renderDescriptionContent(container, node.path, node.description.title, node.description.markdown, node.description.warning, context);
	}

	private renderDescriptionContent(container: HTMLElement, path: string, title: string, markdown: string, warning: string | null, context: ClassificationTabContext): void {
		const detail = container.createEl('section');
		detail.className = 'classification-description';
		const disclosure = detail.createEl('details');
		disclosure.open = true;
		const summary = disclosure.createEl('summary');
		summary.textContent = title || zhCN.classification.root;
		const content = disclosure.createEl(context.renderMarkdown ? 'div' : 'pre');
		if (context.renderMarkdown) void context.renderMarkdown(markdown || zhCN.classification.noDescription, content);
		else content.textContent = markdown || zhCN.classification.noDescription;
		button(disclosure, zhCN.classification.showInExplorer, () => {
			if (context.revealFolder) void context.revealFolder(path);
			else void context.app.workspace.openLinkText(path, '', false);
		});
		if (warning) {
			const warningEl = disclosure.createEl('p');
			warningEl.textContent = zhCN.classification.warning(warning);
		}
	}

	private renderFilePanel(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext): void {
		const panel = container.createEl('section');
		panel.className = 'classification-file-panel';
		const title = panel.createEl('h4');
		title.textContent = zhCN.classification.selectedFile;
		const selected = panel.createEl('p');
		selected.textContent = this.state.selectedFilePath ?? zhCN.classification.noSelectedFile;
		button(panel, zhCN.classification.chooseFile, () => {
			context.chooseMarkdownFile?.((path) => {
				selectClassificationPath(this.state, path);
				void this.render(container, context);
			});
		}, this.state.pendingClassification);
		const actions = panel.createDiv();
		actions.className = 'classification-actions';
		button(actions, zhCN.classification.preparePreview, () => void this.prepare(context, container), this.state.selectedFilePath === null || this.state.pendingClassification);
		button(actions, zhCN.classification.analyze, () => void this.analyze(context, container), !canStartClassification(this.state));

		if (this.state.preparedFile && this.state.preparedSnapshot) {
			const previewTitle = panel.createEl('h4');
			previewTitle.textContent = zhCN.classification.preview;
			const preview = panel.createEl('pre');
			preview.textContent = buildClassificationUploadPreview(this.state.preparedFile, this.state.preparedSnapshot.tree, this.state.preparedSnapshot.activeRules);
			const label = panel.createEl('label');
			const checkbox = label.createEl('input');
			checkbox.type = 'checkbox';
			checkbox.checked = this.state.uploadConfirmed;
			checkbox.addEventListener('change', () => {
				this.state.uploadConfirmed = checkbox.checked;
				void this.render(container, context);
			});
			label.appendText(` ${zhCN.classification.uploadConfirmation}`);
			const hint = panel.createEl('p');
			hint.textContent = zhCN.classification.uploadConfirmationDesc;
		}
		if (this.state.recommendation) this.renderRecommendation(panel, tree, context, container);
	}

	private async prepare(context: ClassificationTabContext, container: HTMLElement): Promise<void> {
		try {
			const path = this.state.selectedFilePath;
			if (!path) throw new Error(zhCN.classification.noSelectedFile);
			const file = context.app.vault.getAbstractFileByPath(path);
			if (!isMarkdownFile(file)) throw new Error(zhCN.classification.fileMissing(path));
			const tree = await context.classificationTreeService.getTree(context.rootPath);
			const activeRules = await context.ruleStore.loadEffectiveRules();
			this.state.classificationRequestId += 1;
			this.state.pendingClassification = false;
			this.state.preparedFile = { path: file.path, content: await context.app.vault.cachedRead(file) };
			this.state.preparedSnapshot = { tree, activeRules };
			this.state.uploadConfirmed = false;
			this.state.recommendation = null;
			this.state.recommendedPath = null;
			this.state.movePreview = null;
			this.state.status = '';
			this.configurationError = false;
		} catch (error) {
			this.state.status = error instanceof Error ? error.message : String(error);
		}
		await this.render(container, context);
	}

	private async analyze(context: ClassificationTabContext, container: HTMLElement): Promise<void> {
		let requestId: number | null = null;
		let preparedFile: ClassificationTabState['preparedFile'] = null;
		let preparedSnapshot: ClassificationTabState['preparedSnapshot'] = null;
		let stalePreparedSnapshot = false;
		try {
			if (!canStartClassification(this.state) || !this.state.preparedFile || !this.state.preparedSnapshot) return;
			preparedFile = this.state.preparedFile;
			preparedSnapshot = this.state.preparedSnapshot;
			requestId = beginClassificationRequest(this.state);
			const tree = await context.classificationTreeService.getTree(context.rootPath);
			if (tree.destinations.length === 0) throw new Error(zhCN.classification.noDestinations);
			const activeRules = await context.ruleStore.loadEffectiveRules();
			if (tree.revision !== preparedSnapshot.tree.revision || JSON.stringify(activeRules) !== JSON.stringify(preparedSnapshot.activeRules)) {
				this.clearPreparedSnapshot();
				stalePreparedSnapshot = true;
				throw new Error(zhCN.classification.stale);
			}
			this.state.status = zhCN.classification.analyzing;
			await this.render(container, context);
			const recommendation = await context.aiClient.classify({
				file: preparedFile,
				candidates: preparedSnapshot.tree.destinations,
				taxonomyRevision: preparedSnapshot.tree.revision,
				ruleGuidance: preparedSnapshot.tree.rootDescription.markdown,
				activeRules: preparedSnapshot.activeRules,
			});
			if (!canApplyClassificationResponse(this.state, requestId, preparedFile.path, preparedSnapshot)) return;
			const latestTree = await context.classificationTreeService.getTree(context.rootPath);
			if (!isRecommendationCurrent(recommendation, latestTree)) throw new Error(zhCN.classification.stale);
			this.state.recommendation = recommendation;
			this.state.recommendedPath = recommendation.destinationPath;
			const recommendationSegments = pathForRecommendation(latestTree, recommendation.destinationPath);
			this.state.selectedTopLevelPath = recommendationSegments[0] ?? null;
			this.state.selectedSegments = recommendationSegments.slice(0, -1);
			this.state.status = '';
			this.configurationError = false;
		} catch (error) {
			if (!stalePreparedSnapshot && requestId !== null && preparedFile && preparedSnapshot && !canApplyClassificationResponse(this.state, requestId, preparedFile.path, preparedSnapshot)) return;
			if (stalePreparedSnapshot) {
				this.state.status = zhCN.classification.stale;
				this.configurationError = false;
			} else {
				this.state.status = zhCN.classification.analysisFailed(error instanceof Error ? error.message : String(error));
				this.configurationError = isConfigurationError(error);
				if (this.configurationError) this.state.status = zhCN.classification.configurationRequired;
			}
		} finally {
			if (requestId === null || this.state.classificationRequestId === requestId) this.state.pendingClassification = false;
		}
		await this.render(container, context);
	}

	private clearPreparedSnapshot(): void {
		this.state.preparedFile = null;
		this.state.preparedSnapshot = null;
		this.state.uploadConfirmed = false;
		this.state.recommendation = null;
		this.state.recommendedPath = null;
		this.state.movePreview = null;
		this.state.classificationRequestId += 1;
		this.state.pendingClassification = false;
	}

	private renderRecommendation(panel: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext, container: HTMLElement): void {
		const recommendation = this.state.recommendation;
		if (!recommendation || !this.state.selectedFilePath) return;
		const result = panel.createEl('section');
		result.className = 'classification-recommendation';
		const title = result.createEl('h4');
		title.textContent = zhCN.classification.recommendation;
		const rationale = result.createEl('p');
		rationale.textContent = recommendation.rationale;
		const target = filePathForRecommendation(this.state.selectedFilePath, recommendation.destinationPath);
		const paths = result.createEl('p');
		paths.textContent = zhCN.classification.recommendationPath(this.state.selectedFilePath, target);
		const actions = result.createDiv();
		actions.className = 'classification-actions';
		let plan: import('../../changes/change-plan').ChangePlan | null;
		try {
			plan = createClassificationMovePlan(this.state.selectedFilePath, recommendation, tree);
		} catch {
			const stale = result.createEl('p');
			stale.textContent = zhCN.classification.stale;
			return;
		}
		if (plan === null) {
			const correct = result.createEl('p');
			correct.textContent = zhCN.classification.alreadyCorrect;
		} else {
			button(actions, zhCN.classification.previewMove, () => void this.previewMove(plan, context, container), this.state.pendingClassification);
			if (this.state.movePreview) button(actions, zhCN.classification.confirmMove, () => void this.confirmMove(context, container), this.state.pendingClassification);
		}
		if (this.state.movePreview) {
			const preview = result.createEl('pre');
			preview.className = 'classification-move-preview';
			preview.textContent = this.state.movePreview.plan.diff ?? target;
		}
	}

	private async previewMove(plan: import('../../changes/change-plan').ChangePlan, context: ClassificationTabContext, container: HTMLElement): Promise<void> {
		try {
			const rules = await context.ruleStore.loadEffectiveRules();
			if (!rules) throw new Error(zhCN.ai.noEffectiveRules);
			const sourcePath = this.state.selectedFilePath;
			if (!sourcePath) throw new Error(zhCN.classification.noSelectedFile);
			this.state.movePreview = await createChangePreview(plan, {
				vault: { read: async (path) => {
					const file = context.app.vault.getAbstractFileByPath(path);
					if (!isMarkdownFile(file)) throw new Error(zhCN.classification.fileMissing(path));
					return context.app.vault.cachedRead(file);
				} },
				sourcePath,
				ruleVersion: rules.schemaVersion,
			});
			this.state.status = '';
		} catch (error) {
			this.state.status = zhCN.classification.moveFailed(error instanceof Error ? error.message : String(error));
		}
		await this.render(container, context);
	}

	private async confirmMove(context: ClassificationTabContext, container: HTMLElement): Promise<void> {
		try {
			const preview = this.state.movePreview;
			const recommendation = this.state.recommendation;
			if (!preview || !recommendation) throw new Error(zhCN.classification.prepareFirst);
			const tree = await context.classificationTreeService.getTree(context.rootPath);
			if (!isRecommendationCurrent(recommendation, tree)) throw new Error(zhCN.classification.stale);
			const rules = await context.ruleStore.loadEffectiveRules();
			if (!rules) throw new Error(zhCN.ai.noEffectiveRules);
			const result = (await context.changeApplier.apply([preview], rules.actions))[0];
			if (!result) throw new Error(zhCN.ai.noApplyResult);
			this.state.status = zhCN.classification.moveResult(result.message);
			if (result.status === 'applied') {
				this.state.selectedFilePath = result.target;
				this.clearPreparedSnapshot();
			}
		} catch (error) {
			this.state.status = zhCN.classification.moveFailed(error instanceof Error ? error.message : String(error));
		}
		await this.render(container, context);
	}

	private renderStatus(container: HTMLElement, context: ClassificationTabContext): void {
		if (!this.state.status) return;
		const status = container.createEl('p');
		status.textContent = this.state.status;
		if (this.configurationError) {
			button(container, zhCN.classification.openSettings, () => this.openSettings(context));
		}
	}

	openSettings(context: ClassificationTabContext): void {
		const app = context.app as SettingsApp;
		app.setting.open();
		app.setting.openTabById(context.plugin.manifest.id);
	}
}
