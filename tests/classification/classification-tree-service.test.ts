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

	void it('returns an immutable cached tree', async () => {
		const service = new ClassificationTreeService({
			listFolderPaths: async () => ['kb/体系/资产/技术'],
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
});
