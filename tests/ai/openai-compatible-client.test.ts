import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AiClientError, OpenAICompatibleClient } from '../../src/ai/openai-compatible-client';
import type { AiRequest, DailyPlanRequest } from '../../src/ai/openai-compatible-client';
import type { ClassificationRequest } from '../../src/classification/types';
import type { KnowledgeRules } from '../../src/rules/rule-schema';

const rules = {
	schemaVersion: 1,
	scope: { root: '000ai知识库价值写作体系', include: ['**/*.md'], exclude: ['系统/**'] },
	frontmatter: { enabled: true, required: [], allowedStatus: [] },
	checks: { fileName: true, directory: true, source: true, duplicateTopic: true, relatedLinks: true },
	actions: { patchFrontmatter: 'confirm', applyTemplate: 'confirm', moveFile: 'confirm', regenerateIndex: 'allowed', deleteFile: 'denied' },
	ai: { tasks: ['summarize'], manualOnly: true },
	dailyBackfill: { enabled: true, dailyReview: 'manual', weeklyReview: 'manual' },
} satisfies KnowledgeRules;

const request: AiRequest = {
	task: 'summarize', rules, ruleGuidance: 'Keep it concise.', files: [{ path: `${rules.scope.root}/note.md`, content: '# Note' }],
};

const dailyPlanRequest: DailyPlanRequest = {
	date: '2026-11-01',
	sources: [{ path: 'AI-Daily-Planner/01-规划规则.md', content: '# 规则' }],
	extraConstraints: '不要安排超过六小时。',
};

const classificationRequest: ClassificationRequest = {
	file: { path: 'Inbox/完成.md', content: '# 完成\n已验证的技术结论。' },
	candidates: [{ path: '000ai知识库价值写作体系/02-个人第二大脑/02-资产/技术知识', name: '技术知识', description: '已验证的技术知识。' }],
	taxonomyRevision: 'tree-v1',
	ruleGuidance: '# 分类指南',
	activeRules: rules,
};

void describe('OpenAICompatibleClient', () => {
	void it('posts a chat completion request and parses its content', async () => {
		let received: { url: string; authorization: string | null; body: string } | undefined;
		const client = new OpenAICompatibleClient({
			baseUrl: 'https://example.test/v1/', model: 'test-model', apiKey: 'secret', timeoutMs: 1000,
			fetchImpl: async (input, init) => {
				const body = init?.body as string | undefined;
				const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input instanceof Request ? input.url : '';
				received = { url, authorization: new Headers(init?.headers).get('authorization'), body: body ?? '' };
				return new Response(JSON.stringify({ choices: [{ message: { content: '[{"kind":"summary","title":"Done","detail":"Okay"}]' } }] }), { status: 200 });
			},
		});

		const result = await client.analyze(request);

		assert.equal(result[0]?.title, 'Done');
		assert.equal(received?.url, 'https://example.test/v1/chat/completions');
		assert.equal(received?.authorization, 'Bearer secret');
		assert.match(received?.body ?? '', /test-model/);
	});

	void it('classifies through the same chat completion transport', async () => {
		let body = '';
		const client = new OpenAICompatibleClient({
			baseUrl: 'https://example.test/v1', model: 'test-model', apiKey: 'secret', timeoutMs: 1000,
			fetchImpl: async (_input, init) => {
				body = typeof init?.body === 'string' ? init.body : '';
				return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ destinationPath: classificationRequest.candidates[0]?.path, rationale: '已验证技术结论。' }) } }] }), { status: 200 });
			},
		});

		const result = await client.classify(classificationRequest);

		assert.equal(result.destinationPath, classificationRequest.candidates[0]?.path);
		assert.equal(result.taxonomyRevision, 'tree-v1');
		assert.match(body, /技术知识/);
	});

	void it('maps HTTP failures without exposing response details or the key', async () => {
		const client = new OpenAICompatibleClient({
			baseUrl: 'https://example.test/v1', model: 'test-model', apiKey: 'secret', timeoutMs: 1000,
			fetchImpl: async () => new Response('secret response body', { status: 429 }),
		});

		await assert.rejects(client.analyze(request), (error: unknown) => {
			assert.match(String(error), /rate limit/i);
			assert.doesNotMatch(String(error), /secret/);
			return true;
		});
	});

	void it('aborts a request that exceeds the timeout', async () => {
		const client = new OpenAICompatibleClient({
			baseUrl: 'https://example.test/v1', model: 'test-model', apiKey: 'secret', timeoutMs: 5,
			fetchImpl: (_input, init) => new Promise<Response>((_, reject) => {
				init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
			}),
		});

		await assert.rejects(client.analyze(request), /timed out/i);
	});

	void it('generates Markdown without putting the API key in the prompt or error', async () => {
		let body = '';
		const client = new OpenAICompatibleClient({
			baseUrl: 'https://example.test/v1', model: 'test-model', apiKey: 'secret-api-key', timeoutMs: 1000,
			fetchImpl: async (_input, init) => {
				body = typeof init?.body === 'string' ? init.body : '';
				return new Response(JSON.stringify({ choices: [{ message: { content: '```markdown\n# 2026-11-01 每日计划\n```' } }] }), { status: 200 });
			},
		});

		assert.match(await client.generateDailyPlan(dailyPlanRequest), /2026-11-01/);
		assert.doesNotMatch(body, /secret-api-key/);

		const failing = new OpenAICompatibleClient({
			baseUrl: 'https://example.test/v1', model: 'test-model', apiKey: 'secret-api-key', timeoutMs: 1000,
			fetchImpl: async () => { throw new Error('request failed with secret-api-key'); },
		});
		await assert.rejects(failing.generateDailyPlan(dailyPlanRequest), (error: unknown) => {
			assert.equal(error instanceof AiClientError, true);
			assert.doesNotMatch(String(error), /secret-api-key/);
			return true;
		});
	});
});
