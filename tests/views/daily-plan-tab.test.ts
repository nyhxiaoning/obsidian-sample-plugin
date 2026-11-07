import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	addDailyPlanTodo,
	createDailyPlanState,
	DAILY_PLAN_CATEGORIES,
	removeDailyPlanTodo,
	toggleDailyPlanTodo,
	updateDailyPlanTodo,
	DailyPlanTabController,
} from '../../src/views/tabs/daily-plan-tab';

class MockElement {
	readonly children: MockElement[] = [];
	className = '';
	textContent = '';
	type = '';
	disabled = false;
	checked = false;
	value = '';
	constructor(readonly tag: string) {}
	createEl(tag: string, options?: { text?: string }): MockElement {
		const element = new MockElement(tag);
		element.textContent = options?.text ?? '';
		this.children.push(element);
		return element;
	}
	createDiv(className?: string): MockElement {
		const element = new MockElement('div');
		element.className = className ?? '';
		this.children.push(element);
		return element;
	}
	addClass(...names: string[]): void { this.className = [...this.className.split(/\s+/).filter(Boolean), ...names].join(' '); }
	replaceChildren(): void { this.children.length = 0; }
	addEventListener(): void {}
}

function queryAll(root: MockElement, predicate: (element: MockElement) => boolean): MockElement[] {
	const result: MockElement[] = [];
	const visit = (element: MockElement) => {
		if (predicate(element)) result.push(element);
		for (const child of element.children) visit(child);
	};
	visit(root);
	return result;
}

void describe('daily plan state', () => {
	void it('starts with four empty categories', () => {
		const state = createDailyPlanState();
		assert.deepEqual(DAILY_PLAN_CATEGORIES.map((category) => state[category]), [[], [], [], []]);
	});

	void it('limits each category to three todos and normalizes text', () => {
		let state = createDailyPlanState();
		state = addDailyPlanTodo(state, 'work', '  一  ', 1);
		state = addDailyPlanTodo(state, 'work', '二', 2);
		state = addDailyPlanTodo(state, 'work', '三', 3);
		const fourth = addDailyPlanTodo(state, 'work', '四', 4);
		assert.equal(fourth, state);
		assert.deepEqual(state.work.map((todo) => todo.text), ['一', '二', '三']);
	});

	void it('edits, toggles, and removes a todo without touching other categories', () => {
		let state = addDailyPlanTodo(createDailyPlanState(), 'learning', '读书', 1);
		state = updateDailyPlanTodo(state, 'learning', 1, '  学习  ');
		state = toggleDailyPlanTodo(state, 'learning', 1);
		assert.deepEqual(state.learning[0], { id: 1, text: '学习', completed: true });
		state = removeDailyPlanTodo(state, 'learning', 1);
		assert.deepEqual(state.learning, []);
		assert.deepEqual(state.work, []);
	});
});

void describe('daily plan rendering', () => {
	void it('renders four category cards and no persistence or AI controls', () => {
		const controller = new DailyPlanTabController();
		const container = new MockElement('div');
		controller.render(container as unknown as HTMLElement);
		assert.equal(queryAll(container, (element) => element.className === 'daily-plan-category').length, 4);
		assert.equal(queryAll(container, (element) => element.textContent === 'AI 分析当前分类').length, 0);
		assert.equal(queryAll(container, (element) => element.textContent === '保存').length, 0);
	});
});
