# Classification navigation UX optimization

## Goal

Make the classification tab easier to learn and use by presenting the classification root and its three first-level systems as explicit entry points, keeping README guidance readable without overwhelming the panel, and making the current-file AI action obvious.

## Approved behavior

### Fixed first-level tabs

- Show four fixed tabs in this order: `默认选择`, `01-个人成长系统`, `02-个人第二大脑`, and `03-价值写作系统`.
- The initial view selects `默认选择` and shows the Vault root `README.md` so the user can learn the overall system first.
- Selecting a first-level tab shows that folder's README and only its direct child folders. The selected tab remains active while drilling down through the breadcrumb.
- Selecting `默认选择` or the root breadcrumb returns to the Vault root `README.md` and clears the first-level folder selection.
- If a configured first-level folder is absent, keep its tab visible but disabled; `默认选择` remains available.

### README guidance

- Root and folder README guidance is displayed in an expandable disclosure section.
- README sections are expanded by default when entering the root or a first-level folder.
- The user can collapse or expand the section at any time.
- When collapsed, only the current folder title and a short expand affordance remain visible; the README body is hidden.
- The default tab reads `README.md` from the Vault root on each render so the latest saved content is shown. System tabs preserve the existing README → `_索引.md` → folder-name fallback resolution.

### Drill-down and cards

- Only direct child folders of the current level are shown.
- Keep a breadcrumb for the root and every selected level, with a visible return-to-parent action below the root.
- Folder cards show the folder name and a summary limited to two visual lines with ellipsis.
- Use wider cards with a minimum width of 240px when space allows; use one column in narrow sidebars.
- Allow long paths and filenames to wrap without expanding the card beyond the layout.
- Keep selected-level styling separate from AI recommendation styling.

### Current-file AI action

- Keep the selected Markdown file visible in the file panel.
- Put a primary `AI 分析当前分类` button below the selected file path.
- Preserve the existing prepare-preview and explicit upload-confirmation flow before sending content to the AI provider.
- Show the recommendation, rationale, target path, move preview, and final confirmation using the existing safe workflow.
- Changing the first-level tab or selecting a different file clears stale recommendation state but does not clear the selected file when only the tab changes.
- Completing AI analysis does not change the browsing tab; it only highlights the recommended destination.

## Implementation boundary

Modify the classification tab state/rendering helpers, classification CSS, localized copy, and focused tests. Preserve the existing file picker, upload consent, AI request snapshot, stale-result protection, move preview, and final confirmation behavior. Do not add dependencies or network behavior.

## Acceptance criteria

- On first open, `默认选择` is active and the Vault root `README.md` is visible and expanded.
- Clicking each first-level tab shows that folder's README and only its direct children.
- The README disclosure can be collapsed and expanded; collapsed state hides the body while retaining the title.
- The breadcrumb returns to the root and to any ancestor without showing unrelated siblings or descendants.
- No folder card exceeds two lines of summary text, and cards in the same row have stable visual height.
- The selected-file panel has an `AI 分析当前分类` action and existing upload confirmation remains required.
- Existing classification tests and the full build continue to pass.
