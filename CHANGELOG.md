# ToolIndex Changelog

Notable platform updates and improvements to ToolIndex. Structured entries live in [`data/changelog.json`](data/changelog.json) and appear automatically in the [ToolIndex Feed](https://toolindex.org/feed/).

## 2026-12-24

### Improved · Platform — Public ToolIndex changelog & instant automatic review moderation
ToolIndex now publishes its own platform changelog in the repository (`CHANGELOG.md` and `data/changelog.json`) and surfaces updates directly in the Feed. Member reviews now publish immediately once they pass automatic link, spam and profanity checks, while Comments stay open under every listing with no minimum length requirement.

### New · [PR #479](https://github.com/OpenRootdev/toolindex/pull/479) — Per-listing changelogs, maker comments & terminal vs. code blocks
Makers can now publish changelog updates on their listing pages or through GitHub PRs, with every update appearing in the Feed. Listing owners can comment directly under their own tools with a `Maker` badge, and install blocks visually separate dark `$ Terminal` snippets from `</> Code` snippets with a compact inline copy icon.

### Improved · OpenAEO — Server-side filtered Browse, Markdown negotiation & clean agent scraping
Filtering by type, category, time window and sort order now renders directly in server-side HTML and dynamic Markdown (`/index.md` and `Accept: text/markdown`), cutting agent scrape payloads by over 95%. Added RFC 8288 discovery headers, `dateModified` structured data, cleaner logo-less listing cards and new-tab external source links.

## 2026-12-23

### New · CLI v0.3.0 — Token-efficient agent discovery API, MCP search tools & CLI v0.3.0
Shipped compact JSON and TSV discovery endpoints (`/api/public/facets` and `/api/public/tools`), new MCP `list_facets`, `search_tools` and `get_tool` tools, and `toolindex@0.3.0` on npm so AI agents can search, filter and inspect tools with minimal token overhead.

### Improved · Workspace — Slide-down toast alerts, direct listing editing & developer social links
Added global slide-down toast notifications for profile saves and errors, a direct My Listings workspace on Your Account with inline customization and preview, plus X, GitHub and LinkedIn links on creator profiles.

### New · Community — Activity-bumped Feed threads, daily tool drops & Top Devs on Browse
Daily new listings now group cleanly by day with tool logos in the Feed, while new comments and reviews bump discussions back to the top. Added a sticky Feed sidebar, Top Devs on Browse, and `Last reviewed ?` safety tooltips on every listing.

## 2026-12-17

### New · Directory — Awarded tools Hall of Fame, inline media lightbox & submission preview
Launched the criteria-earned Awarded tools leaderboard (`/awarded/`), inline full-size media lightbox and carousel layout choices, live pre-publish submission previews, and the crisp ledger-dot editorial refresh.
