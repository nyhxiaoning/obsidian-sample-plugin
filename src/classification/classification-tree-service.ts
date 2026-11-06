import { hashSnapshot } from '../changes/diff-preview';
import { resolveFolderDescription } from './folder-description';
import type { ClassificationNode, ClassificationTree, ClassificationVault, FolderDescription } from './types';

function normalizeVaultPath(path: string): string {
	return path.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
}

function relativeSegments(path: string, rootPath: string): string[] | null {
	const normalized = normalizeVaultPath(path);
	if (rootPath.length === 0) return normalized ? normalized.split('/') : [];
	if (!normalized.startsWith(`${rootPath}/`)) return null;
	return normalized.slice(rootPath.length + 1).split('/');
}

function joinPath(rootPath: string, segments: readonly string[]): string {
	return [rootPath, ...segments].filter(Boolean).join('/');
}

function folderName(path: string): string {
	return path.split('/').at(-1) ?? path;
}

function sortNodes(nodes: ClassificationNode[]): void {
	nodes.sort((left, right) => left.name.localeCompare(right.name, 'zh-CN', { numeric: true }));
	for (const node of nodes) sortNodes(node.children);
}

function flatten(nodes: readonly ClassificationNode[]): ClassificationNode[] {
	return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

function revisionFor(rootDescription: FolderDescription, nodes: readonly ClassificationNode[]): string {
	const descriptions = [
		['', rootDescription] as const,
		...flatten(nodes).map((node) => [node.path, node.description] as const),
	];
	return hashSnapshot(descriptions.map(([path, description]) => `${path}\n${description.summary}\n${description.markdown}`).join('\n'));
}

function freezeNode(node: ClassificationNode): ClassificationNode {
	for (const child of node.children) freezeNode(child);
	Object.freeze(node.description);
	Object.freeze(node.children);
	return Object.freeze(node);
}

function freezeTree(tree: ClassificationTree): ClassificationTree {
	for (const node of tree.nodes) freezeNode(node);
	for (const destination of tree.destinations) Object.freeze(destination);
	Object.freeze(tree.rootDescription);
	Object.freeze(tree.nodes);
	Object.freeze(tree.destinations);
	return Object.freeze(tree);
}

async function buildClassificationTree(vault: ClassificationVault, rootPath: string): Promise<ClassificationTree> {
	const listedPaths = await vault.listFolderPaths(rootPath);
	const paths = new Set<string>();
	for (const listedPath of listedPaths) {
		const segments = relativeSegments(listedPath, rootPath);
		if (!segments || segments.length === 0 || segments.length > 3) continue;
		for (let depth = 1; depth <= segments.length; depth += 1) {
			paths.add(joinPath(rootPath, segments.slice(0, depth)));
		}
	}

	const descriptions = new Map<string, FolderDescription>();
	for (const path of paths) descriptions.set(path, await resolveFolderDescription(vault, path));

	const nodesByPath = new Map<string, ClassificationNode>();
	const orderedPaths = [...paths].sort((left, right) => {
		const leftDepth = relativeSegments(left, rootPath)?.length ?? 0;
		const rightDepth = relativeSegments(right, rootPath)?.length ?? 0;
		return leftDepth - rightDepth || left.localeCompare(right, 'zh-CN', { numeric: true });
	});
	for (const path of orderedPaths) {
		const depth = relativeSegments(path, rootPath)?.length;
		if (depth !== 1 && depth !== 2 && depth !== 3) continue;
		nodesByPath.set(path, {
			name: folderName(path),
			path,
			depth,
			description: descriptions.get(path) as FolderDescription,
			children: [],
		});
	}

	const nodes: ClassificationNode[] = [];
	for (const node of nodesByPath.values()) {
		if (node.depth === 1) {
			nodes.push(node);
			continue;
		}
		const separator = node.path.lastIndexOf('/');
		const parent = nodesByPath.get(node.path.slice(0, separator));
		parent?.children.push(node);
	}
	sortNodes(nodes);

	const rootDescription = await resolveFolderDescription(vault, rootPath);
	const destinations = flatten(nodes)
		.filter((node) => node.depth === 3)
		.map((node) => ({
			path: node.path,
			name: node.name,
			description: node.description.markdown || node.description.summary,
		}));
	return freezeTree({ rootPath, rootDescription, revision: revisionFor(rootDescription, nodes), nodes, destinations });
}

export class ClassificationTreeService {
	private cache: { rootPath: string; tree: ClassificationTree } | null = null;

	constructor(private readonly vault: ClassificationVault) {}

	invalidate(): void {
		this.cache = null;
	}

	async getTree(rootPath: string): Promise<ClassificationTree> {
		const normalizedRoot = normalizeVaultPath(rootPath);
		if (this.cache?.rootPath === normalizedRoot) return this.cache.tree;
		const tree = await buildClassificationTree(this.vault, normalizedRoot);
		this.cache = { rootPath: normalizedRoot, tree };
		return tree;
	}
}
