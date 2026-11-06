# Hierarchical classification and AI filing design

## Goal

Add a classification workspace to the existing Obsidian knowledge-base assistant. It must let users browse a three-level hierarchy, read the explanation for every folder, choose a completed Markdown note, ask the configured AI provider for the best existing third-level destination, preview the move, and explicitly confirm it.

The three levels are:

1. System, such as `01-个人成长系统`, `02-个人第二大脑`, or `03-价值写作系统`.
2. Category inside that system, such as `02-资产`.
3. Concrete destination folder, such as `技术知识`.

The configured knowledge-base root is the container and does not count as one of the three levels.

## Scope

### Included

- Browse exactly the first three folder levels below the configured knowledge-base root.
- Show folder explanations sourced from Vault Markdown documents.
- Default file selection to the active Markdown note and allow searching for another note.
- Reuse the currently selected custom API or tested local CLI AI provider.
- Restrict AI recommendations to existing third-level folders.
- Show the recommendation, explanation, and source-to-target path preview.
- Require a separate final confirmation before moving a file.
- Refresh the classification model when relevant Vault content changes.

### Excluded

- Creating, renaming, or deleting classification folders.
- Letting AI invent a new category.
- Automatically moving files after analysis.
- Classifying `README.md` or `_索引.md` as ordinary notes.
- Changing the existing rule editor, daily backfill, or daily planner behavior.

## User interface

Add **分类导航** as the first tab in the existing knowledge-base assistant. Keep the current overview, rules, AI organize, and daily backfill tabs.

The classification tab uses a breadcrumb-and-card drill-down layout:

- A breadcrumb shows the current path: `体系 › 分类 › 具体文件夹`.
- The current level appears as cards containing the folder name and explanation summary.
- Selecting a card advances one level.
- Selecting a breadcrumb returns to that level.
- The selected folder at any level shows its full explanation, Vault-relative path, and an action to reveal it in the file explorer; only a third-level folder can be an AI destination.
- The file area defaults to the active Markdown file and provides a searchable picker for another Markdown file.
- The AI result highlights and navigates to the recommended third-level card.

The AI workflow is presented as distinct stages:

1. Select a file.
2. Prepare and inspect the upload preview.
3. Confirm that the selected note and taxonomy may be sent to the configured provider.
4. Run classification.
5. Review the recommended path and rationale.
6. Preview `source path → destination path`.
7. Confirm the move.

## Architecture

### Classification tree service

`classification-tree-service.ts` owns scanning, normalization, caching, and invalidation. It exposes a read-only tree shared by the interface and AI classification logic so that displayed destinations and allowed AI destinations cannot diverge.

The service scans folders up to three levels below the configured root. Only folders at depth three are valid AI destinations. Shallower branches remain visible but cannot be selected as final recommendations.

The service keeps an in-memory cache. It invalidates and rebuilds the cache when:

- the configured knowledge-base root changes;
- a folder in the first three levels is created, renamed, or deleted;
- a relevant `README.md` or `_索引.md` is created, changed, renamed, or deleted.

Vault listeners must be registered through the plugin cleanup lifecycle.

### Folder description reader

`folder-description.ts` resolves each node's explanation in this order:

1. `<folder>/README.md`
2. `<folder>/_索引.md`
3. Folder name fallback

The reader preserves the full Markdown explanation for the detail view and derives a short plain-text summary for cards. Frontmatter is ignored for summary extraction. A missing or unreadable description must not prevent navigation.

### Classification AI request

`classification-prompt.ts` builds a constrained request containing:

- the selected file path and content;
- every valid third-level Vault-relative destination;
- the path and explanation of each destination;
- the high-level guidance from the referenced classification document and active rules when available;
- a strict response schema containing one destination path and a rationale.

The prompt states that the provider may select only one supplied destination and may not create a folder or perform a file operation.

The response parser verifies that the returned path exactly matches a current third-level candidate. It rejects invented, normalized-to-a-different-path, shallow, absolute, or root-escaping paths.

### Classification tab

`classification-tab.ts` owns breadcrumb/card navigation, file selection, upload preview and consent, pending state, the recommendation display, and the move confirmation flow. It does not scan directories or mutate files directly.

### Confirmed file move

The existing preview and change-application infrastructure remains the safety boundary. Classification produces a move plan that preserves the source filename and targets the recommended third-level folder.

The final mutation should use Obsidian's file-management API so link updates follow Obsidian's configured behavior. The operation must still enforce the existing stale-source snapshot check and path safety checks.

## Data flow

1. The tab requests the current cached classification tree.
2. The user browses the same tree used to construct the AI candidate list.
3. The file picker selects the active note by default or another searchable Markdown note.
4. The plugin prepares an upload preview containing the note and taxonomy descriptions.
5. Explicit upload consent enables the AI action.
6. The configured AI provider returns one constrained recommendation.
7. Local validation checks the recommendation against the current tree revision.
8. The tab navigates to and highlights the recommendation and shows its rationale.
9. The user requests a move preview.
10. The plugin computes the destination using the original filename.
11. The user confirms the preview.
12. The change applier rechecks the source snapshot, destination, collision state, root boundary, and current taxonomy revision before moving.

If the source already belongs to the recommended folder, the flow ends with an “already correctly classified” result and does not offer a move.

## Safety and privacy

- Browsing and reading descriptions are local-only operations.
- No Vault content is sent until the upload preview has been inspected and consent is enabled.
- Local CLI providers remain subject to the existing detection and test requirement.
- AI output is advisory and cannot mutate the Vault.
- Only an exact existing third-level path is accepted.
- The destination must remain within the configured knowledge-base root.
- The source filename is preserved.
- Existing target files are never overwritten.
- Classification folders are never created automatically.
- Files are never deleted.
- A taxonomy change after analysis makes the recommendation stale and requires a new analysis.

## Error handling

- Missing root: show a settings-oriented error and no candidates.
- Fewer than three folder levels: show available navigation, but expose no invalid final destination.
- Missing description: show `暂无说明` and continue.
- Unreadable description: fall back to the directory name and show a non-blocking warning.
- No active note: leave selection empty and invite the user to search.
- Unconfigured or untested provider: link the user to plugin settings and make no request.
- Invalid AI response: show a clear validation error and do not render a move action.
- Changed taxonomy or source: mark the preview stale and require re-analysis.
- Destination collision: keep the source untouched and report the conflicting path.
- Move failure: keep the source in place and surface the Obsidian error.

## Testing

Unit tests cover:

- three-level scanning, stable ordering, and depth truncation;
- `README.md` over `_索引.md` precedence;
- frontmatter removal and summary extraction;
- missing and unreadable description fallbacks;
- cache reuse and invalidation on relevant Vault events;
- AI prompts containing only current valid third-level candidates;
- rejection of invented, shallow, absolute, and root-escaping paths;
- already-correct destinations;
- stale source and stale taxonomy rejection;
- target collision handling;
- the separation of upload consent, recommendation, preview, and final move confirmation.

Integration verification includes the TypeScript build, all existing tests, ESLint, and a manual Obsidian pass for narrow sidebars, breadcrumb navigation, searchable file selection, local provider selection, and confirmed moves.

## Acceptance criteria

- A user can browse the three systems, their categories, and their concrete third-level folders without leaving the plugin panel.
- Every visible classification folder shows a summary and offers its full local explanation.
- The active Markdown note is preselected, and another note can be found by search.
- AI can recommend only an existing third-level folder and explains why.
- The recommended folder is visibly highlighted and reachable through the breadcrumb path.
- The plugin shows the exact source and destination paths before any move.
- Moving requires a distinct final confirmation and never overwrites a file.
- Changes to folder structure or description documents appear without restarting Obsidian.
- Existing plugin features and tests continue to work.
