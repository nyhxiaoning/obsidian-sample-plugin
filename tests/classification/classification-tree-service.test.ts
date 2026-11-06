import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ClassificationTreeService, shouldInvalidateClassificationTree } from '../../src/classification/classification-tree-service';

void describe('ClassificationTreeService', () => {
	void it('keeps three levels, sorts paths, and exposes only depth-three destinations', async () => {
		let scans = 0;
		const service = new ClassificationTreeService({
			listFolderPaths: async () => {
				scans += 1;
				return ['kb/02-第二大脑/02-资产/技术', 'kb/01-成长', 'kb/01-成长/02-计划', 'kb/02-第二大脑', 'kb/02-第二大脑/02-资产', 'kb/02-第二大脑/02-资产/技术/更深'];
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

	void it('changes the revision when an explanation changes', async () => {
		let summary = '# 技术\n\n第一版。';
		const service = new ClassificationTreeService({
			listFolderPaths: async () => ['kb/体系', 'kb/体系/资产', 'kb/体系/资产/技术'],
			readOptional: async (path) => path === 'kb/体系/资产/技术/README.md' ? summary : null,
		});
		const before = await service.getTree('kb');
		summary = '# 技术\n\n第二版。';
		service.invalidate();
		const after = await service.getTree('kb');
		assert.notEqual(after.revision, before.revision);
	});

	void it('changes the revision when a listed directory path changes', async () => {
		let leaf = '技术';
		const service = new ClassificationTreeService({
			listFolderPaths: async () => ['kb/体系', 'kb/体系/资产', `kb/体系/资产/${leaf}`],
			readOptional: async () => null,
		});
		const before = await service.getTree('kb');
		leaf = '方法';
		service.invalidate();
		const after = await service.getTree('kb');
		assert.notEqual(after.revision, before.revision);
	});

	void it('uses the root README as guidance and revisions it when the README changes', async () => {
		let readme = '# 知识库分类指南\n\n第一版分类规则。';
		const service = new ClassificationTreeService({
			listFolderPaths: async () => [],
			readOptional: async (path) => path === 'kb/README.md' ? readme : null,
		});
		const before = await service.getTree('kb');
		assert.equal(before.rootDescription.title, '知识库分类指南');
		assert.equal(before.rootDescription.summary, '第一版分类规则。');
		assert.equal(before.rootDescription.sourcePath, 'kb/README.md');
		readme = '# 知识库分类指南\n\n第二版分类规则。';
		service.invalidate();
		const after = await service.getTree('kb');
		assert.equal(after.rootDescription.summary, '第二版分类规则。');
		assert.notEqual(after.revision, before.revision);
	});

	void it('returns an immutable cached tree', async () => {
		const service = new ClassificationTreeService({
			listFolderPaths: async () => ['kb/体系', 'kb/体系/资产', 'kb/体系/资产/技术'],
			readOptional: async () => null,
		});
		const tree = await service.getTree('kb');
		assert.equal(Object.isFrozen(tree), true);
		assert.equal(Object.isFrozen(tree.nodes), true);
		assert.equal(Object.isFrozen(tree.nodes[0]?.children), true);
		assert.equal(Object.isFrozen(tree.destinations), true);
	});

	void it('ignores paths outside the root and paths deeper than level three', async () => {
		const service = new ClassificationTreeService({
			listFolderPaths: async () => ['other/体系/分类/目录', 'kb/体系/分类/目录/更深'],
			readOptional: async () => null,
		});
		const tree = await service.getTree('kb');
		assert.deepEqual(tree.nodes, []);
		assert.deepEqual(tree.destinations, []);
	});

	void it('does not synthesize parent folders that were not listed', async () => {
		const service = new ClassificationTreeService({
			listFolderPaths: async () => ['kb/体系/分类/目录'],
			readOptional: async () => null,
		});
		const tree = await service.getTree('kb');
		assert.deepEqual(tree.nodes, []);
		assert.deepEqual(tree.destinations, []);
	});

	void it('rejects empty, current-directory, and parent-directory path segments before reading descriptions', async () => {
		const reads: string[] = [];
		const service = new ClassificationTreeService({
			listFolderPaths: async () => ['kb/体系', 'kb/体系//目录', 'kb/体系/./目录', 'kb/体系/../目录'],
			readOptional: async (path) => { reads.push(path); return null; },
		});
		const tree = await service.getTree('kb');
		assert.deepEqual(tree.nodes.map((node) => ({ path: node.path, children: node.children })), [{ path: 'kb/体系', children: [] }]);
		assert.deepEqual(tree.destinations, []);
		assert.equal(reads.some((path) => /\/\/|\/\.\.?\//.test(path)), false);
	});

	void it('shares one in-flight build for concurrent reads of the same root', async () => {
		let scans = 0;
		let release!: (paths: string[]) => void;
		const gate = new Promise<string[]>((resolve) => { release = resolve; });
		const service = new ClassificationTreeService({
			listFolderPaths: async () => { scans += 1; return gate; },
			readOptional: async () => null,
		});
		const first = service.getTree('kb');
		const second = service.getTree('kb');
		await Promise.resolve();
		assert.equal(scans, 1);
		release([]);
		assert.equal(await first, await second);
	});

	void it('does not cache a tree that completed after invalidation', async () => {
		let scans = 0;
		let release!: (paths: string[]) => void;
		const gate = new Promise<string[]>((resolve) => { release = resolve; });
		const service = new ClassificationTreeService({
			listFolderPaths: async () => {
				scans += 1;
				return scans === 1 ? gate : ['kb/体系', 'kb/体系/资产', 'kb/体系/资产/技术'];
			},
			readOptional: async () => null,
		});

		const staleBuild = service.getTree('kb');
		await Promise.resolve();
		service.invalidate();
		release([]);
		assert.deepEqual((await staleBuild).destinations, []);

		const fresh = await service.getTree('kb');
		assert.deepEqual(fresh.destinations.map((node) => node.path), ['kb/体系/资产/技术']);
		assert.equal(scans, 2);
		assert.equal(await service.getTree('kb'), fresh);
		assert.equal(scans, 2);
	});

	void it('invalidates only folder structure and description-document changes in the first three levels', () => {
		for (const path of ['kb/README.md', 'kb/体系', 'kb/体系/分类/目录', 'kb/体系/分类/目录/_索引.md']) {
			assert.equal(shouldInvalidateClassificationTree(path, 'kb'), true, path);
		}
		for (const path of ['kb/体系/分类/目录/更深', 'kb/体系/分类/普通笔记.md', 'other/体系/分类/目录']) {
			assert.equal(shouldInvalidateClassificationTree(path, 'kb'), false, path);
		}
	});

	void it('supports the Vault root as a classification root', () => {
		assert.equal(shouldInvalidateClassificationTree('体系/分类/目录/README.md', ''), true);
		assert.equal(shouldInvalidateClassificationTree('体系/分类/目录/笔记.md', ''), false);
	});

	void it('invalidates when the configured root itself is deleted or renamed', () => {
		assert.equal(shouldInvalidateClassificationTree('kb', 'kb'), true);
	});
});
