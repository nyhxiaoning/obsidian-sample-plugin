import { deepStrictEqual, equal, notStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	createDefaultInterviewPlan,
	getInterviewCountdown,
	normalizeInterviewPlan,
	toggleInterviewModule,
	toggleInterviewSubtask,
	updateInterviewModule,
} from '../../src/interview/interview-plan';

void describe('interview plan domain model', () => {
	void it('creates six default modules with the planned schedule', () => {
		const plan = createDefaultInterviewPlan();

		equal(plan.modules.length, 6);
		deepStrictEqual(plan.modules.map((module) => module.dueDate), [
			'2026-11-14', '2026-11-22', '2026-11-30',
			'2026-12-08', '2026-12-16', '2026-12-24',
		]);
		equal(plan.modules[0]?.subtasks.length, 4);
		equal(plan.modules.slice(1).every((module) => module.subtasks.length === 0), true);
	});

	void it('normalizes missing and partial plans without losing default structure', () => {
		deepStrictEqual(normalizeInterviewPlan(undefined), createDefaultInterviewPlan());

		const normalized = normalizeInterviewPlan({
			version: 1,
			startDate: '2026-11-07',
			modules: [
				{
					id: 'basic-knowledge',
					title: '自定义基础知识',
					completed: true,
					dueDate: 'not-a-date',
					subtasks: [{ id: 'basic-1', text: '自定义试卷', completed: true }],
				},
				{ id: 'unknown', title: '未知模块', completed: true },
			],
		});

		equal(normalized.modules.length, 6);
		equal(normalized.modules[0]?.title, '自定义基础知识');
		equal(normalized.modules[0]?.completed, true);
		equal(normalized.modules[0]?.dueDate, '2026-11-14');
		equal(normalized.modules[0]?.subtasks[0]?.text, '自定义试卷');
		equal(normalized.modules[0]?.subtasks[0]?.completed, true);
		equal(normalized.modules[0]?.subtasks.length, 4);
		equal(normalized.modules[1]?.title, createDefaultInterviewPlan().modules[1]?.title);
	});

	void it('returns countdown labels for upcoming, due-today, and overdue dates', () => {
		equal(getInterviewCountdown('2026-11-14', new Date(2026, 10, 13)).label, '还有 1 天');
		equal(getInterviewCountdown('2026-11-14', new Date(2026, 10, 14)).label, '今天截止');
		equal(getInterviewCountdown('2026-11-14', new Date(2026, 10, 15)).label, '已逾期 1 天');
		deepStrictEqual(getInterviewCountdown('2026-11-14', new Date(2026, 10, 13)), {
			kind: 'upcoming',
			days: 1,
			label: '还有 1 天',
		});
	});

	void it('updates modules and subtasks immutably', () => {
		const original = createDefaultInterviewPlan();
		const toggledModule = toggleInterviewModule(original, 'basic-knowledge');
		const toggledSubtask = toggleInterviewSubtask(original, 'basic-knowledge', 'basic-1');
		const updatedModule = updateInterviewModule(original, 'basic-knowledge', {
			title: '新的标题',
			startDate: '2026-11-08',
			dueDate: '2026-11-15',
		});

		notStrictEqual(toggledModule, original);
		notStrictEqual(toggledSubtask, original);
		notStrictEqual(updatedModule, original);
		equal(original.modules[0]?.completed, false);
		equal(original.modules[0]?.subtasks[0]?.completed, false);
		equal(original.modules[0]?.title, '基础知识试卷部分');
		equal(toggledModule.modules[0]?.completed, true);
		equal(toggledSubtask.modules[0]?.subtasks[0]?.completed, true);
		equal(updatedModule.modules[0]?.title, '新的标题');
		equal(updatedModule.modules[0]?.startDate, '2026-11-08');
		equal(updatedModule.modules[0]?.dueDate, '2026-11-15');
	});
});
