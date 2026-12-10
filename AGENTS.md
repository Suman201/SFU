# Agent Notes

## Frontend Color Theme

- Use the user-selected Graphite–Teal frontend theme: light canvas `#F2F5F6`, white surfaces, graphite text `#203438`, and teal actions `#0B7973`.
- Dark mode uses canvas `#142125`, surfaces `#1E3035`, text `#EFF6F5`, and teal actions `#78C9BF`. Keep coral and amber for live and attention states, and red for errors. Use shared theme tokens for controls and discovery cards.
- Frontend UI should feel premium, compact, and product-like in both light and dark mode; avoid one-note palettes, oversized decorative blobs/orbs, and generic gradient-only sections.
- Prefer existing theme variables and add page-local aliases only when a feature needs the product palette without disturbing unrelated surfaces.

## Frontend Table UI

- All frontend data tables should use the shared admin table pattern from `apps/frontend/src/styles.scss`.
- Prefer the `data-table-shell`, `data-table-toolbar`, `data-table-filters`, `data-table-wrap`, `data-table`, `data-pill`, `table-action`, and `table-avatar` classes instead of page-specific table styling.
- Tables should match the clean workspace style: compact toolbar with view/actions, filter chips above the grid, light row and column dividers, small status pills, compact action buttons, checkbox selection column when useful, and footer row counts for longer lists.
- For rows with several secondary actions, prefer a compact three-dot row menu using `table-menu-button`, `row-menu-cell`, and `table-row-menu`.

## Cost-aware Classroom Development

- Follow [Cost-aware development rules](docs/cost-aware-development.md) for classroom media, recording, STUN/TURN, infrastructure and cost estimates.
- Prefer shared web/desktop components, simple classroom modes, adaptive quality and delivery of only the video feeds needed by each participant.
- Preserve audio clarity, readable teaching content, existing permissions, enrollment checks, reconnect behavior and recording recovery.
- Keep authenticated TURN fallback available. Include Coturn resource use and actual relay paths in cost and capacity estimates.
- Prefer one combined recording with explicit retention and on-demand playback; never silently delete existing content to meet a cost target.
- Treat hosting budgets and theoretical savings as estimates. Verify materially affected flows against the real backend and measure media/resource use before making capacity claims.
- Run UI verification headlessly and provide actual screenshots. Do not open the development app or a visible browser unless the user explicitly requests it.
