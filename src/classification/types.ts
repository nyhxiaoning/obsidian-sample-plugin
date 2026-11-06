import type { KnowledgeRules } from '../rules/rule-schema';

export interface FolderDescription {
	title: string;
	summary: string;
	markdown: string;
	sourcePath: string | null;
	warning: string | null;
}

export interface ClassificationNode {
	name: string;
	path: string;
	depth: 1 | 2 | 3;
	description: FolderDescription;
	children: ClassificationNode[];
}

export interface ClassificationDestination {
	path: string;
	name: string;
	description: string;
}

export interface ClassificationTree {
	rootPath: string;
	rootDescription: FolderDescription;
	revision: string;
	nodes: ClassificationNode[];
	destinations: ClassificationDestination[];
}

export interface ClassificationVault {
	listFolderPaths(rootPath: string): Promise<string[]>;
	readOptional(path: string): Promise<string | null>;
}

export interface ClassificationRequest {
	file: { path: string; content: string };
	candidates: ClassificationDestination[];
	taxonomyRevision: string;
	ruleGuidance: string;
	activeRules: KnowledgeRules | null;
}

export interface ClassificationRecommendation {
	destinationPath: string;
	rationale: string;
	taxonomyRevision: string;
}
