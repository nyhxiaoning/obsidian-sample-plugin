export interface InterviewSubtask {
	id: string;
	text: string;
	completed: boolean;
}

export interface InterviewModule {
	id: string;
	title: string;
	startDate: string;
	dueDate: string;
	completed: boolean;
	subtasks: InterviewSubtask[];
}

export interface InterviewPlanState {
	version: 1;
	startDate: string;
	modules: InterviewModule[];
}

export type InterviewModulePatch = Partial<Pick<InterviewModule, 'title' | 'startDate' | 'dueDate'>>;
export type InterviewSubtaskPatch = Partial<Pick<InterviewSubtask, 'text' | 'completed'>>;

export type InterviewCountdownKind = 'upcoming' | 'due-today' | 'overdue';

export interface InterviewCountdown {
	kind: InterviewCountdownKind;
	days: number;
	label: string;
}

const DAY_IN_MILLISECONDS = 86_400_000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const DEFAULT_INTERVIEW_MODULES: readonly InterviewModule[] = [
	{
		id: 'basic-knowledge',
		title: '基础知识试卷部分',
		startDate: '2026-11-07',
		dueDate: '2026-11-14',
		completed: false,
		subtasks: [
			{ id: 'basic-1', text: '基础知识试卷 1', completed: false },
			{ id: 'basic-2', text: '基础知识试卷 2', completed: false },
			{ id: 'basic-3', text: '基础知识试卷 3', completed: false },
			{ id: 'basic-4', text: '基础知识试卷 4', completed: false },
		],
	},
	{
		id: 'fullstack-core',
		title: '全栈常见核心问题',
		startDate: '2026-11-15',
		dueDate: '2026-11-22',
		completed: false,
		subtasks: [],
	},
	{
		id: 'project-highlights',
		title: '项目工作亮点整理',
		startDate: '2026-11-23',
		dueDate: '2026-11-30',
		completed: false,
		subtasks: [],
	},
	{
		id: 'performance-engineering',
		title: '性能与工程化',
		startDate: '2026-12-01',
		dueDate: '2026-12-08',
		completed: false,
		subtasks: [],
	},
	{
		id: 'database-basics',
		title: '数据库基本使用',
		startDate: '2026-12-09',
		dueDate: '2026-12-16',
		completed: false,
		subtasks: [],
	},
	{
		id: 'ai-agent',
		title: 'AI面试题和Agent应用',
		startDate: '2026-12-17',
		dueDate: '2026-12-24',
		completed: false,
		subtasks: [],
	},
];

export function createDefaultInterviewPlan(): InterviewPlanState {
	return {
		version: 1,
		startDate: '2026-11-07',
		modules: DEFAULT_INTERVIEW_MODULES.map((module) => ({
			...module,
			subtasks: module.subtasks.map((subtask) => ({ ...subtask })),
		})),
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseLocalDate(value: string): Date | undefined {
	const match = DATE_PATTERN.exec(value);
	if (match === null) return undefined;

	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(year, month - 1, day);
	if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined;
	return date;
}

function isValidDateString(value: unknown): value is string {
	return typeof value === 'string' && parseLocalDate(value) !== undefined;
}

function normalizeSubtasks(defaultModule: InterviewModule, persistedModule: Record<string, unknown> | undefined): InterviewSubtask[] {
	const persistedSubtasks = persistedModule?.subtasks;
	const entries = Array.isArray(persistedSubtasks) ? persistedSubtasks : [];
	const defaultSubtaskIds = new Set(defaultModule.subtasks.map((subtask) => subtask.id));
	const normalizedDefaults = defaultModule.subtasks.map((defaultSubtask) => {
		const persistedSubtask = entries.find(
			(entry): entry is Record<string, unknown> => isRecord(entry) && entry.id === defaultSubtask.id,
		);
		return {
			...defaultSubtask,
			text: typeof persistedSubtask?.text === 'string' && persistedSubtask.text.trim() !== ''
				? persistedSubtask.text
				: defaultSubtask.text,
			completed: typeof persistedSubtask?.completed === 'boolean'
				? persistedSubtask.completed
				: defaultSubtask.completed,
		};
	});
	const userSubtasks = entries.flatMap((entry): InterviewSubtask[] => {
		if (!isRecord(entry)
			|| typeof entry.id !== 'string'
			|| entry.id.trim() === ''
			|| defaultSubtaskIds.has(entry.id)
			|| typeof entry.text !== 'string'
			|| entry.text.trim() === ''
			|| typeof entry.completed !== 'boolean') {
			return [];
		}
		return [{ id: entry.id, text: entry.text.trim(), completed: entry.completed }];
	});

	return [...normalizedDefaults, ...userSubtasks];
}

export function normalizeInterviewPlan(value: unknown): InterviewPlanState {
	const defaults = createDefaultInterviewPlan();
	if (!isRecord(value)) return defaults;

	const persistedModules = Array.isArray(value.modules) ? value.modules : [];
	const modules = defaults.modules.map((defaultModule) => {
		const persistedModule = persistedModules.find(
			(entry): entry is Record<string, unknown> => isRecord(entry) && entry.id === defaultModule.id,
		);
		return {
			...defaultModule,
			title: typeof persistedModule?.title === 'string' && persistedModule.title.trim() !== ''
				? persistedModule.title
				: defaultModule.title,
			startDate: isValidDateString(persistedModule?.startDate)
				? persistedModule.startDate
				: defaultModule.startDate,
			dueDate: isValidDateString(persistedModule?.dueDate)
				? persistedModule.dueDate
				: defaultModule.dueDate,
			completed: typeof persistedModule?.completed === 'boolean'
				? persistedModule.completed
				: defaultModule.completed,
			subtasks: normalizeSubtasks(defaultModule, persistedModule),
		};
	});

	return {
		version: 1,
		startDate: isValidDateString(value.startDate) ? value.startDate : defaults.startDate,
		modules,
	};
}

export function toggleInterviewModule(state: InterviewPlanState, moduleId: string): InterviewPlanState {
	if (!state.modules.some((module) => module.id === moduleId)) return state;
	return {
		...state,
		modules: state.modules.map((module) => module.id === moduleId
			? { ...module, completed: !module.completed }
			: module),
	};
}

export function toggleInterviewSubtask(state: InterviewPlanState, moduleId: string, subtaskId: string): InterviewPlanState {
	if (!state.modules.some((module) => module.id === moduleId && module.subtasks.some((subtask) => subtask.id === subtaskId))) {
		return state;
	}
	return {
		...state,
		modules: state.modules.map((module) => module.id === moduleId
			? {
				...module,
				subtasks: module.subtasks.map((subtask) => subtask.id === subtaskId
					? { ...subtask, completed: !subtask.completed }
					: subtask),
			}
			: module),
	};
}

export function addInterviewSubtask(
	state: InterviewPlanState,
	moduleId: string,
	text: string,
	id: string,
): InterviewPlanState {
	const trimmedText = text.trim();
	if (trimmedText === '') return state;
	if (!state.modules.some((module) => module.id === moduleId)) return state;

	return {
		...state,
		modules: state.modules.map((module) => module.id === moduleId
			? {
				...module,
				subtasks: [...module.subtasks, { id, text: trimmedText, completed: false }],
			}
			: module),
	};
}

export function removeInterviewSubtask(
	state: InterviewPlanState,
	moduleId: string,
	subtaskId: string,
): InterviewPlanState {
	const module = state.modules.find((candidate) => candidate.id === moduleId);
	if (module === undefined || !module.subtasks.some((subtask) => subtask.id === subtaskId)) return state;

	return {
		...state,
		modules: state.modules.map((candidate) => candidate.id === moduleId
			? { ...candidate, subtasks: candidate.subtasks.filter((subtask) => subtask.id !== subtaskId) }
			: candidate),
	};
}

export function updateInterviewSubtask(
	state: InterviewPlanState,
	moduleId: string,
	subtaskId: string,
	patch: InterviewSubtaskPatch,
): InterviewPlanState {
	if (patch.text !== undefined && patch.text.trim() === '') return state;
	const module = state.modules.find((candidate) => candidate.id === moduleId);
	if (module === undefined || !module.subtasks.some((subtask) => subtask.id === subtaskId)) return state;

	return {
		...state,
		modules: state.modules.map((candidate) => candidate.id === moduleId
			? {
				...candidate,
				subtasks: candidate.subtasks.map((subtask) => subtask.id === subtaskId
					? {
						...subtask,
						...(patch.text === undefined ? {} : { text: patch.text.trim() }),
						...(patch.completed === undefined ? {} : { completed: patch.completed }),
					}
					: subtask),
			}
			: candidate),
	};
}

export function updateInterviewModule(
	state: InterviewPlanState,
	moduleId: string,
	patch: InterviewModulePatch,
): InterviewPlanState {
	if (!state.modules.some((module) => module.id === moduleId)) return state;
	return {
		...state,
		modules: state.modules.map((module) => module.id === moduleId
			? {
				...module,
				...(patch.title === undefined ? {} : { title: patch.title }),
				...(patch.startDate === undefined ? {} : { startDate: patch.startDate }),
				...(patch.dueDate === undefined ? {} : { dueDate: patch.dueDate }),
			}
			: module),
	};
}

export function getInterviewCountdown(dueDate: string, today = new Date()): InterviewCountdown {
	const due = parseLocalDate(dueDate);
	if (due === undefined) throw new Error('Invalid interview due date');
	if (Number.isNaN(today.getTime())) throw new Error('Invalid interview current date');

	const current = new Date(today.getFullYear(), today.getMonth(), today.getDate());
	const difference = Math.round((due.getTime() - current.getTime()) / DAY_IN_MILLISECONDS);
	if (difference > 0) {
		return { kind: 'upcoming', days: difference, label: `还有 ${difference} 天` };
	}
	if (difference === 0) return { kind: 'due-today', days: 0, label: '今天截止' };

	const days = Math.abs(difference);
	return { kind: 'overdue', days, label: `已逾期 ${days} 天` };
}
