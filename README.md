# Monograph

Created: Saturday, November 28, 2026, 2:18 PM PST

A standards-first Hugo theme built from scratch for long-form technical essays, wide quantitative tables, syntax-highlighted code blocks, KaTeX math, Mermaid diagrams, US Letter printouts, and AI-agent ingestion.

- **Live Demo:** https://wjkoh.com/hugo-theme-monograph/
- **Production Site:** https://wjkoh.com/
- **Latest Release:** [`v0.3.1`](https://github.com/wjkoh/hugo-theme-monograph/releases/tag/v0.3.1)
- **Design Document:** [DESIGN.md](https://github.com/wjkoh/hugo-theme-monograph/blob/main/DESIGN.md)
- **License:** [MIT](https://github.com/wjkoh/hugo-theme-monograph/blob/main/LICENSE)

## Screenshots

### Editorial Homepage (Desktop Light)

![Monograph desktop homepage in light mode](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/desktop-home-light.png)

### Breakout Quantitative & Prose Tables (Desktop Light)

![Breakout numeric and prose comparison tables with KaTeX math](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/desktop-tables-math-light.png)

### GitHub Dark Syntax Highlighting & Mermaid Diagrams (Desktop Dark)

| Syntax Highlighting & Copy Frame | Dark-Aware Mermaid Architecture & Sequence Diagrams |
|---|---|
| ![Go syntax highlighting in dark mode](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/desktop-code-dark.png) | ![Mermaid flowchart and sequence diagram in dark mode](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/desktop-mermaid-dark.png) |

### Mobile (`390px`) & US Letter Print PDF (Printed from Dark Mode)

| Mobile Light (Homepage) | Mobile Dark (GitHub Alerts) | US Letter Print PDF |
|---|---|---|
| ![Mobile homepage in light mode](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/mobile-light.png) | ![Mobile GitHub-style alert callouts in dark mode](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/mobile-callouts-dark.png) | ![US Letter printed page forced to crisp light paper](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/print-us-letter.png) |

### Native 16:9 Editorial Slide Decks & Pure-Black PDF Export (`layout: "slides"`)

| Desktop Slide Deck Overview | 16:9 Pure-Black Laser Print (`13.333in × 7.5in`) |
|---|---|
| ![Native 16:9 editorial slide deck in light mode](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/desktop-slides-light.png) | ![16:9 pure-black slide PDF export](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/print-slides.png) |

### Plain Audio & Synchronized WebVTT Subtitles (Desktop Light)

![Plain HTML5 audio player and spoken narration with synchronized WebVTT subtitles and clickable transcript](https://raw.githubusercontent.com/wjkoh/hugo-theme-monograph/main/docs/screenshots/desktop-audio-subtitles-light.png)

## Key Features

- **Pure Standard Modern CSS (`@layer`):** Zero Tailwind, zero Sass, zero external CSS frameworks, and zero `!important` cascade battles. Modular layers (`reset`, `tokens`, `base`, `layout`, `prose`, `components`, `syntax`, `print`) bundled via Hugo Pipes.
- **Symmetric 5-Track CSS Grid Breakout:** Narrative prose stays at an ergonomic `690px` reading measure (`~66–72` characters per line in `Literata`, `19.5px` desktop / `18px` mobile) while wide tables, code frames, long KaTeX display equations, Mermaid diagrams, and `#wide` figures automatically expand to `960px` on desktop and collapse cleanly with zero horizontal document overflow on mobile.
- **Readable Numeric and Prose Tables:** Right-aligned numeric columns (`---:`) render in monospace `tabular-nums` without mid-number wrapping, while prose comparison columns wrap naturally with top-aligned labels. Supports green row highlights via `<span class="row-highlight"></span>`.
- **GitHub Light & Dark Syntax Highlighting:** Uses Hugo Chroma (`noClasses = false`) with CSS `light-dark()` colors across all token classes, paired with a language header bar and one-click copy button.
- **Native GitHub Alerts:** Supports `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, and `> [!CAUTION]` via Hugo's built-in `render-blockquote.html` hook.
- **First-Class US Letter Print Stylesheet:** Forces crisp light paper ink even when printing from OS dark mode, wraps long code lines cleanly so nothing clips off paper, repeats table headers across page breaks, auto-expands folded `<details>` disclosures and audio transcripts, and hides screen-only chrome.
- **Native 16:9 Editorial Slide Decks (`layout: "slides"`):** Author presentations in plain Markdown separated by `---` with zero Reveal.js or bundler bloat. Shares the exact executive layout classes (`.slide-panel-ink`, `.slide-steps`, `.slide-grid-2x2`, `.slide-timeline`, `.slide-diagram-frame`, `.slide-kpi-row`, `.slide-svg-*`) and cohesive palettes (`slideTheme: "institutional"` or warm editorial default) with [wjkoh/monograph-ui](https://github.com/wjkoh/monograph-ui), supports full-viewport Present mode (`P`) and keyboard navigation, honors `light-dark()` on screen, and exports exact `13.333in × 7.5in` pure `#000` PDFs via CSS Paged Media named `@page monograph-slide` without affecting US Letter essay printing.
- **Profile + Blog Homepage, Yearly Archive & Privacy Primitives:** Supports responsive portrait heroes (`homeAvatar`), Markdown `content/_index.md` bios, capped `homePostLimit` feeds with `All N posts →` links, year-grouped `/posts/` archives (`archiveLayout = "yearly"`) with instant `/` keyboard filtering, per-article `contentLang` attributes (activating `:lang(ko)` rules), `showTags = false`, and native `.Params.noindex` / `.Params.unlisted` filtering across `<meta name="robots">`, breadcrumbs, `sitemap.xml`, feeds, and `llms*.txt`.
- **Automatic Hugo-Native OG Cards & Native `<dialog>` Lightbox:** Generates warm-paper 1200×630 PNG social cards at build time via `images.Text` (`autoOG = true`, zero external tools) whenever a post lacks a custom `og-image.png`, and pairs figures and Mermaid SVGs with a zero-dependency `<dialog>` click-to-zoom lightbox with focus restoration.
- **Automatic OpenTimestamps Provenance & i18n:** Detects any `*.ots` proof file bundled beside an article, extracts its Bitcoin-anchored `SHA-256` digest directly from the OpenTimestamps v1 binary header at build time, displays a downloadable verification badge inside the citation box (with full 64-character hash on printed paper), and routes UI strings through `i18n/en.toml`.
- **AI-Agent Native Publishing:** Generates raw Markdown twins (`index.md`) beside every HTML article with `<link rel="alternate" type="text/markdown">`, site-wide `/llms.txt` and `/llms-full.txt`, Schema.org `BlogPosting` + `Person` `sameAs` JSON-LD, and AI-fetcher-friendly `robots.txt`.
- **100% Self-Hosted, Zero External CDNs:** KaTeX `0.16.21`, Mermaid `11.12.2`, Latin variable `.woff2` fonts (`Literata`, `Source Sans 3`, `JetBrains Mono`), and the KS X 1001 Korean `.woff2` subset (`Pretendard` v1.3.9 loaded strictly on Hangul `unicode-range`, calibrated for `:lang(ko)` essays at `18.5px` / `1.78` line-height) are vendored locally, verified against [`VENDOR_CHECKSUMS.sha256`](https://github.com/wjkoh/hugo-theme-monograph/blob/main/VENDOR_CHECKSUMS.sha256), and served via Hugo Pipes with `sha384` Subresource Integrity (`integrity="sha384-..."`).
- **Monograph Design Family:** Paired with [wjkoh/monograph-ui](https://github.com/wjkoh/monograph-ui) for standalone web dashboards, operator consoles, and single-file offline `file://` HTML decks using identical SHA-256-verified fonts, slide primitives, `:lang(ko)` typography rules, and pure `#000000` monochrome laser printouts.
- **Opt-In Math & Diagrams:** KaTeX loads only on pages setting `math: true` (using `\(...\)` inline and `$$...$$` display so currency `$100` never collides), and Mermaid loads only on pages containing `mermaid` fences.

## Quick Start

### Try the Built-In Demo Site Locally

```bash
git clone https://github.com/wjkoh/hugo-theme-monograph.git
cd hugo-theme-monograph
hugo server --source exampleSite --themesDir ../.. --theme hugo-theme-monograph -D
```

Or with Nix + `go-task`:

```bash
direnv allow
task dev
```

### Use in Your Own Hugo Site

Install Monograph as a **Hugo Module** (recommended):

```bash
hugo mod init github.com/yourname/your-site
hugo mod get github.com/wjkoh/hugo-theme-monograph@v0.3.1
```

```toml
[module]
  [[module.imports]]
    path = "github.com/wjkoh/hugo-theme-monograph"
```

Or add it as a Git submodule:

```bash
git submodule add https://github.com/wjkoh/hugo-theme-monograph.git themes/hugo-theme-monograph
```

Then configure `hugo.toml`:

```toml
theme = "hugo-theme-monograph"
enableRobotsTXT = true

[outputs]
  home = ["HTML", "RSS", "LLMSTXT", "LLMSFULL"]
  page = ["HTML", "Markdown"]

[outputFormats]
  [outputFormats.LLMSTXT]
    baseName = "llms"
    isPlainText = true
    mediaType = "text/plain"
  [outputFormats.LLMSFULL]
    baseName = "llms-full"
    isPlainText = true
    mediaType = "text/plain"
  [outputFormats.Markdown]
    baseName = "index"
    isPlainText = true
    mediaType = "text/markdown"

[markup]
  [markup.highlight]
    noClasses = false
  [markup.goldmark]
    [markup.goldmark.parser]
      wrapStandAloneImageWithinParagraph = false
    [markup.goldmark.renderer]
      unsafe = true
    [markup.goldmark.extensions.passthrough]
      enable = true
      [markup.goldmark.extensions.passthrough.delimiters]
        block = [['\[', '\]'], ['$$', '$$']]
        inline = [['\(', '\)']]
```

See [`exampleSite/hugo.toml`](https://github.com/wjkoh/hugo-theme-monograph/blob/main/exampleSite/hugo.toml) for the complete reference configuration.

### Extension Hooks

Override any of these empty partials in your site's `layouts/partials/` directory without forking theme templates:

- `extend_head.html` — custom `<head>` tags, `noindex` rules, or analytics
- `extend_article_footer.html` — per-article footer widgets or comments
- `extend_footer.html` — extra site footer links or notices

## Figure & Image Fragments

Monograph's `render-image.html` supports URL fragments directly in standard Markdown image links:

- `![Caption](figure.svg#border)` — adds a crisp hairline frame and soft shadow inside the prose column.
- `![Caption](chart.svg#wide)` — expands the figure into the `960px` desktop breakout column.
- `![Caption](chart.svg#wide-border)` — combines breakout width and border framing.

## Audio & Synchronized WebVTT Subtitles

Use the built-in `audio` shortcode for plain audio playback or spoken-word audio paired with a `.vtt` WebVTT subtitle file (including live subtitle display, `CC` toggle, clickable seekable transcript, and automatic transcript expansion on printed US Letter paper):

```markdown
{{< audio src="clip.wav" title="Plain Audio" caption="Short audio sample." >}}

{{< audio src="narration.mp3" captions="narration.vtt" lang="en" label="English" title="Spoken Excerpt" caption="Audio paired with synchronized WebVTT subtitles." >}}
```

## Testing & Visual QA

Monograph ships with a zero-dependency two-tier test suite that runs locally and on every push/PR in GitHub Actions:

```bash
# Run both Tier 1 static tests and Tier 2 real-Chrome E2E tests
task test

# Tier 1 only: strict HTML5, materialized CSS, RSS 2.0/sitemap XML, WebVTT,
# SHA-256 vendor manifest, 3-matrix builds, link integrity, and JSON-LD validation
task test:static

# Tier 2 only: headless Google Chrome CDP layout, CSSOM + font materialization,
# 69 CPL readability floors, hover contrast, synced audio subtitles, and 10-route print PDFs
task test:e2e

# Tier 2 + save desktop, mobile, dark, and print QA artifacts into qa-screenshots/
task test:visual

# Generate US Letter print PDFs for every page and template (including dark-mode print)
# and rasterize every PDF page to PNG under qa-screenshots/print/ for visual review
task test:print
```
