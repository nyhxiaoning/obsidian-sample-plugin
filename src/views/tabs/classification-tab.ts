import type { ClassificationNode, ClassificationTree } from '../../classification/types';
import { extractFolderDescription } from '../../classification/folder-description';
import type { FolderDescription } from '../../classification/types';
import type { ClassificationTreeService } from '../../classification/classification-tree-service';
import { zhCN } from '../../i18n/zh-CN';

export interface ClassificationTabState {
	selectedTopLevelPath: string | null;
	selectedSegments: string[];
	status: string;
}

export function createClassificationTabState(): ClassificationTabState {
	return {
		selectedTopLevelPath: null,
		selectedSegments: [],
		status: '',
	};
}

export function selectClassificationTopLevel(state: ClassificationTabState, path: string | null): void {
	state.selectedTopLevelPath = path;
	state.selectedSegments = path ? [path] : [];
	state.status = '';
}

export function goToParent(state: ClassificationTabState): void {
	if (state.selectedSegments.length > 1) state.selectedSegments.pop();
	else if (state.selectedSegments.length === 1) {
		state.selectedSegments = [];
		state.selectedTopLevelPath = null;
	}
}

export interface ClassificationApp {
	vault: {
		getAbstractFileByPath(path: string): ClassificationFile | null;
		cachedRead(file: ClassificationFile): Promise<string>;
	};
	workspace: { openLinkText(linktext: string, sourcePath: string, newLeaf: boolean): Promise<void>; };
}

export interface ClassificationFile {
	path: string;
	extension?: string;
}

export interface ClassificationTabContext {
	app: ClassificationApp;
	plugin: { manifest: { id: string } };
	rootPath: string;
	classificationTreeService: ClassificationTreeService;
	revealFolder?(path: string): Promise<void>;
	renderMarkdown?(markdown: string, container: HTMLElement): Promise<void>;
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

/** Stateful, runtime-agnostic renderer; Obsidian-specific adapters are provided by the view wiring. */
export class ClassificationTabController {
	private state = createClassificationTabState();

	async render(container: HTMLElement, context: ClassificationTabContext): Promise<void> {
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
			this.renderStatus(container);
			return;
		}
		this.renderSystemTabs(container, tree, renderContext);
		this.renderBreadcrumb(container, tree, renderContext);
		const defaultDescription = this.state.selectedTopLevelPath === null
			? await this.loadDefaultDescription(renderContext)
			: null;
		this.renderNodes(container, tree, renderContext, defaultDescription ?? undefined);
		this.renderStatus(container);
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
		if (!file || file.extension?.toLocaleLowerCase() !== 'md') return null;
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

	private renderStatus(container: HTMLElement): void {
		if (!this.state.status) return;
		const status = container.createEl('p');
		status.textContent = this.state.status;
	}
}
