import { hashSnapshot } from '../changes/diff-preview';
import { resolveFolderDescription } from './folder-description';
import type { ClassificationNode, ClassificationTree, ClassificationVault, FolderDescription } from './types';

function safeVaultPath(path: string): string | null {
	const unified = path.replaceAll('\\', '/');
	if (/\/{2,}/.test(unified)) return null;
	const normalized = unified.replace(/^\/+|\/+$/g, '');
	if (normalized.split('/').some((segment) => segment === '.' || segment === '..' || segment === '')) return null;
	return normalized;
}

function normalizeVaultPath(path: string): string {
	if (path === '') return '';
	const normalized = safeVaultPath(path);
	if (normalized === null) throw new Error(`Invalid Vault path: ${path}`);
	return normalized;
}

/** Returns whether a Vault event can change the visible tree or its descriptions. */
export function shouldInvalidateClassificationTree(path: string, rootPath: string): boolean {
	const normalizedPath = safeVaultPath(path);
	const normalizedRoot = rootPath === '' ? '' : safeVaultPath(rootPath);
	if (normalizedPath === null || normalizedRoot === null) return false;
	if (normalizedRoot.length > 0 && normalizedPath === normalizedRoot) return true;
	const relative = normalizedRoot.length === 0
		? normalizedPath
		: normalizedPath.startsWith(`${normalizedRoot}/`)
			? normalizedPath.slice(normalizedRoot.length + 1)
			: '';
	if (!relative) return false;
	const segments = relative.split('/');
	const name = segments.at(-1)?.toLocaleLowerCase();
	if (name === 'readme.md' || name === '_索引.md') return segments.length - 1 <= 3;
	if (name?.endsWith('.md')) return false;
	return segments.length <= 3;
}

function relativeSegments(path: string, rootPath: string): string[] | null {
	const normalized = safeVaultPath(path);
	if (normalized === null) return null;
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
		paths.add(joinPath(rootPath, segments));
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
	private cache: { rootPath: string; generation: number; tree: ClassificationTree } | null = null;
	private inFlight: { rootPath: string; generation: number; promise: Promise<ClassificationTree> } | null = null;
	private generation = 0;

	constructor(private readonly vault: ClassificationVault) {}

	invalidate(): void {
		this.generation += 1;
		this.cache = null;
		this.inFlight = null;
	}

	async getTree(rootPath: string): Promise<ClassificationTree> {
		const normalizedRoot = normalizeVaultPath(rootPath);
		const generation = this.generation;
		if (this.cache?.rootPath === normalizedRoot && this.cache.generation === generation) return this.cache.tree;
		if (this.inFlight?.rootPath === normalizedRoot && this.inFlight.generation === generation) return this.inFlight.promise;

		const promise = buildClassificationTree(this.vault, normalizedRoot);
		this.inFlight = { rootPath: normalizedRoot, generation, promise };
		try {
			const tree = await promise;
			if (this.generation === generation) this.cache = { rootPath: normalizedRoot, generation, tree };
			return tree;
		} finally {
			if (this.inFlight?.promise === promise) this.inFlight = null;
		}
	}
}
