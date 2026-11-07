import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const source = readFileSync(new URL('../../src/views/knowledge-base-view.ts', import.meta.url), 'utf8');

void describe('knowledge base view interview tab integration', () => {
	void it('keeps the existing tabs and adds interview as the third tab', () => {
		assert.match(source, /private activeTab: KnowledgeBaseTab = 'classification';/);
		assert.match(source, /export type KnowledgeBaseTab = 'classification' \| 'daily-plan' \| 'interview';/);
		assert.match(
			source,
			/\['classification', zhCN\.tabs\.classification\],\s*\['daily-plan', zhCN\.tabs\.dailyPlan\],\s*\['interview', zhCN\.tabs\.interview\],/s,
		);
	});

	void it('passes the persisted plan through the controller save chain', () => {
		assert.match(source, /private readonly interviewTab = new InterviewTabController\(\);/);
		assert.match(
			source,
			/this\.interviewTab\.render\(body, this\.services\.plugin\.settings\.interviewPlan, \(state\) => \{\s*this\.services\.plugin\.settings\.interviewPlan = state;\s*void this\.services\.plugin\.saveSettings\(\);/s,
		);
	});

	void it('destroys the interview controller when the view closes', () => {
		assert.match(source, /async onClose\(\): Promise<void> \{\s*this\.interviewTab\.destroy\(\);/s);
	});
});
