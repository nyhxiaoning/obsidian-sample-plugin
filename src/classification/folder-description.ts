import type { ClassificationVault, FolderDescription } from './types';

const FRONTMATTER = /^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/;

function normalizeText(value: string): string {
	return value.replace(/\s+/g, ' ').trim();
}

function markdownTitle(markdown: string, fallbackTitle: string): string {
	const heading = markdown.split(/\r?\n/).find((line) => /^#\s+\S/.test(line));
	return heading ? normalizeText(heading.replace(/^#\s+/, '')) : fallbackTitle;
}

function markdownSummary(markdown: string): string {
	const blocks = markdown.split(/\r?\n\s*\r?\n/);
	const paragraph = blocks
		.map(normalizeText)
		.find((block) => block.length > 0 && !/^(#{1,6}\s|[-*+]\s|\d+[.)]\s|```|>)/.test(block));
	if (!paragraph) return '暂无说明';
	return paragraph.length <= 180 ? paragraph : `${paragraph.slice(0, 179)}…`;
}

export function extractFolderDescription(markdown: string, fallbackTitle: string): FolderDescription {
	const body = markdown.replace(FRONTMATTER, '').trim();
	return {
		title: markdownTitle(body, fallbackTitle),
		summary: markdownSummary(body),
		markdown: body,
		sourcePath: null,
		warning: null,
	};
}

export async function resolveFolderDescription(vault: Pick<ClassificationVault, 'readOptional'>, folderPath: string): Promise<FolderDescription> {
	const fallbackTitle = folderPath.split('/').at(-1) ?? folderPath;
	const warnings: string[] = [];
	for (const fileName of ['README.md', '_索引.md']) {
		const sourcePath = folderPath ? `${folderPath}/${fileName}` : fileName;
		try {
			const markdown = await vault.readOptional(sourcePath);
			if (markdown === null) continue;
			return {
				...extractFolderDescription(markdown, fallbackTitle),
				sourcePath,
				warning: warnings.length > 0 ? warnings.join('；') : null,
			};
		} catch (error) {
			warnings.push(`无法读取 ${sourcePath}：${error instanceof Error ? error.message : String(error)}`);
		}
	}
	return {
		...extractFolderDescription('', fallbackTitle),
		warning: warnings.length > 0 ? warnings.join('；') : null,
	};
}
