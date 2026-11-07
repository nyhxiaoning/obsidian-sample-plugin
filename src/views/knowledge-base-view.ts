import { ItemView, MarkdownRenderer, TFolder, WorkspaceLeaf } from 'obsidian';
import type KnowledgeBasePlugin from '../main';
import { ClassificationTreeService, shouldInvalidateClassificationTree } from '../classification/classification-tree-service';
import { ClassificationTabController } from './tabs/classification-tab';
import { DailyPlanTabController } from './tabs/daily-plan-tab';
import { InterviewTabController } from './tabs/interview-tab';
import { zhCN } from '../i18n/zh-CN';

export const VIEW_TYPE_KNOWLEDGE_BASE = 'knowledge-base-assistant-view';
export type KnowledgeBaseTab = 'classification' | 'daily-plan' | 'interview';

export interface KnowledgeBaseViewServices {
	plugin: KnowledgeBasePlugin;
	classificationTreeService: ClassificationTreeService;
}

export class KnowledgeBaseView extends ItemView {
	private activeTab: KnowledgeBaseTab = 'classification';
	private readonly classificationTab = new ClassificationTabController();
	private readonly dailyPlanTab = new DailyPlanTabController();
	private readonly interviewTab = new InterviewTabController();

	constructor(leaf: WorkspaceLeaf, private readonly services: KnowledgeBaseViewServices) {
		super(leaf);
	}

	getViewType(): string { return VIEW_TYPE_KNOWLEDGE_BASE; }
	getDisplayText(): string { return zhCN.plugin.viewTitle; }
	getIcon(): string { return 'book-open'; }

	async onOpen(): Promise<void> {
		this.registerEvent(this.app.workspace.on('file-open', () => void this.render()));
		this.registerEvent(this.app.vault.on('create', (file) => this.handleClassificationVaultChange(file.path)));
		this.registerEvent(this.app.vault.on('delete', (file) => this.handleClassificationVaultChange(file.path)));
		this.registerEvent(this.app.vault.on('modify', (file) => this.handleClassificationVaultChange(file.path)));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => this.handleClassificationVaultChange(file.path, oldPath)));
		await this.render();
	}

	async onClose(): Promise<void> {
		this.interviewTab.destroy();
		this.contentEl.empty();
	}

	activateTab(tab: KnowledgeBaseTab): void {
		this.activeTab = tab;
		void this.render();
	}

	private async render(): Promise<void> {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('knowledge-base-assistant');

		const header = contentEl.createDiv('knowledge-base-header');
		header.createEl('h2', { text: zhCN.plugin.viewTitle });
		const tabs = contentEl.createDiv('knowledge-base-tabs');
		const tabLabels: Array<[KnowledgeBaseTab, string]> = [
			['classification', zhCN.tabs.classification],
			['daily-plan', zhCN.tabs.dailyPlan],
			['interview', zhCN.tabs.interview],
		];
		for (const [tab, label] of tabLabels) {
			const button = tabs.createEl('button', { text: label });
			button.toggleClass('is-active', tab === this.activeTab);
			button.addEventListener('click', () => this.activateTab(tab));
		}

		const body = contentEl.createDiv('knowledge-base-tab-content');
		const rootPath = this.services.plugin.settings.knowledgeBaseRoot;
		if (this.activeTab === 'classification') {
			await this.classificationTab.render(body, {
				app: this.app,
				plugin: this.services.plugin,
				rootPath,
				classificationTreeService: this.services.classificationTreeService,
				revealFolder: async (path) => this.revealFolder(path),
				renderMarkdown: (markdown, container) => MarkdownRenderer.render(this.app, markdown, container, '', this),
			});
		}
		if (this.activeTab === 'daily-plan') this.dailyPlanTab.render(body);
		if (this.activeTab === 'interview') {
			this.interviewTab.render(body, this.services.plugin.settings.interviewPlan, (state) => {
				this.services.plugin.settings.interviewPlan = state;
				void this.services.plugin.saveSettings();
			});
		}
	}

	private handleClassificationVaultChange(...paths: string[]): void {
		const rootPath = this.services.plugin.settings.knowledgeBaseRoot;
		if (!paths.some((path) => shouldInvalidateClassificationTree(path, rootPath))) return;
		this.services.classificationTreeService.invalidate();
		if (this.activeTab === 'classification') void this.render();
	}

	private async revealFolder(path: string): Promise<void> {
		const folder = this.app.vault.getAbstractFileByPath(path);
		if (!(folder instanceof TFolder)) return;
		const explorer = this.app.workspace.getLeavesOfType('file-explorer')[0]?.view as unknown as { revealInFolder?: (target: TFolder) => void } | undefined;
		if (explorer?.revealInFolder) explorer.revealInFolder(folder);
		else await this.app.workspace.openLinkText(folder.path, '', false);
	}
}
