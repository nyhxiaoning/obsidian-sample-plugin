import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canGenerateDailyTodo, createDailyTodoState, dailyTodoSourceActionLabel, formatDailyTodoDate, getDailyTodoSaveGuard, parseDailyTodoDate, sourcePreviewActionLabel, toggleSourcePreview } from '../../src/views/daily-todo-helpers';

void describe('daily todo view helpers', () => {
	void it('formats and parses local calendar dates without timezone drift', () => {
		assert.equal(formatDailyTodoDate(new Date(2026, 10, 1)), '2026-11-01');
		assert.equal(formatDailyTodoDate(parseDailyTodoDate('2026-11-01')!), '2026-11-01');
		assert.equal(parseDailyTodoDate('2026-02-30'), null);
	});

	void it('starts with safe generation and save guards', () => {
		const state = createDailyTodoState(new Date(2026, 10, 1));
		assert.equal(state.date, '2026-11-01');
		assert.equal(state.sourcePreviewCollapsed, false);
		assert.equal(canGenerateDailyTodo(state), false);
		assert.equal(getDailyTodoSaveGuard(state).allowed, false);
	});

	void it('requires checked complete sources and upload confirmation', () => {
		const state = createDailyTodoState();
		state.sourcesChecked = true;
		state.sources = { sources: [], extraConstraints: '', status: [{ path: 'x', exists: true }] } ;
		assert.equal(canGenerateDailyTodo(state), false);
		state.uploadConfirmed = true;
		assert.equal(canGenerateDailyTodo(state), true);
	});

	void it('keeps a visible recheck action after sources have been checked', () => {
		assert.equal(dailyTodoSourceActionLabel(false), '检查资料');
		assert.equal(dailyTodoSourceActionLabel(true), '重新检查资料');
	});

	void it('allows saving only after valid preview validation', () => {
		const state = createDailyTodoState();
		state.preview = 'content';
		state.validation = { valid: false, errors: ['bad'] } ;
		assert.equal(getDailyTodoSaveGuard(state).allowed, false);
		state.validation = { valid: true, errors: [] } ;
		assert.equal(getDailyTodoSaveGuard(state).allowed, true);
	});
});

void describe('daily todo source preview collapse', () => {
	void it('starts expanded and toggles the collapse state', () => {
		const state = createDailyTodoState();
		assert.equal(state.sourcePreviewCollapsed, false);
		assert.equal(sourcePreviewActionLabel(state.sourcePreviewCollapsed), '折叠文件预览');

		toggleSourcePreview(state);
		assert.equal(state.sourcePreviewCollapsed, true);
		assert.equal(sourcePreviewActionLabel(state.sourcePreviewCollapsed), '展开文件预览');

		toggleSourcePreview(state);
		assert.equal(state.sourcePreviewCollapsed, false);
	});

	void it('is independent of the generation and save guards', () => {
		const state = createDailyTodoState();
		state.sourcePreviewCollapsed = true;
		// Collapsing the preview must not affect whether the plan can be generated or saved.
		state.sourcesChecked = true;
		state.uploadConfirmed = true;
		state.sources = { sources: [], extraConstraints: '', status: [{ path: 'x', exists: true }] } ;
		state.preview = '# 计划';
		state.validation = { valid: true, errors: [] } ;
		assert.equal(canGenerateDailyTodo(state), true);
		assert.equal(getDailyTodoSaveGuard(state).allowed, true);
		assert.equal(state.sourcePreviewCollapsed, true);
	});
});