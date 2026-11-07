import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createClassificationTabState, getClassificationChildNodes, getClassificationNavigationRoot, goToParent, selectClassificationTopLevel, ClassificationTabController } from '../../src/views/tabs/classification-tab';
import type { ClassificationNode, ClassificationTree, FolderDescription } from '../../src/classification/types';
import type { ClassificationTabContext } from '../../src/views/tabs/classification-tab';

function createClassificationTree(): ClassificationTree {
	const description = (summary: string, markdown: string): FolderDescription => ({ title: summary, summary, markdown, sourcePath: null, warning: null });
	const node = (name: string, path: string, depth: 1 | 2 | 3, summary: string, children: ClassificationNode[] = []): ClassificationNode => ({
		name, path, depth, description: description(summary, `# ${name}\n${summary}`), children,
	});
	return {
		rootPath: 'kb',
		rootDescription: description('分类指南', '# 分类指南\n根目录。'),
		revision: 'r1',
		nodes: [
			node('体系', 'kb/体系', 1, '主分类体系', [
				node('资产', 'kb/体系/资产', 2, '资产分类', [
					node('技术', 'kb/体系/资产/技术', 3, '技术知识。'),
					node('方法', 'kb/体系/资产/方法', 3, '方法论文。'),
				]),
				node('实践', 'kb/体系/实践', 2, '实践记录', [
					node('日常', 'kb/体系/实践/日常', 3, '日常记录。'),
				]),
			]),
			node('收藏', 'kb/收藏', 1, '收藏夹', [
				node('笔记', 'kb/收藏/笔记', 2, '收藏笔记', []),
			]),
		],
		destinations: [
			{ path: 'kb/体系/资产/技术', name: '技术', description: '技术知识。' },
			{ path: 'kb/体系/资产/方法', name: '方法', description: '方法论文。' },
			{ path: 'kb/体系/实践/日常', name: '日常', description: '日常记录。' },
			{ path: 'kb/收藏/笔记', name: '笔记', description: '收藏笔记' },
		],
	};
}

function mockContext(tree: ClassificationTree): ClassificationTabContext {
	return {
		app: { vault: {}, workspace: {} } as unknown as ClassificationTabContext['app'],
		plugin: { manifest: { id: 'test' } },
		rootPath: 'kb',
		classificationTreeService: { getTree: async () => tree } as unknown as ClassificationTabContext['classificationTreeService'],
	};
}

/** Minimal DOM shim: enough of the Obsidian HTMLElement surface to render the
 *  stateful controller in Node without pulling in a DOM dependency. */
class MockElement {
	readonly children: MockElement[] = [];
	className = '';
	textContent = '';
	type = '';
	disabled = false;
	checked = false;
	constructor(readonly tag: string) {}
	readonly classList = {
		add: (...names: string[]) => {
			const tokens = this.className.split(/\s+/).filter(Boolean);
			for (const name of names) if (!tokens.includes(name)) tokens.push(name);
			this.className = tokens.join(' ');
		},
	};
	createEl(tag: string): MockElement {
		const el = new MockElement(tag);
		this.children.push(el);
		return el;
	}
	createDiv(): MockElement {
		const el = new MockElement('div');
		this.children.push(el);
		return el;
	}
	createSpan(): MockElement {
		const el = new MockElement('span');
		this.children.push(el);
		return el;
	}
	addClass(...names: string[]) { this.classList.add(...names); }
	replaceChildren() { this.children.length = 0; }
	appendText(text: string) { this.textContent += text; }
	addEventListener() {}
}

function queryAll(root: MockElement, predicate: (el: MockElement) => boolean): MockElement[] {
	const results: MockElement[] = [];
	const walk = (el: MockElement) => {
		if (predicate(el)) results.push(el);
		for (const child of el.children) walk(child);
	};
	walk(root);
	return results;
}

void describe('classification tab state', () => {
	void it('starts at the root and switches systems', () => {
		const state = createClassificationTabState();
		assert.equal(state.selectedTopLevelPath, null);
		state.selectedSegments = ['kb/体系', 'kb/体系/资产'];
		selectClassificationTopLevel(state, 'kb/收藏');
		assert.equal(state.selectedTopLevelPath, 'kb/收藏');
		assert.deepEqual(state.selectedSegments, ['kb/收藏']);
		state.selectedSegments = ['kb/收藏', 'kb/收藏/笔记'];
		selectClassificationTopLevel(state, 'kb/收藏');
		assert.deepEqual(state.selectedSegments, ['kb/收藏']);
		selectClassificationTopLevel(state, null);
		assert.equal(state.selectedTopLevelPath, null);
		assert.deepEqual(state.selectedSegments, []);
	});
});

void describe('classification navigation helpers', () => {
	const tree = createClassificationTree();

	void it('returns root nodes when no level is selected', () => {
		const state = createClassificationTabState();
		assert.deepEqual(getClassificationChildNodes(tree, state.selectedSegments).map((n) => n.path), ['kb/体系', 'kb/收藏']);
	});

	void it('uses the common parent when the configured root is one of the systems', () => {
		assert.equal(
			getClassificationNavigationRoot('kb/01-个人成长系统', ['kb/01-个人成长系统', 'kb/02-个人第二大脑', 'kb/03-价值写作系统']),
			'kb',
		);
		assert.equal(getClassificationNavigationRoot('kb', ['kb/其他']), 'kb');
	});

	void it('returns only the selected node direct children at each level', () => {
		const state = createClassificationTabState();
		state.selectedSegments = ['kb/体系'];
		assert.deepEqual(getClassificationChildNodes(tree, state.selectedSegments).map((n) => n.path), ['kb/体系/资产', 'kb/体系/实践']);
		state.selectedSegments = ['kb/体系', 'kb/体系/资产'];
		assert.deepEqual(getClassificationChildNodes(tree, state.selectedSegments).map((n) => n.path), ['kb/体系/资产/技术', 'kb/体系/资产/方法']);
		state.selectedSegments = ['kb/收藏'];
		assert.deepEqual(getClassificationChildNodes(tree, state.selectedSegments).map((n) => n.path), ['kb/收藏/笔记']);
	});

	void it('pops exactly one selected segment', () => {
		const state = createClassificationTabState();
		state.selectedSegments = ['kb/体系', 'kb/体系/资产', 'kb/体系/资产/技术'];

		goToParent(state);
		assert.deepEqual(state.selectedSegments, ['kb/体系', 'kb/体系/资产']);
		goToParent(state);
		assert.deepEqual(state.selectedSegments, ['kb/体系']);

		// idempotent at the root: nothing left to pop
		state.selectedSegments = [];
		goToParent(state);
		assert.deepEqual(state.selectedSegments, []);
	});
});

void describe('classification card rendering contract', () => {
	const tree = createClassificationTree();

	void it('renders only direct children with a clamped summary hook', async () => {
		const controller = new ClassificationTabController();
		const anyController = controller as unknown as { state: ReturnType<typeof createClassificationTabState> };
		anyController.state.selectedSegments = ['kb/体系', 'kb/体系/资产'];

		const container = new MockElement('div');
		await controller.render(container as unknown as HTMLElement, mockContext(tree));

		// Only the two direct children of the selected folder are rendered as cards.
		const cards = queryAll(container, (el) => el.tag === 'button' && el.className.includes('classification-card'));
		const tech = tree.nodes[0]!.children[0]!.children[0]!;
		const method = tree.nodes[0]!.children[0]!.children[1]!;
		assert.deepEqual(cards.map((c) => c.children.find((child) => child.tag === 'strong')?.textContent), [tech.name, method.name]);

		// Every card summary carries the public two-line clamp hook and mirrors its node summary.
		const summaries = queryAll(container, (el) => el.tag === 'span' && el.className.includes('classification-card-summary'));
		assert.equal(summaries.length, cards.length);
		assert.equal(cards[0]!.children.find((child) => child.tag === 'span' && child.className.includes('classification-card-summary'))?.textContent, tech.description.summary);
		assert.equal(cards[1]!.children.find((child) => child.tag === 'span' && child.className.includes('classification-card-summary'))?.textContent, method.description.summary);

		assert.equal(cards.filter((c) => c.className.includes('is-current')).length, 0);
	});

	void it('renders root children at the top level and keeps the breadcrumb reachable', async () => {
		const controller = new ClassificationTabController();
		const container = new MockElement('div');
		await controller.render(container as unknown as HTMLElement, mockContext(tree));

		const cards = queryAll(container, (el) => el.tag === 'button' && el.className.includes('classification-card'));
		assert.deepEqual(cards.map((c) => c.children.find((child) => child.tag === 'strong')?.textContent), ['体系', '收藏']);
	});

	void it('renders the fixed system tabs and an expanded README disclosure', async () => {
		const controller = new ClassificationTabController();
		const container = new MockElement('div');
		await controller.render(container as unknown as HTMLElement, mockContext(tree));

		const tabs = queryAll(container, (el) => el.className.includes('classification-system-tabs'));
		assert.equal(tabs.length, 1);
		assert.equal(tabs[0]!.children.length, 4);
		assert.equal(tabs[0]!.children[0]!.textContent, '默认选择');
		assert.ok(tabs[0]!.children[0]!.className.includes('is-active'));
		const details = queryAll(container, (el) => el.tag === 'details');
		assert.equal(details.length, 1);
		assert.ok(queryAll(container, (el) => el.tag === 'summary').length === 1);
		assert.equal(queryAll(container, (el) => el.tag === 'button' && el.textContent.includes('AI 分析当前分类')).length, 0);
	});

	void it('uses the Vault root README for the default selection', async () => {
		const controller = new ClassificationTabController();
		const context = mockContext(tree);
		context.app.vault = {
			getAbstractFileByPath: (path: string) => path === 'README.md' ? { path, extension: 'md' } : null,
			cachedRead: async () => '# 最新总说明\n\n这是默认入口。',
		};
		const container = new MockElement('div');
		await controller.render(container as unknown as HTMLElement, context);

		const details = queryAll(container, (el) => el.tag === 'details')[0]!;
		assert.equal(details.children.find((child) => child.tag === 'summary')?.textContent, '最新总说明');
		assert.equal(details.children.find((child) => child.tag === 'pre')?.textContent, '# 最新总说明\n\n这是默认入口。');
	});

	void it('keeps system tabs enabled when the configured root is one system folder', async () => {
		const names = ['01-个人成长系统', '02-个人第二大脑', '03-价值写作系统'];
		const systemTree: ClassificationTree = {
			...tree,
			nodes: names.map((name) => ({
				name,
				path: `kb/${name}`,
				depth: 1 as const,
				description: { title: name, summary: name, markdown: `# ${name}`, sourcePath: null, warning: null },
				children: [],
			})),
		};
		const controller = new ClassificationTabController();
		const context = mockContext(systemTree);
		selectClassificationTopLevel((controller as unknown as { state: ReturnType<typeof createClassificationTabState> }).state, 'kb/01-个人成长系统');
		context.rootPath = 'kb/01-个人成长系统';
		const requestedRoots: string[] = [];
		context.classificationTreeService = { getTree: async (rootPath: string) => {
			requestedRoots.push(rootPath);
			return systemTree;
		} } as unknown as ClassificationTabContext['classificationTreeService'];
		const container = new MockElement('div');
		await controller.render(container as unknown as HTMLElement, context);

		const tabs = queryAll(container, (el) => el.className.includes('classification-system-tabs'))[0]!;
		assert.equal(tabs.children.filter((child) => child.disabled).length, 0);
		assert.ok(tabs.children[1]!.className.includes('is-active'));
		assert.ok(requestedRoots.includes('kb'));
	});
});
