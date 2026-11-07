import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const source = readFileSync(new URL('../../src/views/knowledge-base-view.ts', import.meta.url), 'utf8');
const mainSource = readFileSync(new URL('../../src/main.ts', import.meta.url), 'utf8');

void describe('knowledge base view interview tab integration', () => {
	void it('exposes all three tabs with classification as the default', () => {
		assert.match(source, /private activeTab: KnowledgeBaseTab = 'classification';/);
		assert.match(source, /export type KnowledgeBaseTab = 'classification' \| 'daily-plan' \| 'interview';/);
		assert.match(
			source,
			/const tabLabels: Array<\[KnowledgeBaseTab, string\]> = \[\s*\['classification', zhCN\.tabs\.classification\],\s*\['daily-plan', zhCN\.tabs\.dailyPlan\],\s*\['interview', zhCN\.tabs\.interview\],\s*\];/s,
		);
	});

	void it('restores the knowledge-base assistant entry and keeps daily todo entry', () => {
		assert.match(mainSource, /addRibbonIcon\('book-open'/);
		assert.match(mainSource, /open-knowledge-base-assistant/);
		assert.match(mainSource, /addRibbonIcon\('calendar-check'/);
		assert.match(mainSource, /id: 'open-daily-todo'/);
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
