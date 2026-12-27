<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Treat `books.progress` as the percentage of chapters marked read; chapter read/delete actions must recalculate it and refresh library data so all surfaces stay consistent.
- Capture reader text selection after pointer, touch, or keyboard gestures finish; avoid continuous selection polling so native selection handles remain usable.
- Proxy public dictionary lookups through a validated server function because browser cross-origin requests to the dictionary are blocked.
- Resolve resume chapter and position together using the newest device/remote timestamp; keep paragraph-based tracking and seed it before enabling saves to avoid overwriting restored positions.
- Save reading positions through the authenticated raw reading-position route with keepalive and timestamp ordering; RPC calls can be terminated when a mobile app backgrounds.
- Keep the native Marginal companion in `expo/` with Expo Router so phone-native screens and backend operations stay separate from the TanStack web app.
