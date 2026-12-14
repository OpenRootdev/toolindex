# Listed in ToolIndex: badge program and emerald rewards

The program rewards contributors for making reusable tools easier to discover. There is no payment and no requirement to use Harneloop. Existing **14-day** boosts granted before **2026-12-16** UTC finish their remaining window; new badge verifications from **2026-12-16** UTC onward award **30** emeralds once per listing instead of an automatic boost.

1. Get your listing approved.
2. Copy the badge snippet from its directory detail page and place it within the first **30 lines** of the source repository's default-branch README.
3. Keep the image linked to your exact listing. The next verification run grants one **14-day period**, beginning at the first successful check in UTC.

Example:

```md
[![Listed in ToolIndex](https://toolindex.org/badges/your-slug.svg)](https://toolindex.org/tools/your-slug/)
```

Exact Markdown or an equivalent linked HTML image is supported. The image alt text must be “Listed in ToolIndex”. Examples inside code fences or HTML comments do not qualify.

Previously issued `https://toolindex.org/#your-slug` backlinks still qualify and navigate to the corresponding page. Use the real page URL for new badges.

Browsing defaults to a fresh random order. Visitors can also choose Popular (counted tool-page visits) or Recent (first publication date). Active grants retain the **Community boost** label and expiry on the detail page, but do not override the selected sort order. Search and category filters still apply. Review status and quality claims remain independent.

The daily trusted-main workflow reads only public GitHub README metadata. It records the initial grant, expiry, latest badge presence and check time in `data/boosts.json`. It does not run code from a harness repo. Removing the badge stops the boost after the next check. Putting it back can restore only the remaining original period. Expired grants never renew automatically. Duplicate submissions, slug changes or repository transfers do not entitle the same harness to a second initial reward; maintainers review identity.

If GitHub is temporarily unavailable, no new boost is awarded. Existing checked badges remain eligible for at most 48 hours without a fresh check and never past their original expiry. Both the static build and browser recheck timestamps. Maintainer approval is needed for receipts; changing a JSON field in a submission cannot award a boost.

The badge can stay after expiry. A new policy would be discussed publicly; there is no hidden recurring promotion or paid ranking.

Badges issued before the Kaelux Labs migration at `https://toolindex.org/` still qualify. Migration does not restart the original 14-day window. Update both the image and backlink to the new canonical address when convenient.

ToolIndex includes any tool AI agents can use: skills, MCP servers, CLIs, APIs, libraries, plugins, workflows and harnesses. Hosted and commercial tools are welcome when access, pricing, authentication and terms are clear. Every listing links directly to its source repository or official documentation.

## Listings submitted through the site

Tools published from a ToolIndex account claim the boost themselves, from **Your account → Your submissions → Badge boost**:

1. Copy the badge (Markdown or HTML) shown there. It must link to your listing page, with the alt text “Listed in ToolIndex”.
2. Put it on a page of your own: your tool's site (the same domain as its source link, subdomains included), your profile website, or the tool's repository README. On GitHub the README file itself is read.
3. Enter that page's address and press **Check badge**. The first successful check starts one **14-day** boost.

ToolIndex then checks the page once a day while the boost runs. If the badge is gone, the boost stops at that check; putting it back restores only the time left. If the page cannot be read, the boost stays for at most 48 hours after the last good check. A boost never renews, and each listing gets one, whichever way it was claimed. Withdrawing the listing, or changing its source so the page no longer belongs to it, ends the boost.

The check reads the page's HTML as served, over HTTPS, and runs nothing on it. Badges added only by JavaScript are not seen, nor are badges inside comments, scripts or code examples. Only the result (found or not, and when) is stored, never the page.

A logo or custom image is optional. Supply its source and alt text if available; otherwise the listing uses neutral initials. Choose a tool type and explain installation or service access. Non-GitHub sources are accepted. Repository listings are checked from their GitHub README; site listings from the page their owner names (see above).

## Submission prerequisite and emerald switch from 2026-12-16

Starting **2026-12-16** UTC, every new submission (through the website, MCP, CLI or GitHub PR) requires one of two prerequisites:

- Star https://github.com/OpenRootdev/toolindex on GitHub (using your linked GitHub account on the site, or the PR author or repository owner account on GitHub).
- Place the `Listed in ToolIndex` badge on your tool's README or website using `https://toolindex.org/badges/toolindex.svg` linking to `https://toolindex.org/`, or your listing's slug badge.

From **2026-12-16** UTC onward, verifying a published listing's badge no longer activates an automatic 14-day boost. Existing 14-day boosts granted before **2026-12-16** UTC stay active until they expire. New badge verifications award **30** emeralds once per listing — halfway to a **7**-day Workshop boost (**60** emeralds minimum).
