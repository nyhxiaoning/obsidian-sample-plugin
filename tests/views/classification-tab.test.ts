import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { beginClassificationRequest, canAnalyzeClassification, canApplyClassificationResponse, canStartClassification, createClassificationTabState, selectClassificationPath } from '../../src/views/tabs/classification-tab';

void describe('classification tab state', () => {
	void it('requires a prepared preview and explicit upload confirmation', () => {
		const state = createClassificationTabState('Inbox/完成.md');
		assert.equal(canAnalyzeClassification(state), false);
		state.preparedFile = { path: 'Inbox/完成.md', content: '# 完成' };
		assert.equal(canAnalyzeClassification(state), false);
		state.preparedSnapshot = {
			tree: {
				rootPath: 'kb',
				rootDescription: { title: '根', summary: '根', markdown: '# 根', sourcePath: null, warning: null },
				revision: 'r1', nodes: [], destinations: [],
			},
			activeRules: null,
		};
		assert.equal(canAnalyzeClassification(state), false);
		state.uploadConfirmed = true;
		assert.equal(canAnalyzeClassification(state), true);
	});

	void it('resets recommendation and preview when the selected file changes', () => {
		const state = createClassificationTabState('Inbox/一.md');
		state.recommendation = { destinationPath: 'kb/体系/资产/技术', rationale: '匹配', taxonomyRevision: 'r1' };
		state.movePreview = { plan: { kind: 'move', target: 'kb/体系/资产/技术/一.md', reason: '匹配', risk: 'medium', requiresConfirmation: true }, beforeHash: 'hash' };
		selectClassificationPath(state, 'Inbox/二.md');
		assert.equal(state.selectedFilePath, 'Inbox/二.md');
		assert.equal(state.preparedFile, null);
		assert.equal(state.uploadConfirmed, false);
		assert.equal(state.recommendation, null);
		assert.equal(state.movePreview, null);
	});

	void it('discards a deferred AI result after selecting another file', async () => {
		const state = createClassificationTabState('Inbox/一.md');
		state.preparedFile = { path: 'Inbox/一.md', content: '# 一' };
		state.preparedSnapshot = {
			tree: { rootPath: 'kb', rootDescription: { title: '根', summary: '根', markdown: '# 根', sourcePath: null, warning: null }, revision: 'r1', nodes: [], destinations: [] },
			activeRules: null,
		};
		let release!: () => void;
		const deferred = new Promise<void>((resolve) => { release = resolve; });
		const requestId = beginClassificationRequest(state);
		const snapshot = state.preparedSnapshot;
		const oldPath = state.selectedFilePath!;
		const completion = deferred.then(() => canApplyClassificationResponse(state, requestId, oldPath, snapshot));
		selectClassificationPath(state, 'Inbox/二.md');
		release();
		assert.equal(await completion, false);
		assert.equal(state.recommendation, null);
	});

	void it('starts only one provider request while classification is pending', () => {
		const state = createClassificationTabState('Inbox/一.md');
		state.preparedFile = { path: 'Inbox/一.md', content: '# 一' };
		state.preparedSnapshot = {
			tree: { rootPath: 'kb', rootDescription: { title: '根', summary: '根', markdown: '# 根', sourcePath: null, warning: null }, revision: 'r1', nodes: [], destinations: [] },
			activeRules: null,
		};
		state.uploadConfirmed = true;
		let providerCalls = 0;
		const start = () => {
			if (!canStartClassification(state)) return;
			beginClassificationRequest(state);
			providerCalls += 1;
		};
		start();
		start();
		assert.equal(providerCalls, 1);
	});
});
