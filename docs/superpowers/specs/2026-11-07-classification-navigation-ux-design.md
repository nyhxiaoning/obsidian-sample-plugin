# Classification navigation UX optimization

## Goal

Make the classification tab easier to use in an Obsidian sidebar by making folder depth explicit, preventing card text overlap, and giving each level enough horizontal space.

## Approved behavior

- Use sequential drill-down navigation: only direct child folders of the current level are shown.
- Keep a breadcrumb for the root and every selected level.
- Add a visible return-to-parent action when a non-root level is selected.
- Folder cards show the folder name and a summary limited to two visual lines with ellipsis.
- Keep the full folder explanation in the detail panel, separate from the card summary.
- Use wider cards with a minimum width of 240px when space allows; use one column in narrow sidebars.
- Allow long paths and filenames to wrap without expanding the card beyond the layout.
- Keep selected-level styling separate from the AI recommendation styling.

## Implementation boundary

Modify only the classification tab rendering helpers and classification CSS. Preserve the existing file picker, upload consent, AI request snapshot, stale-result protection, move preview, and final confirmation behavior.

## Acceptance criteria

- Clicking a level never displays unrelated sibling levels or descendants prematurely.
- The breadcrumb always identifies the current level and can return to any ancestor.
- No folder card exceeds two lines of summary text, and cards in the same row have stable visual height.
- The classification panel remains readable in the current Obsidian right sidebar and in a wider main pane.
- Existing classification tests and the full build continue to pass.
