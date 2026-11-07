import { zhCN } from '../../i18n/zh-CN';
import {
	addInterviewSubtask,
	createDefaultInterviewPlan,
	getInterviewCountdown,
	removeInterviewSubtask,
	toggleInterviewModule,
	toggleInterviewSubtask,
	updateInterviewModule,
	type InterviewCountdown,
	type InterviewModule,
	type InterviewPlanState,
} from '../../interview/interview-plan';

const REFRESH_INTERVAL_MS = 60_000;

function isValidDateValue(value: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (match === null) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(year, month - 1, day);
	return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export class InterviewTabController {
	private container: HTMLElement | undefined;
	private state: InterviewPlanState | undefined;
	private save: ((state: InterviewPlanState) => void) | undefined;
	private refreshInterval: number | ReturnType<typeof setInterval> | undefined;
	private subtaskSequence = 0;

	render(
		container: HTMLElement,
		state: InterviewPlanState,
		save: (state: InterviewPlanState) => void,
	): void {
		this.clearRefreshInterval();
		this.container = container;
		this.state = state;
		this.save = save;
		this.renderContent();
		this.refreshInterval = setRefreshInterval(() => this.renderContent(), REFRESH_INTERVAL_MS);
	}

	destroy(): void {
		this.clearRefreshInterval();
		this.container = undefined;
		this.state = undefined;
		this.save = undefined;
	}

	private clearRefreshInterval(): void {
		if (this.refreshInterval === undefined) return;
		clearRefreshInterval(this.refreshInterval);
		this.refreshInterval = undefined;
	}

	private renderContent(): void {
		const container = this.container;
		const state = this.state;
		if (!container || !state) return;

		container.replaceChildren();
		const heading = container.createEl('h3', { text: zhCN.interview.heading });
		heading.className = 'interview-plan-heading';
		const description = container.createEl('p', { text: zhCN.interview.desc });
		description.className = 'interview-plan-description';

		const actions = container.createDiv('interview-plan-actions');
		const reset = actions.createEl('button', { text: zhCN.interview.reset });
		reset.type = 'button';
		reset.className = 'interview-reset-button';
		reset.addEventListener('click', () => {
			this.commit(createDefaultInterviewPlan());
		});

		const grid = container.createDiv('interview-plan-grid');
		for (const module of state.modules) this.renderModule(grid, module);
	}

	private renderModule(parent: HTMLElement, module: InterviewModule): void {
		const row = parent.createDiv('interview-module-row');
		if (module.completed) row.addClass('is-completed');

		const header = row.createDiv('interview-module-header');
		const completed = header.createEl('input', {
			attr: { type: 'checkbox', 'aria-label': zhCN.interview.completed },
		});
		completed.className = 'interview-module-checkbox';
		completed.checked = module.completed;
		completed.addEventListener('change', () => {
			const state = this.state;
			if (!state) return;
			this.commit(toggleInterviewModule(state, module.id));
		});

		const title = header.createEl('input', {
			attr: { type: 'text', 'aria-label': module.title },
		});
		title.className = 'interview-module-title';
		title.value = module.title;
		title.addEventListener('change', () => {
			const value = title.value.trim();
			if (!value) {
				title.value = module.title;
				return;
			}
			this.updateModule(module.id, { title: value });
		});

		const dates = row.createDiv('interview-module-dates');
		this.renderDateInput(dates, zhCN.interview.startDate, 'interview-start-date', module.startDate, (value) => {
			this.updateModule(module.id, { startDate: value });
		});
		this.renderDateInput(dates, zhCN.interview.dueDate, 'interview-due-date', module.dueDate, (value) => {
			this.updateModule(module.id, { dueDate: value });
		});

		const countdown = getInterviewCountdown(module.dueDate);
		const countdownElement = row.createSpan({ text: this.countdownLabel(countdown) });
		countdownElement.className = `interview-countdown is-${countdown.kind}`;

		if (module.subtasks.length > 0) {
			const subtasks = row.createDiv('interview-subtasks');
			for (const subtask of module.subtasks) {
				const subtaskRow = subtasks.createDiv('interview-subtask');
				if (subtask.completed) subtaskRow.addClass('is-completed');
				const checkbox = subtaskRow.createEl('input', {
					attr: { type: 'checkbox', 'aria-label': subtask.text },
				});
				checkbox.className = 'interview-subtask-checkbox';
				checkbox.checked = subtask.completed;
				checkbox.addEventListener('change', () => {
					const state = this.state;
					if (!state) return;
					this.commit(toggleInterviewSubtask(state, module.id, subtask.id));
				});
				const label = subtaskRow.createSpan({ text: subtask.text });
				label.className = 'interview-subtask-label';
				const remove = subtaskRow.createEl('button', {
					text: zhCN.dailyPlan.remove,
					attr: { type: 'button', 'aria-label': `${zhCN.dailyPlan.remove} ${subtask.text}` },
				});
				remove.className = 'interview-subtask-delete-button';
				remove.addEventListener('click', () => {
					const state = this.state;
					if (!state) return;
					this.commit(removeInterviewSubtask(state, module.id, subtask.id));
				});
			}
		}

		const add = row.createDiv('interview-subtask-add');
		const input = add.createEl('input', {
			attr: { type: 'text', 'aria-label': '新建 Todo', placeholder: zhCN.dailyPlan.placeholder },
		});
		input.className = 'interview-subtask-input';
		const addButton = add.createEl('button', {
			text: `${zhCN.dailyPlan.add} Todo`,
			attr: { type: 'button' },
		});
		addButton.className = 'interview-subtask-add-button';
		addButton.addEventListener('click', () => {
			const state = this.state;
			if (!state || input.value.trim() === '') return;
			this.commit(addInterviewSubtask(state, module.id, input.value, this.createSubtaskId(module.id)));
		});
	}

	private createSubtaskId(moduleId: string): string {
		this.subtaskSequence += 1;
		return `interview-${moduleId}-${Date.now()}-${this.subtaskSequence}`;
	}

	private renderDateInput(
		parent: HTMLElement,
		labelText: string,
		className: string,
		value: string,
		onChange: (value: string) => void,
	): void {
		const field = parent.createDiv('interview-date-field');
		const label = field.createEl('label', { text: labelText });
		label.className = 'interview-date-label';
		const input = field.createEl('input', {
			attr: { type: 'date', 'aria-label': labelText },
		});
		input.className = className;
		input.value = value;
		input.addEventListener('change', () => {
			if (!isValidDateValue(input.value)) {
				input.value = value;
				return;
			}
			onChange(input.value);
		});
	}

	private updateModule(moduleId: string, patch: Parameters<typeof updateInterviewModule>[2]): void {
		const state = this.state;
		if (!state) return;
		this.commit(updateInterviewModule(state, moduleId, patch));
	}

	private commit(next: InterviewPlanState): void {
		this.state = next;
		this.save?.(next);
		this.renderContent();
	}

	private countdownLabel(countdown: InterviewCountdown): string {
		if (countdown.kind === 'upcoming') return zhCN.interview.upcoming(countdown.days);
		if (countdown.kind === 'due-today') return zhCN.interview.dueToday;
		return zhCN.interview.overdue(countdown.days);
	}
}

function setRefreshInterval(callback: () => void, delay: number): number | ReturnType<typeof setInterval> {
	return typeof window === 'undefined' ? setInterval(callback, delay) : window.setInterval(callback, delay);
}

function clearRefreshInterval(interval: number | ReturnType<typeof setInterval>): void {
	if (typeof window === 'undefined') clearInterval(interval);
	else window.clearInterval(interval);
}
