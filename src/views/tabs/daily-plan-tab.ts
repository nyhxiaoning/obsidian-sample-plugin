import { zhCN } from '../../i18n/zh-CN';

export const DAILY_PLAN_CATEGORIES = ['work', 'learning', 'family', 'other'] as const;
export type DailyPlanCategory = typeof DAILY_PLAN_CATEGORIES[number];

export interface DailyPlanTodo {
	id: number;
	text: string;
	completed: boolean;
}

export type DailyPlanState = Record<DailyPlanCategory, DailyPlanTodo[]>;

export const DAILY_PLAN_CATEGORY_LABELS: Record<DailyPlanCategory, string> = {
	work: '工作',
	learning: '学习',
	family: '家庭',
	other: '其他',
};

export const DAILY_PLAN_DEFAULTS: Record<DailyPlanCategory, string> = {
	work: '复盘之前的工作沉淀40分钟',
	learning: 'AI知识学习思考',
	family: '整理家居卫生',
	other: '少说话,多写作',
};

export function createDailyPlanState(): DailyPlanState {
	return Object.fromEntries(DAILY_PLAN_CATEGORIES.map((category, index) => [category, [{
		id: index + 1,
		text: DAILY_PLAN_DEFAULTS[category],
		completed: false,
	}]])) as DailyPlanState;
}

function copyState(state: DailyPlanState): DailyPlanState {
	return Object.fromEntries(DAILY_PLAN_CATEGORIES.map((category) => [category, [...state[category]]])) as DailyPlanState;
}

export function addDailyPlanTodo(state: DailyPlanState, category: DailyPlanCategory, text: string, id: number): DailyPlanState {
	const normalized = text.trim();
	if (!normalized || state[category].length >= 3) return state;
	const next = copyState(state);
	next[category].push({ id, text: normalized, completed: false });
	return next;
}

export function updateDailyPlanTodo(state: DailyPlanState, category: DailyPlanCategory, id: number, text: string): DailyPlanState {
	const normalized = text.trim();
	if (!normalized) return state;
	const next = copyState(state);
	const todo = next[category].find((item) => item.id === id);
	if (!todo) return state;
	todo.text = normalized;
	return next;
}

export function toggleDailyPlanTodo(state: DailyPlanState, category: DailyPlanCategory, id: number): DailyPlanState {
	const next = copyState(state);
	const todo = next[category].find((item) => item.id === id);
	if (!todo) return state;
	todo.completed = !todo.completed;
	return next;
}

export function removeDailyPlanTodo(state: DailyPlanState, category: DailyPlanCategory, id: number): DailyPlanState {
	if (!state[category].some((item) => item.id === id)) return state;
	const next = copyState(state);
	next[category] = next[category].filter((item) => item.id !== id);
	return next;
}

function createButton(parent: HTMLElement, text: string, action: () => void, disabled = false): HTMLButtonElement {
	const button = parent.createEl('button', { text });
	button.type = 'button';
	button.disabled = disabled;
	button.addEventListener('click', action);
	return button;
}

/** Session-only daily plan renderer. It intentionally has no Vault or Plugin data dependencies. */
export class DailyPlanTabController {
	private state = createDailyPlanState();
	private nextId = DAILY_PLAN_CATEGORIES.length + 1;

	render(container: HTMLElement): void {
		container.replaceChildren();
		const heading = container.createEl('h3', { text: zhCN.dailyPlan.heading });
		heading.className = 'daily-plan-heading';
		const date = container.createEl('p', { text: new Intl.DateTimeFormat('zh-CN', {
			year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
		}).format(new Date()) });
		date.className = 'daily-plan-date';
		const intro = container.createEl('p', { text: zhCN.dailyPlan.desc });
		intro.className = 'daily-plan-intro';

		const grid = container.createDiv('daily-plan-grid');
		for (const category of DAILY_PLAN_CATEGORIES) this.renderCategory(grid, container, category);
	}

	private renderCategory(grid: HTMLElement, container: HTMLElement, category: DailyPlanCategory): void {
		const section = grid.createEl('section');
		section.className = 'daily-plan-category';
		const heading = section.createEl('h4', { text: DAILY_PLAN_CATEGORY_LABELS[category] });
		heading.className = 'daily-plan-category-heading';
		const todos = section.createDiv('daily-plan-todos');
		for (const todo of this.state[category]) this.renderTodo(todos, container, category, todo);
		if (this.state[category].length === 0) {
			const empty = section.createEl('p', { text: zhCN.dailyPlan.empty });
			empty.className = 'daily-plan-empty';
		}

		const form = section.createDiv('daily-plan-add');
		const input = form.createEl('input', { attr: { type: 'text', placeholder: zhCN.dailyPlan.placeholder } });
		input.className = 'daily-plan-input';
		const add = createButton(form, zhCN.dailyPlan.add, () => {
			const next = addDailyPlanTodo(this.state, category, input.value, this.nextId);
			if (next === this.state) return;
			this.nextId += 1;
			this.state = next;
			this.render(container);
		}, this.state[category].length >= 3);
		add.className = 'daily-plan-add-button';
	}

	private renderTodo(parent: HTMLElement, container: HTMLElement, category: DailyPlanCategory, todo: DailyPlanTodo): void {
		const row = parent.createDiv('daily-plan-todo');
		if (todo.completed) row.addClass('is-completed');
		const checkbox = row.createEl('input', { attr: { type: 'checkbox' } });
		checkbox.checked = todo.completed;
		checkbox.addEventListener('change', () => {
			this.state = toggleDailyPlanTodo(this.state, category, todo.id);
			this.render(container);
		});
		const input = row.createEl('input', { attr: { type: 'text' } });
		input.className = 'daily-plan-todo-input';
		input.value = todo.text;
		input.addEventListener('change', () => {
			this.state = updateDailyPlanTodo(this.state, category, todo.id, input.value);
			this.render(container);
		});
		createButton(row, zhCN.dailyPlan.remove, () => {
			this.state = removeDailyPlanTodo(this.state, category, todo.id);
			this.render(container);
		});
	}
}
