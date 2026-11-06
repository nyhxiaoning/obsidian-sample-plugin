import type { VaultMutationLike } from '../types';

export interface VaultMutationDependencies {
	read(path: string): Promise<string>;
	exists(path: string): Promise<boolean>;
	modify(path: string, data: string): Promise<void>;
	renameWithLinkUpdate(path: string, newPath: string): Promise<void>;
}

/** Bridges ChangeApplier to Obsidian without importing runtime-only APIs. */
export function createObsidianVaultAdapter(deps: VaultMutationDependencies): VaultMutationLike {
	return {
		read: (path) => deps.read(path),
		exists: (path) => deps.exists(path),
		modify: (path, data) => deps.modify(path, data),
		rename: (path, newPath) => deps.renameWithLinkUpdate(path, newPath),
	};
}
