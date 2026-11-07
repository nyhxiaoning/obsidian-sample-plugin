import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDefaultInterviewPlan, updateInterviewModule } from '../../src/interview/interview-plan';
import { InterviewTabController } from '../../src/views/tabs/interview-tab';

type Listener = () => void;

class MockElement {
	readonly children: MockElement[] = [];
	readonly attributes: Record<string, string> = {};
	readonly listeners = new Map<string, Listener[]>();
	className = '';
	textContent = '';
	type = '';
	disabled = false;
	checked = false;
	value = '';

	constructor(readonly tag: string) {}

	createEl(tag: string, options?: { text?: string; attr?: Record<string, string> }): MockElement {
		const element = new MockElement(tag);
		element.textContent = options?.text ?? '';
		for (const [name, value] of Object.entries(options?.attr ?? {})) {
			element.attributes[name] = value;
			if (name === 'type') element.type = value;
		}
		this.children.push(element);
		return element;
	}

	createDiv(className?: string): MockElement {
		const element = new MockElement('div');
		element.className = className ?? '';
		this.children.push(element);
		return element;
	}

	createSpan(options?: { text?: string }): MockElement {
		const element = new MockElement('span');
		element.textContent = options?.text ?? '';
		this.children.push(element);
		return element;
	}

	addClass(...names: string[]): void {
		this.className = [...this.className.split(/\s+/).filter(Boolean), ...names].join(' ');
	}

	replaceChildren(): void { this.children.length = 0; }

	addEventListener(type: string, listener: Listener): void {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
	}

	emit(type: string): void {
		for (const listener of this.listeners.get(type) ?? []) listener();
	}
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

function dateString(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(date: Date, days: number): Date {
	const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
	next.setDate(next.getDate() + days);
	return next;
}

void describe('interview tab rendering', () => {
	void it('renders six modules, six add controls, and four first-module subtasks', () => {
		const controller = new InterviewTabController();
		const container = new MockElement('div');
		controller.render(container as unknown as HTMLElement, createDefaultInterviewPlan(), () => {});

		assert.equal(queryAll(container, (element) => element.className === 'interview-module-row').length, 6);
		assert.equal(queryAll(container, (element) => element.className === 'interview-subtask').length, 4);
		assert.equal(queryAll(container, (element) => element.className === 'interview-subtask-input').length, 6);
		assert.equal(queryAll(container, (element) => element.className === 'interview-subtask-add-button').length, 6);
		assert.equal(queryAll(container, (element) => element.className === 'interview-subtask-delete-button').length, 4);
		assert.equal(queryAll(container, (element) => element.textContent === '重置默认安排').length, 1);
		controller.destroy();
	});

	void it('renders upcoming, due-today, and overdue countdown states', () => {
		const today = new Date();
		let state = createDefaultInterviewPlan();
		state = updateInterviewModule(state, 'basic-knowledge', { dueDate: dateString(addDays(today, 1)) });
		state = updateInterviewModule(state, 'fullstack-core', { dueDate: dateString(today) });
		state = updateInterviewModule(state, 'project-highlights', { dueDate: dateString(addDays(today, -1)) });
		const controller = new InterviewTabController();
		const container = new MockElement('div');
		controller.render(container as unknown as HTMLElement, state, () => {});

		assert.equal(queryAll(container, (element) => element.textContent === '还有 1 天').length, 1);
		assert.equal(queryAll(container, (element) => element.textContent === '今天截止').length, 1);
		assert.equal(queryAll(container, (element) => element.textContent === '已逾期 1 天').length, 1);
		assert.equal(queryAll(container, (element) => element.className.includes('is-due-today')).length, 1);
		assert.equal(queryAll(container, (element) => element.className.includes('is-overdue')).length, 1);
		controller.destroy();
	});

	void it('saves checkbox and title changes without touching other modules', () => {
		const controller = new InterviewTabController();
		const container = new MockElement('div');
		const saved: ReturnType<typeof createDefaultInterviewPlan>[] = [];
		controller.render(container as unknown as HTMLElement, createDefaultInterviewPlan(), (state) => saved.push(state));

		const moduleCheckbox = queryAll(container, (element) => element.className === 'interview-module-checkbox')[0];
		assert.ok(moduleCheckbox);
		moduleCheckbox.checked = true;
		moduleCheckbox.emit('change');
		assert.equal(saved.at(-1)?.modules[0]?.completed, true);
		assert.equal(saved.at(-1)?.modules[1]?.completed, false);

		const title = queryAll(container, (element) => element.className === 'interview-module-title')[0];
		assert.ok(title);
		title.value = '新的基础知识计划';
		title.emit('change');
		assert.equal(saved.at(-1)?.modules[0]?.title, '新的基础知识计划');
		controller.destroy();
	});

	void it('adds, completes, and deletes a Todo in another module', () => {
		const controller = new InterviewTabController();
		const container = new MockElement('div');
		const saved: ReturnType<typeof createDefaultInterviewPlan>[] = [];
		controller.render(container as unknown as HTMLElement, createDefaultInterviewPlan(), (state) => saved.push(state));

		const moduleRows = queryAll(container, (element) => element.className === 'interview-module-row');
		const secondModule = moduleRows[1];
		assert.ok(secondModule);
		const addInput = queryAll(secondModule, (element) => element.className === 'interview-subtask-input')[0];
		const addButton = queryAll(secondModule, (element) => element.className === 'interview-subtask-add-button')[0];
		assert.ok(addInput);
		assert.ok(addButton);
		addInput.value = '系统设计题';
		addButton.emit('click');
		assert.equal(saved.at(-1)?.modules[1]?.subtasks.length, 1);
		assert.equal(saved.at(-1)?.modules[1]?.subtasks[0]?.text, '系统设计题');

		const renderedSecondModule = queryAll(container, (element) => element.className === 'interview-module-row')[1];
		assert.ok(renderedSecondModule);
		const checkbox = queryAll(renderedSecondModule, (element) => element.className === 'interview-subtask-checkbox')[0];
		assert.ok(checkbox);
		checkbox.checked = true;
		checkbox.emit('change');
		assert.equal(saved.at(-1)?.modules[1]?.subtasks[0]?.completed, true);

		const updatedSecondModule = queryAll(container, (element) => element.className === 'interview-module-row')[1];
		assert.ok(updatedSecondModule);
		const deleteButton = queryAll(updatedSecondModule, (element) => element.className === 'interview-subtask-delete-button')[0];
		assert.ok(deleteButton);
		deleteButton.emit('click');
		assert.equal(saved.at(-1)?.modules[1]?.subtasks.length, 0);
		assert.equal(saved.at(-1)?.modules[0]?.subtasks.length, 4);
		controller.destroy();
	});

	void it('does not save a blank Todo', () => {
		const controller = new InterviewTabController();
		const container = new MockElement('div');
		const saved: ReturnType<typeof createDefaultInterviewPlan>[] = [];
		controller.render(container as unknown as HTMLElement, createDefaultInterviewPlan(), (state) => saved.push(state));

		const firstModule = queryAll(container, (element) => element.className === 'interview-module-row')[0];
		assert.ok(firstModule);
		const addInput = queryAll(firstModule, (element) => element.className === 'interview-subtask-input')[0];
		const addButton = queryAll(firstModule, (element) => element.className === 'interview-subtask-add-button')[0];
		assert.ok(addInput);
		assert.ok(addButton);
		addInput.value = '   ';
		addButton.emit('click');

		assert.equal(saved.length, 0);
		assert.equal(queryAll(firstModule, (element) => element.className === 'interview-subtask').length, 4);
		controller.destroy();
	});

	void it('resets the plan and cleans up its refresh interval', () => {
		const controller = new InterviewTabController();
		const container = new MockElement('div');
		const saved: ReturnType<typeof createDefaultInterviewPlan>[] = [];
		controller.render(container as unknown as HTMLElement, updateInterviewModule(createDefaultInterviewPlan(), 'basic-knowledge', { title: '自定义' }), (state) => saved.push(state));

		const reset = queryAll(container, (element) => element.textContent === '重置默认安排')[0];
		assert.ok(reset);
		reset.emit('click');
		assert.equal(saved.at(-1)?.modules[0]?.title, '基础知识试卷部分');
		controller.destroy();
	});
});
