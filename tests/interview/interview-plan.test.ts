import { deepStrictEqual, equal, notStrictEqual } from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	addInterviewSubtask,
	createDefaultInterviewPlan,
	getInterviewCountdown,
	normalizeInterviewPlan,
	removeInterviewSubtask,
	toggleInterviewModule,
	toggleInterviewSubtask,
	updateInterviewModule,
	updateInterviewSubtask,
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

	void it('restores valid persisted user subtasks alongside defaults', () => {
		const normalized = normalizeInterviewPlan({
			modules: [
				{
					id: 'basic-knowledge',
					subtasks: [
						{ id: 'basic-1', text: '基础知识试卷 1', completed: true },
						{ id: 'custom-1', text: '  自定义 Todo  ', completed: false },
						{ id: 'custom-empty', text: '   ', completed: false },
						{ id: '', text: '无效 ID', completed: false },
						{ id: 'custom-no-state', text: '缺少完成状态' },
						{ id: 'custom-no-text', completed: false },
						{ id: 'basic-2', text: '不能重复默认项', completed: false },
					],
				},
				{
					id: 'fullstack-core',
					subtasks: [{ id: 'custom-2', text: '全栈 Todo', completed: true }],
				},
			],
		});

		equal(normalized.modules[0]?.subtasks.length, 5);
		equal(normalized.modules[0]?.subtasks[0]?.completed, true);
		deepStrictEqual(normalized.modules[0]?.subtasks[4], {
			id: 'custom-1',
			text: '自定义 Todo',
			completed: false,
		});
		deepStrictEqual(normalized.modules[1]?.subtasks, [{
			id: 'custom-2',
			text: '全栈 Todo',
			completed: true,
		}]);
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

	void it('adds, removes, and updates subtasks immutably', () => {
		const original = createDefaultInterviewPlan();
		const added = addInterviewSubtask(original, 'fullstack-core', '  新 Todo  ', 'custom-1');
		const emptyAdd = addInterviewSubtask(original, 'fullstack-core', '   ', 'custom-empty');
		const removed = removeInterviewSubtask(added, 'fullstack-core', 'custom-1');
		const updated = updateInterviewSubtask(added, 'fullstack-core', 'custom-1', {
			text: '  已编辑 Todo  ',
			completed: true,
		});
		const emptyUpdate = updateInterviewSubtask(added, 'fullstack-core', 'custom-1', { text: '  ' });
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
		notStrictEqual(added, original);
		notStrictEqual(removed, added);
		notStrictEqual(updated, added);
		equal(emptyAdd, original);
		equal(emptyUpdate, added);
		equal(original.modules[0]?.completed, false);
		equal(original.modules[0]?.subtasks[0]?.completed, false);
		equal(original.modules[0]?.title, '基础知识试卷部分');
		equal(original.modules[1]?.subtasks.length, 0);
		equal(added.modules[1]?.subtasks.length, 1);
		equal(added.modules[1]?.subtasks[0]?.text, '新 Todo');
		equal(removed.modules[1]?.subtasks.length, 0);
		equal(updated.modules[1]?.subtasks[0]?.text, '已编辑 Todo');
		equal(updated.modules[1]?.subtasks[0]?.completed, true);
		equal(toggledModule.modules[0]?.completed, true);
		equal(toggledSubtask.modules[0]?.subtasks[0]?.completed, true);
		equal(updatedModule.modules[0]?.title, '新的标题');
		equal(updatedModule.modules[0]?.startDate, '2026-11-08');
		equal(updatedModule.modules[0]?.dueDate, '2026-11-15');
	});
});
