import type { ChangePreview } from '../../changes/diff-preview';
import { createChangePreview } from '../../changes/diff-preview';
import type { ChangeApplier } from '../../changes/change-applier';
import type { AiClient, AiClientError } from '../../ai/openai-compatible-client';
import { buildClassificationUploadPreview, createClassificationMovePlan, filterClassificationFiles, isRecommendationCurrent } from '../../classification/classification-workflow';
import type { ClassificationNode, ClassificationTree, ClassificationRecommendation } from '../../classification/types';
import type { ClassificationTreeService } from '../../classification/classification-tree-service';
import type { RuleStore } from '../../rules/rule-store';
import { zhCN } from '../../i18n/zh-CN';

export interface ClassificationTabState {
	selectedSegments: string[];
	selectedFilePath: string | null;
	preparedFile: { path: string; content: string } | null;
	uploadConfirmed: boolean;
	recommendation: ClassificationRecommendation | null;
	movePreview: ChangePreview | null;
	status: string;
}

export function createClassificationTabState(selectedFilePath: string | null = null): ClassificationTabState {
	return {
		selectedSegments: [],
		selectedFilePath,
		preparedFile: null,
		uploadConfirmed: false,
		recommendation: null,
		movePreview: null,
		status: '',
	};
}

export function selectClassificationPath(state: ClassificationTabState, path: string | null): void {
	if (state.selectedFilePath === path) return;
	state.selectedFilePath = path;
	state.preparedFile = null;
	state.uploadConfirmed = false;
	state.recommendation = null;
	state.movePreview = null;
	state.status = '';
}

export function canAnalyzeClassification(state: Pick<ClassificationTabState, 'preparedFile' | 'uploadConfirmed'>): boolean {
	return state.preparedFile !== null && state.uploadConfirmed;
}

export interface ClassificationFile {
	path: string;
	extension: string;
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

function isMarkdownFile(file: ClassificationFile | null): file is ClassificationFile {
	return file?.extension.toLocaleLowerCase() === 'md';
}

function button(parent: HTMLElement, text: string, action: () => void, disabled = false): HTMLButtonElement {
	const element = document.createElement('button');
	element.type = 'button';
	element.textContent = text;
	element.disabled = disabled;
	element.addEventListener('click', action);
	parent.append(element);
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

function nodesAtSelection(tree: ClassificationTree, segments: readonly string[]): ClassificationNode[] {
	if (segments.length === 0) return tree.nodes;
	const selected = findNode(tree.nodes, segments.at(-1) ?? '');
	return selected?.children ?? [];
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
		const heading = document.createElement('h3');
		heading.textContent = zhCN.classification.heading;
		container.append(heading);
		const intro = document.createElement('p');
		intro.textContent = zhCN.classification.desc;
		container.append(intro);

		let tree: ClassificationTree;
		try {
			tree = await context.classificationTreeService.getTree(context.rootPath);
		} catch (error) {
			this.state.status = error instanceof Error ? error.message : String(error);
			this.renderStatus(container, context);
			return;
		}
		this.renderBreadcrumb(container, tree, context);
		this.renderNodes(container, tree, context);
		this.renderFilePanel(container, tree, context);
		this.renderStatus(container, context);
	}

	private adoptActiveFile(app: ClassificationApp): void {
		if (this.state.selectedFilePath !== null) return;
		const active = app.workspace.getActiveFile();
		if (!isMarkdownFile(active)) return;
		if (!filterClassificationFiles([active.path], '').includes(active.path)) return;
		this.state.selectedFilePath = active.path;
	}

	private renderBreadcrumb(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext): void {
		const breadcrumb = document.createElement('div');
		breadcrumb.className = 'classification-breadcrumb';
		button(breadcrumb, zhCN.classification.root, () => {
			this.state.selectedSegments = [];
			void this.render(container, context);
		});
		for (const [index, path] of this.state.selectedSegments.entries()) {
			const node = findNode(tree.nodes, path);
			if (!node) continue;
			const separator = document.createElement('span');
			separator.textContent = ' › ';
			breadcrumb.append(separator);
			button(breadcrumb, node.name, () => {
				this.state.selectedSegments = this.state.selectedSegments.slice(0, index + 1);
				void this.render(container, context);
			});
		}
		container.append(breadcrumb);
	}

	private renderNodes(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext): void {
		const selected = this.state.selectedSegments.length > 0 ? findNode(tree.nodes, this.state.selectedSegments.at(-1) ?? '') : null;
		if (selected) this.renderDescription(container, selected, context);
		else this.renderRootDescription(container, tree, context);

		const nodes = nodesAtSelection(tree, this.state.selectedSegments);
		const grid = document.createElement('div');
		grid.className = 'classification-card-grid';
		for (const node of nodes) {
			const card = document.createElement('button');
			card.type = 'button';
			card.className = 'classification-card';
			const title = document.createElement('strong');
			title.textContent = node.name;
			const summary = document.createElement('span');
			summary.textContent = node.description.summary;
			card.append(title, summary);
			card.addEventListener('click', () => {
				this.state.selectedSegments = [...this.state.selectedSegments, node.path];
				void this.render(container, context);
			});
			grid.append(card);
		}
		container.append(grid);
		if (tree.destinations.length === 0) {
			const empty = document.createElement('p');
			empty.textContent = zhCN.classification.noDestinations;
			container.append(empty);
		}
	}

	private renderRootDescription(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext): void {
		this.renderDescriptionContent(container, tree.rootPath, tree.rootDescription.markdown, tree.rootDescription.warning, context);
	}

	private renderDescription(container: HTMLElement, node: ClassificationNode, context: ClassificationTabContext): void {
		this.renderDescriptionContent(container, node.path, node.description.markdown, node.description.warning, context);
	}

	private renderDescriptionContent(container: HTMLElement, path: string, markdown: string, warning: string | null, context: ClassificationTabContext): void {
		const detail = document.createElement('section');
		detail.className = 'classification-description';
		const pathEl = document.createElement('code');
		pathEl.textContent = path || '/';
		const content = document.createElement(context.renderMarkdown ? 'div' : 'pre');
		if (context.renderMarkdown) void context.renderMarkdown(markdown || zhCN.classification.noDescription, content);
		else content.textContent = markdown || zhCN.classification.noDescription;
		detail.append(pathEl, content);
		button(detail, zhCN.classification.showInExplorer, () => {
			if (context.revealFolder) void context.revealFolder(path);
			else void context.app.workspace.openLinkText(path, '', false);
		});
		if (warning) {
			const warningEl = document.createElement('p');
			warningEl.textContent = zhCN.classification.warning(warning);
			detail.append(warningEl);
		}
		container.append(detail);
	}

	private renderFilePanel(container: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext): void {
		const panel = document.createElement('section');
		panel.className = 'classification-file-panel';
		const title = document.createElement('h4');
		title.textContent = zhCN.classification.selectedFile;
		const selected = document.createElement('p');
		selected.textContent = this.state.selectedFilePath ?? zhCN.classification.noSelectedFile;
		panel.append(title, selected);
		button(panel, zhCN.classification.chooseFile, () => {
			context.chooseMarkdownFile?.((path) => {
				selectClassificationPath(this.state, path);
				void this.render(container, context);
			});
		});
		const actions = document.createElement('div');
		actions.className = 'classification-actions';
		button(actions, zhCN.classification.preparePreview, () => void this.prepare(tree, context, container), this.state.selectedFilePath === null);
		panel.append(actions);

		if (this.state.preparedFile) {
			const previewTitle = document.createElement('h4');
			previewTitle.textContent = zhCN.classification.preview;
			const preview = document.createElement('pre');
			preview.textContent = buildClassificationUploadPreview(this.state.preparedFile, tree, this.activeRules);
			const label = document.createElement('label');
			const checkbox = document.createElement('input');
			checkbox.type = 'checkbox';
			checkbox.checked = this.state.uploadConfirmed;
			checkbox.addEventListener('change', () => {
				this.state.uploadConfirmed = checkbox.checked;
				void this.render(container, context);
			});
			label.append(checkbox, ` ${zhCN.classification.uploadConfirmation}`);
			const hint = document.createElement('p');
			hint.textContent = zhCN.classification.uploadConfirmationDesc;
			panel.append(previewTitle, preview, label, hint);
			button(actions, zhCN.classification.analyze, () => void this.analyze(context, container), !canAnalyzeClassification(this.state));
		}
		if (this.state.recommendation) this.renderRecommendation(panel, tree, context, container);
		container.append(panel);
	}

	private activeRules: import('../../rules/rule-schema').KnowledgeRules | null = null;

	private async prepare(tree: ClassificationTree, context: ClassificationTabContext, container: HTMLElement): Promise<void> {
		try {
			const path = this.state.selectedFilePath;
			if (!path) throw new Error(zhCN.classification.noSelectedFile);
			const file = context.app.vault.getAbstractFileByPath(path);
			if (!isMarkdownFile(file)) throw new Error(zhCN.classification.fileMissing(path));
			this.activeRules = await context.ruleStore.loadEffectiveRules();
			this.state.preparedFile = { path: file.path, content: await context.app.vault.cachedRead(file) };
			this.state.uploadConfirmed = false;
			this.state.recommendation = null;
			this.state.movePreview = null;
			this.state.status = '';
			this.configurationError = false;
			void tree;
		} catch (error) {
			this.state.status = error instanceof Error ? error.message : String(error);
		}
		await this.render(container, context);
	}

	private async analyze(context: ClassificationTabContext, container: HTMLElement): Promise<void> {
		try {
			if (!canAnalyzeClassification(this.state) || !this.state.preparedFile) throw new Error(zhCN.classification.prepareFirst);
			const tree = await context.classificationTreeService.getTree(context.rootPath);
			if (tree.destinations.length === 0) throw new Error(zhCN.classification.noDestinations);
			this.activeRules = await context.ruleStore.loadEffectiveRules();
			this.state.status = zhCN.classification.analyzing;
			await this.render(container, context);
			const recommendation = await context.aiClient.classify({
				file: this.state.preparedFile,
				candidates: tree.destinations,
				taxonomyRevision: tree.revision,
				ruleGuidance: tree.rootDescription.markdown,
				activeRules: this.activeRules,
			});
			const latestTree = await context.classificationTreeService.getTree(context.rootPath);
			if (!isRecommendationCurrent(recommendation, latestTree)) throw new Error(zhCN.classification.stale);
			this.state.recommendation = recommendation;
			this.state.selectedSegments = pathForRecommendation(latestTree, recommendation.destinationPath);
			this.state.status = '';
			this.configurationError = false;
		} catch (error) {
			this.state.status = zhCN.classification.analysisFailed(error instanceof Error ? error.message : String(error));
			this.configurationError = isConfigurationError(error);
			if (this.configurationError) this.state.status = zhCN.classification.configurationRequired;
		}
		await this.render(container, context);
	}

	private renderRecommendation(panel: HTMLElement, tree: ClassificationTree, context: ClassificationTabContext, container: HTMLElement): void {
		const recommendation = this.state.recommendation;
		if (!recommendation || !this.state.selectedFilePath) return;
		const result = document.createElement('section');
		result.className = 'classification-recommendation';
		const title = document.createElement('h4');
		title.textContent = zhCN.classification.recommendation;
		const rationale = document.createElement('p');
		rationale.textContent = recommendation.rationale;
		const target = filePathForRecommendation(this.state.selectedFilePath, recommendation.destinationPath);
		const paths = document.createElement('p');
		paths.textContent = zhCN.classification.recommendationPath(this.state.selectedFilePath, target);
		result.append(title, rationale, paths);
		const actions = document.createElement('div');
		actions.className = 'classification-actions';
		const plan = createClassificationMovePlan(this.state.selectedFilePath, recommendation, tree);
		if (plan === null) {
			const correct = document.createElement('p');
			correct.textContent = zhCN.classification.alreadyCorrect;
			result.append(correct);
		} else {
			button(actions, zhCN.classification.previewMove, () => void this.previewMove(plan, context, container));
			if (this.state.movePreview) button(actions, zhCN.classification.confirmMove, () => void this.confirmMove(context, container));
			result.append(actions);
		}
		if (this.state.movePreview) {
			const preview = document.createElement('pre');
			preview.className = 'classification-move-preview';
			preview.textContent = this.state.movePreview.plan.diff ?? target;
			result.append(preview);
		}
		panel.append(result);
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
				this.state.preparedFile = null;
				this.state.uploadConfirmed = false;
				this.state.movePreview = null;
			}
		} catch (error) {
			this.state.status = zhCN.classification.moveFailed(error instanceof Error ? error.message : String(error));
		}
		await this.render(container, context);
	}

	private renderStatus(container: HTMLElement, context: ClassificationTabContext): void {
		if (!this.state.status) return;
		const status = document.createElement('p');
		status.textContent = this.state.status;
		container.append(status);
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
