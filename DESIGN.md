# Monograph: Design Document

Created: Saturday, November 28, 2026, 2:06 PM PST

## 1. Purpose

Monograph is a standalone, standards-first Hugo theme built from scratch for long-form technical, financial, and analytical writing. Most minimalist blog themes trap every element inside a single narrow container and ship monochrome code blocks, cramped prose tables, and layered CSS overrides. Monograph solves those problems with native modern CSS and zero build-time CSS preprocessors.

## 2. Core Design Principles

1. **Pure Standard Modern CSS:** Built on native `@layer`, CSS Grid breakout tracks, `light-dark()`, `clamp()`, `:has()`, and `tabular-nums`. Zero Tailwind, zero Sass, zero external CSS frameworks, and zero `!important` wars.
2. **Reading Measure First, Breakout When Earned:** Body prose stays at an ergonomic `66ch` measure (`~680px`), while wide tables, code blocks, Mermaid diagrams, and wide figures break out symmetrically to `940px` on desktop and collapse cleanly to full viewport width on mobile.
3. **Four First-Class Content Modes:** Long-form serif prose, wide numeric and prose tables, syntax-highlighted code blocks, and KaTeX math paired with Mermaid diagrams.
4. **Honest Light, Dark, and Print Modes:** Follows OS preference automatically via `color-scheme: light dark`, supports an optional manual light/dark toggle without flash of wrong theme, and switches cleanly to high-contrast light ink on US Letter paper in `@media print`.
5. **AI-Native Publishing Out of the Box:** Ships with `llms.txt`, `llms-full.txt`, and clean per-article Markdown twins (`index.md`) alongside RSS and semantic HTML5.

## 3. CSS Cascade Architecture

All styles load through a single explicit layer declaration so overrides stay predictable:

```css
@layer reset, tokens, base, layout, prose, components, syntax, print;
```

* `reset`: Minimal modern box-sizing, smooth scroll, and media defaults.
* `tokens`: Semantic color variables (`light-dark()`), typography scales (`clamp()`), spacing rhythm, and radii.
* `base`: Body typography, links, focus-visible rings, and selection highlights.
* `layout`: 5-track symmetric CSS Grid (`full` → `breakout` → `content`), header, main, and footer chrome.
* `prose`: Headings (`h1`–`h4`), paragraphs, lists, task lists, blockquotes, definition lists, footnotes, and horizontal rules.
* `components`: Tables (wrapping prose cells + unwrapped right-aligned numeric cells), GitHub-style blockquote alerts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`), code blocks with language badges and copy buttons, figures, audio/video frames, `<details>` disclosures, TOC, breadcrumbs, pagination, and citation box.
* `syntax`: Official GitHub Light and GitHub Dark Chroma token palette via `light-dark()`.
* `print`: US Letter `@page`, forced `color-scheme: light`, clean page-break guards, and hidden interactive chrome.

## 4. Layout Grid Geometry

```text
|<-- full (100%) ------------------------------------------------------------>|
| gutter |<-- breakout (max 940px) ---------------------------------->| gutter |
|        | extra |<-- content (max 68ch / ~680px) --------->| extra  |        |
```

* Desktop (`>= 1024px`): Prose stays centered in `content` (`68ch`), while `.table-outer`, `.highlight`, `.mermaid-wrap`, and `figure.is-wide` expand evenly into `breakout` (`min(calc(100vw - 3rem), 940px)`).
* Tablet (`641px–1023px`): Breakout narrows smoothly to viewport width minus `1.5rem` side gutters.
* Mobile (`<= 640px`): Single-column flow with `1.125rem` side gutters, zero horizontal document overflow (`scrollWidth <= innerWidth`), and touch-scrollable overflow containers strictly scoped to wide tables, code blocks, and wide display equations.

## 5. Typography & Color System

* **Editorial Serif (Prose & Display):** `Newsreader` / `Literata` / `Iowan Old Style` / `Georgia` / `ui-serif`.
* **UI Sans (Nav, Metadata, Table Headers, Captions):** `Source Sans 3` / `-apple-system` / `BlinkMacSystemFont` / `system-ui`.
* **Monospace (Code & Numeric Data):** `JetBrains Mono` / `SFMono-Regular` / `ui-monospace`.
* **Light Palette:** Warm paper background `#fafaf7`, primary ink `#1c1b18`, secondary ink `#5c5950`, elevated surface `#f2f0ea`, border hairline `#e2dfd6`, accent `#1d4ed8`.
* **Dark Palette:** Deep charcoal `#141413`, primary ink `#e8e6e0`, secondary ink `#9c988e`, elevated surface `#1e1d1b`, border hairline `#2e2d29`, accent `#79b8ff`.

## 6. Interactive & Progressive Features

Every feature works cleanly without JavaScript; small vanilla scripts progressively enhance only where valuable:

* **Theme Toggle:** Tiny inline `<head>` script prevents FOUC; single button toggles `auto` / `light` / `dark`.
* **Code Copy Button:** Attaches copy buttons to `.highlight` blocks with accessible `aria-label` feedback.
* **KaTeX Math:** Opt-in per post (`math: true`) via Goldmark passthrough (`\(...\)` inline, `$$...$$` display).
* **Mermaid Diagrams:** Loaded only on pages containing `mermaid` code fences, themed to match current light/dark mode.
* **GitHub-Style Alerts:** Native Hugo `render-blockquote.html` renders `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, and `> [!CAUTION]` into accessible semantic callouts.
* **Editorial Slide Decks (`layout: "slides"`):** Any Markdown page setting `layout: "slides"` generates a Monograph cover plate from frontmatter and splits subsequent 16:9 slides on standard horizontal rules (`---`). Desktop browsers show scrollable 16:9 plates with optional full-viewport presentation mode (`P`), keyboard navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`/`Escape`), and exact `13.333in × 7.5in` PDF export via a named `@page monograph-slide` rule that leaves US Letter essay printing untouched.

## 7. Demo Site & Chrome Visual QA Plan

The `exampleSite/` directory is a complete standalone demo blog populated with generic placeholder personas (`Alice Smith`, `example.com`) covering every supported format and media type:

1. **Homepage (`/`):** Hero bio, recent posts list with dates/summaries/reading times, header nav, theme toggle, footer.
2. **Posts Archive (`/posts/`) & Pagination:** Chronological listing with tag pills and pagination controls.
3. **Typography & Long-Form Essay (`/posts/editorial-typography-and-callouts/`):** Headings `h2`–`h4`, drop-free editorial rhythm, blockquotes, all five GitHub alert callouts, footnotes, inline code, links, ordered/unordered/task lists, definition list, `<details>` disclosure, and APA/BibTeX citation box.
4. **Data, Tables & Math (`/posts/tables-and-quantitative-math/`):** Wide 7-column right-aligned numeric financial table with highlighted row, 3-column prose comparison table, narrow lookup table, inline `\(...\)` and display `$$...$$` KaTeX equations including a wide matrix/sum equation to test mobile horizontal overflow.
5. **Code & Diagrams (`/posts/systems-code-and-diagrams/`):** Syntax-highlighted Nix, Go, Bash, YAML, SQL, JSON, and unified diff blocks (including long lines to verify scrollbars and copy buttons), plus Mermaid flowchart and sequence diagram.
6. **Media & Visuals (`/posts/figures-visuals-and-media/`):** Standard figure with caption, wide breakout figure (`#wide`), bordered figure (`#border`), side-by-side 2-up image grid, local SVG chart, HTML5 `<audio>` and `<video>` elements.

### Verification Matrix (Real Google Chrome)

Each route is rendered via headless Google Chrome and visually inspected screenshot-by-screenshot across:

* Desktop Light (`1440×900`, above-the-fold + scrolled component slices + full-page)
* Desktop Dark (`1440×900`, `prefers-color-scheme: dark`)
* Mobile Light (`390×844`, above-the-fold + scrolled slices)
* Mobile Dark (`390×844`, `prefers-color-scheme: dark`)
* Automated DOM layout assertions (zero horizontal body overflow `document.documentElement.scrollWidth <= window.innerWidth`, zero broken images, zero console errors, proper contrast, verified Breakout > Content width on desktop).
