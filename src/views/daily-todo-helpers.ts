import { zhCN } from '../i18n/zh-CN';
import type { DailyPlannerSources } from '../daily/daily-planner-service';
import type { DailyPlanValidationResult } from '../daily/daily-plan-validator';

export interface DailyTodoState {
	date: string;
	extraConstraints: string;
	sourcesChecked: boolean;
	uploadConfirmed: boolean;
	sources: DailyPlannerSources | null;
	preview: string;
	validation: DailyPlanValidationResult | null;
	sourcePreviewCollapsed: boolean;
}

export function formatDailyTodoDate(date: Date): string {
	if (Number.isNaN(date.getTime())) throw new Error(zhCN.dailyTodo.dateInvalid);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseDailyTodoDate(value: string): Date | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
	const parts = value.split('-').map(Number);
	const year = parts[0];
	const month = parts[1];
	const day = parts[2];
	if (year === undefined || month === undefined || day === undefined) return null;
	const date = new Date(year, month - 1, day);
	return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

export function createDailyTodoState(date = new Date()): DailyTodoState {
	return { date: formatDailyTodoDate(date), extraConstraints: '', sourcesChecked: false, uploadConfirmed: false, sources: null, preview: '', validation: null, sourcePreviewCollapsed: false };
}

export function canGenerateDailyTodo(state: Pick<DailyTodoState, 'sourcesChecked' | 'uploadConfirmed' | 'sources'>): boolean {
	return state.sourcesChecked && state.uploadConfirmed && Boolean(state.sources) && (state.sources?.status.every((source) => source.exists) ?? false);
}

export function dailyTodoSourceActionLabel(sourcesChecked: boolean): string {
	return sourcesChecked ? zhCN.dailyTodo.recheckSources : zhCN.dailyTodo.checkSources;
}

export function getDailyTodoSaveGuard(state: Pick<DailyTodoState, 'preview' | 'validation'>): { allowed: boolean; reason?: string } {
	if (!state.preview.trim()) return { allowed: false, reason: zhCN.dailyTodo.noPlan };
	if (!state.validation?.valid) return { allowed: false, reason: zhCN.dailyTodo.invalid };
	return { allowed: true };
}

/** The source-file preview can grow large enough to push the generate/save
 *  actions out of view; collapse it behind a toggle instead of removing it. */
export function sourcePreviewActionLabel(collapsed: boolean): string {
	return collapsed ? zhCN.dailyTodo.expandPreview : zhCN.dailyTodo.collapsePreview;
}

export function toggleSourcePreview(state: DailyTodoState): void {
	state.sourcePreviewCollapsed = !state.sourcePreviewCollapsed;
}