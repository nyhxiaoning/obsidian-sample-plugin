import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	buildClassificationUploadPreview,
	createClassificationMovePlan,
	filterClassificationFiles,
	isRecommendationCurrent,
} from '../../src/classification/classification-workflow';
import type { ClassificationRecommendation, ClassificationTree } from '../../src/classification/types';
import type { KnowledgeRules } from '../../src/rules/rule-schema';

const tree: ClassificationTree = {
	rootPath: 'kb',
	rootDescription: {
		title: '知识库',
		summary: '分类指南',
		markdown: '# 分类指南\n\n成长系统管行动，第二大脑管知识。',
		sourcePath: 'kb/README.md',
		warning: null,
	},
	revision: 'r1',
	nodes: [],
	destinations: [
		{ path: 'kb/体系/资产/技术', name: '技术', description: '已验证的技术知识。' },
		{ path: 'kb/体系/资产/方法', name: '方法', description: '可重复的方法。' },
	],
};

const recommendation: ClassificationRecommendation = {
	destinationPath: 'kb/体系/资产/技术',
	rationale: '内容已经验证。',
	taxonomyRevision: 'r1',
};

const activeRules: KnowledgeRules = {
	schemaVersion: 1,
	scope: { root: 'kb', include: ['**/*.md'], exclude: [] },
	frontmatter: { enabled: false, required: [], allowedStatus: [] },
	checks: { fileName: true, directory: true, source: true, duplicateTopic: true, relatedLinks: true },
	actions: { patchFrontmatter: 'confirm', applyTemplate: 'confirm', moveFile: 'confirm', regenerateIndex: 'allowed', deleteFile: 'denied' },
	ai: { tasks: ['classify'], manualOnly: true },
	dailyBackfill: { enabled: false, dailyReview: 'manual', weeklyReview: 'manual' },
};

void describe('classification workflow', () => {
	void it('filters Markdown notes, excludes explanation documents, and searches case-insensitively', () => {
		const files = [
			'Inbox/AI Note.md',
			'Inbox/ai 2.md',
			'kb/体系/README.md',
			'kb/体系/_索引.MD',
			'Inbox/image.png',
		];

		assert.deepEqual(filterClassificationFiles(files, 'aI'), ['Inbox/ai 2.md', 'Inbox/AI Note.md']);
	});

	void it('previews exactly the selected note, root guidance, and every destination', () => {
		const preview = buildClassificationUploadPreview({ path: 'Inbox/原理.md', content: '# 原理\n内容正文。' }, tree, activeRules);
		assert.match(preview, /Inbox\/原理\.md/);
		assert.match(preview, /内容正文/);
		assert.match(preview, /成长系统管行动/);
		assert.match(preview, /kb\/体系\/资产\/技术/);
		assert.match(preview, /已验证的技术知识/);
		assert.match(preview, /kb\/体系\/资产\/方法/);
		assert.match(preview, /"schemaVersion": 1/);
	});

	void it('preserves the filename and creates a confirmation-only move plan', () => {
		assert.deepEqual(createClassificationMovePlan('Inbox/原理.md', recommendation, tree), {
			kind: 'move',
			target: 'kb/体系/资产/技术/原理.md',
			reason: '内容已经验证。',
			risk: 'medium',
			requiresConfirmation: true,
			action: 'moveFile',
		});
	});

	void it('reports an already-correct location and rejects stale, unsafe, or unknown destinations', () => {
		assert.equal(createClassificationMovePlan('kb/体系/资产/技术/原理.md', recommendation, tree), null);
		assert.equal(isRecommendationCurrent({ ...recommendation, taxonomyRevision: 'old' }, tree), false);
		assert.equal(isRecommendationCurrent({ ...recommendation, destinationPath: 'kb/体系/资产/不存在' }, tree), false);
		assert.throws(
			() => createClassificationMovePlan('../原理.md', recommendation, tree),
			/outside the Vault/,
		);
		assert.throws(
			() => createClassificationMovePlan('Inbox/原理.md', { ...recommendation, destinationPath: 'kb/未知' }, tree),
			/current third-level destination/,
		);
		const rootEscapingTree: ClassificationTree = {
			...tree,
			destinations: [{ path: 'other/体系/资产/技术', name: '技术', description: '错误目录' }],
		};
		assert.throws(
			() => createClassificationMovePlan('Inbox/原理.md', { ...recommendation, destinationPath: 'other/体系/资产/技术' }, rootEscapingTree),
			/outside the classification root/,
		);
	});
});
