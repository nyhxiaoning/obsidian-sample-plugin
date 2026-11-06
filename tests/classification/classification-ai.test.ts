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

	void it('accepts a JSON object wrapped in a markdown fence', () => {
		const result = parseClassificationRecommendation(`\`\`\`json
{"destinationPath":"kb/02-个人第二大脑/03-资源/文章","rationale":"这是外部文章。"}
\`\`\``, request);
		assert.equal(result.destinationPath, 'kb/02-个人第二大脑/03-资源/文章');
	});

	void it('rejects invented, shallow, absolute, and empty destinations', () => {
		for (const destinationPath of ['kb/02-个人第二大脑/02-资产', '/tmp/技术', 'kb/新分类', '']) {
			assert.throws(() => parseClassificationRecommendation(JSON.stringify({ destinationPath, rationale: '理由' }), request), /destinationPath|candidate/);
		}
		assert.throws(() => parseClassificationRecommendation('{}', request), /destinationPath/);
	});

	void it('rejects non-exact paths and malformed required values', () => {
		assert.throws(
			() => parseClassificationRecommendation(JSON.stringify({ destinationPath: ' kb/02-个人第二大脑/02-资产/技术知识 ', rationale: '理由' }), request),
			/candidate/,
		);
		assert.throws(() => parseClassificationRecommendation('{not-json}', request), /invalid JSON/);
		assert.throws(() => parseClassificationRecommendation('[]', request), /object/);
		assert.throws(() => parseClassificationRecommendation(JSON.stringify({ destinationPath: request.candidates[0]?.path }), request), /rationale/);
		assert.throws(() => parseClassificationRecommendation(JSON.stringify({ destinationPath: request.candidates[0]?.path, rationale: '   ' }), request), /rationale/);
	});
});
