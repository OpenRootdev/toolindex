# Accessibility

ToolIndex aims to make discovering, evaluating and submitting developer and AI agent tools comfortable for everyone, including people with low vision, color-vision deficiency, reading fatigue or keyboard-only workflows.

## Built-in Accessibility Controls on ToolIndex

Open the **Accessibility** button in the top navigation bar (or press `Alt+A` from any page on `https://toolindex.org`) to turn on optional display and navigation modes. Settings save in your browser (`localStorage`) and work with or without an account.

- **Contrast presets:** Switch between Default, High Contrast Light and High Contrast Dark (targeting WCAG 2.1 AAA readability for text, borders, code blocks and focus indicators).
- **Colorblind-safe palettes:** Choose Red-Green safe (Protanopia / Deuteranopia) or Blue-Yellow safe (Tritanopia) palettes paired with text and symbol markers so status never relies on color alone.
- **Layout-safe text scaling:** Scale typography to `100%`, `115%`, `130%` or `150%` with fluid containers so headers, search controls and listing cards expand without clipping or overlap.
- **Simplified readable view:** Remove dotted and blueprint card textures, expand truncated card summaries, widen line spacing and show listing review disclosures inline instead of hover tooltips.
- **Keyboard navigation mode:** Show prominent high-contrast focus outlines across all interactive controls, press `Escape` to close modals, previews, lightboxes or tooltips, and optionally enable 2D navigation (`I`/`J`/`K`/`L` or Arrow keys for Up/Left/Down/Right across all pages, `Enter` to open, `P` for inline preview, `/` to search, `?` for shortcuts). Single-character keys can be turned off separately for screen-reader compatibility.

## Standards and Design Practices

- Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`) and a **Skip to content** link at the top of every page.
- Visible `:focus-visible` outlines and keyboard-accessible controls across menus, dialogs, carousels and review forms.
- Plain Markdown (`/index.md`, `/tools/<id>/index.md`), structured APIs and CLI (`npx toolindex`) alternatives for text-only or assistive workflows.
- Respects system `prefers-reduced-motion` preferences and disables animated badge rotation in Simplified view.

## Known Limitations

- Third-party screenshots, demo GIFs and logos supplied by external tool authors may vary in contrast or rely on author-provided `alt` text.
- Some optional community cosmetic frames use decorative pixel artwork; enabling **Simplified readable view** removes decorative overlays across listings and profiles.

## Reporting an Accessibility Issue

If you run into a barrier on `https://toolindex.org` or in the CLI, please let us know:

1. Open an issue at [GitHub Issues](https://github.com/OpenRootdev/toolindex/issues) with the page URL, assistive technology or browser, and what blocked you.
2. Email [hello@toolindex.org](mailto:hello@toolindex.org) if you prefer not to use GitHub.
