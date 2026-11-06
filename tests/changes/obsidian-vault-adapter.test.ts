import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createObsidianVaultAdapter } from '../../src/changes/obsidian-vault-adapter';

void test('delegates moves to the link-aware rename dependency', async () => {
	const renamed: Array<[string, string]> = [];
	const adapter = createObsidianVaultAdapter({
		read: async () => 'content',
		exists: async () => false,
		modify: async () => undefined,
		renameWithLinkUpdate: async (path, newPath) => { renamed.push([path, newPath]); },
	});

	await adapter.rename('Inbox/note.md', 'kb/体系/分类/目录/note.md');
	assert.deepEqual(renamed, [['Inbox/note.md', 'kb/体系/分类/目录/note.md']]);
});
