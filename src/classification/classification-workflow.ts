import type { ChangePlan } from '../changes/change-plan';
import { assertVaultPath } from '../changes/diff-preview';
import type { KnowledgeRules } from '../rules/rule-schema';
import type { ClassificationRecommendation, ClassificationTree } from './types';

function baseName(path: string): string {
	const segments = path.split('/');
	const name = segments.at(-1);
	if (!name) throw new Error(`Path has no file name: ${path}`);
	return name;
}

function isExplanationDocument(path: string): boolean {
	const name = baseName(path).toLocaleLowerCase();
	return name === 'readme.md' || name === '_索引.md';
}

function isMarkdown(path: string): boolean {
	return path.toLocaleLowerCase().endsWith('.md');
}

export function filterClassificationFiles(paths: readonly string[], query: string): string[] {
	const normalizedQuery = query.trim().toLocaleLowerCase();
	return [...paths]
		.filter((path) => isMarkdown(path) && !isExplanationDocument(path))
		.filter((path) => normalizedQuery.length === 0 || path.toLocaleLowerCase().includes(normalizedQuery))
		.sort((left, right) => left.localeCompare(right, 'zh-CN', { numeric: true }));
}

export function buildClassificationUploadPreview(
	file: { path: string; content: string },
	tree: ClassificationTree,
	activeRules: KnowledgeRules | null,
): string {
	const destinations = tree.destinations.map((destination) => ({
		path: destination.path,
		name: destination.name,
		description: destination.description,
	}));
	return JSON.stringify({
		selectedFile: file,
		classificationGuidance: tree.rootDescription.markdown,
		activeRules,
		candidateDestinations: destinations,
	}, null, 2);
}

function isInsideClassificationRoot(path: string, rootPath: string): boolean {
	if (!rootPath) return true;
	const safeRootPath = assertVaultPath(rootPath);
	return path === safeRootPath || path.startsWith(`${safeRootPath}/`);
}

export function isRecommendationCurrent(recommendation: ClassificationRecommendation, tree: ClassificationTree): boolean {
	return recommendation.taxonomyRevision === tree.revision
		&& tree.destinations.some((destination) => destination.path === recommendation.destinationPath);
}

export function createClassificationMovePlan(
	sourcePath: string,
	recommendation: ClassificationRecommendation,
	tree: ClassificationTree,
): ChangePlan | null {
	if (!isRecommendationCurrent(recommendation, tree)) {
		throw new Error('Classification recommendation does not point to a current third-level destination.');
	}
	const safeSourcePath = assertVaultPath(sourcePath);
	const destinationPath = assertVaultPath(recommendation.destinationPath);
	if (!isInsideClassificationRoot(destinationPath, tree.rootPath)) {
		throw new Error('Classification destination is outside the classification root.');
	}
	const sourceFolder = safeSourcePath.slice(0, Math.max(0, safeSourcePath.lastIndexOf('/')));
	if (sourceFolder === destinationPath) return null;
	const target = assertVaultPath(`${destinationPath}/${baseName(safeSourcePath)}`);
	return {
		kind: 'move',
		target,
		reason: recommendation.rationale,
		risk: 'medium',
		requiresConfirmation: true,
		action: 'moveFile',
	};
}
