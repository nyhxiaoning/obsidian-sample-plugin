import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractFolderDescription, resolveFolderDescription } from '../../src/classification/folder-description';

void describe('folder descriptions', () => {
	void it('removes frontmatter and derives the first useful paragraph', () => {
		const result = extractFolderDescription('---\ntitle: 资产\n---\n# 资产\n\n已理解、已验证并可复用的知识。\n\n## 规则\n后文。', '资产');
		assert.equal(result.title, '资产');
		assert.equal(result.summary, '已理解、已验证并可复用的知识。');
		assert.match(result.markdown, /## 规则/);
	});

	void it('prefers README and falls back to _索引 then the folder name', async () => {
		const files = new Map([['kb/资产/README.md', '# 资产\n\nREADME 说明。'], ['kb/资产/_索引.md', '# 索引\n\n索引说明。']]);
		const vault = { readOptional: async (path: string) => files.get(path) ?? null };
		assert.equal((await resolveFolderDescription(vault, 'kb/资产')).summary, 'README 说明。');
		files.delete('kb/资产/README.md');
		assert.equal((await resolveFolderDescription(vault, 'kb/资产')).summary, '索引说明。');
		files.clear();
		assert.equal((await resolveFolderDescription(vault, 'kb/资产')).summary, '暂无说明');
	});

	void it('continues after an unreadable README and reports a warning', async () => {
		const result = await resolveFolderDescription({
			readOptional: async (path: string) => {
				if (path.endsWith('README.md')) throw new Error('permission denied');
				return '# 索引\n\n备用说明。';
			},
		}, 'kb/资产');
		assert.equal(result.summary, '备用说明。');
		assert.match(result.warning ?? '', /README\.md/);
	});
});
