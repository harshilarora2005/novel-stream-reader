# Faster chapter management and accurate progress

## Changes
- Replace browser confirmation boxes for chapter maintenance and batch deletion with an in-page confirmation panel that matches the Reading Desk styling.
- Add a clear selection mode: select the current page or all filtered chapters, tap anywhere on a chapter row to select it, and run batch Mark read, Mark unread, or Delete actions from one sticky action bar.
- Make single-chapter read/unread changes update instantly on screen, then save in the background and roll back if saving fails.
- Recalculate book progress from chapter read states after single or batch changes, including when chapters are marked unread or deleted.
- Refresh both the open book and library data after chapter mutations so chapter totals and progress are current when returning to the library.

## Technical details
- Add an authenticated bulk chapter-status action and keep ownership enforced by the existing row policies.
- Use optimistic query-cache updates for read state and derived progress; invalidate book and library queries after the server confirms.
- Keep chapter title editing and action buttons interactive while row-click selection is enabled by ignoring clicks from controls.

## Verification
- Test single and batch read/unread, page/all selection, batch deletion, numbering confirmation, progress reduction after marking unread, and updated library chapter totals.
- Check desktop and phone layouts, interaction conflicts, and build health.
