# Reader selection and Marks redesign

## User-facing changes
- Keep the glass bottom navigation visible on Marks and Notes, with the current tab clearly selected and enough bottom space for content.
- Replace the temporary floating selection bubble with a persistent, touch-friendly selection tray. Keep the chosen passage visible until the reader explicitly closes it or marks it, and keep copy/search/definition actions from clearing it.
- Make dictionary lookup dependable and useful: look up an editable word, show meanings and pronunciations when available, and explain no-result/network states in the tray.
- Refresh the Marks page into a compact, searchable reading notebook with clear passage, book/chapter, note, and color hierarchy while preserving its current edit, delete, copy, and download actions.

## Technical approach
- Reuse `TabBar` on the Marks and Notes routes and extend its tab state for active-state styling.
- Store a cloned text range and the passage in reader state; ignore collapsed selection events while the tray is open. Clear deliberately after saving a highlight, closing the tray, or changing chapters.
- Replace the direct first-word-only lookup with an editable lookup field and resilient dictionary response parsing; keep all user actions keyboard- and touch-accessible.
- Use existing semantic tokens, Button/Input components, route metadata, and current authenticated data functions; no schema changes.

## Validation
- Check build logs after edits.
- Verify mobile/desktop reader selection, selection persistence during actions, dictionary results and failure states, and navigation presence on Marks/Notes using the running preview where authentication permits.
