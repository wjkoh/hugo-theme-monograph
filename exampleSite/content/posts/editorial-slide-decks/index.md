---
title: "Monograph Slides: Pure-CSS 16:9 Editorial Decks"
date: 2026-12-20T12:00:00-08:00
author: "Alice Smith"
summary: "Write crisp 16:9 presentations in plain Markdown separated by horizontal rules, with keyboard navigation, dark mode, and laser-ready PDF export."
layout: "slides"
kicker: "MONOGRAPH  |  SLIDE DECK FORMAT"
tags: ["slides", "typography", "css", "print"]
math: true
coverCards:
  - kicker: "01  |  PURE STANDARDS"
    title: "Zero Deck Frameworks"
    body: "No Reveal.js, no Marp build step, and no bundler. Standard Markdown horizontal rules split slides natively inside Hugo."
  - kicker: "02  |  SCREEN AND DARK MODE"
    title: "16:9 Plates with Present Mode"
    body: "Browse slides as scrollable editorial plates or press P for full-viewport presentation mode with keyboard navigation."
  - kicker: "03  |  PRINT FIRST"
    title: "Named @page PDF Export"
    body: "CSS Paged Media switches slide decks automatically to 13.333in by 7.5in landscape PDF with pure black text on white paper."
---

<div class="slide-kicker">01  |  DESIGN ARCHITECTURE</div>

## One Design System for Essays and Presentations

Most teams maintain one typographic system for writing and a completely different slide tool for meetings. Monograph Slides unifies both inside one stylesheet.

<div class="slide-cards">
  <div class="slide-card">
    <h3>Shared Tokens</h3>
    <p>Warm stone surfaces, hairline borders, Literata headings, Source Sans 3 body text, and JetBrains Mono labels stay identical across articles and decks.</p>
  </div>
  <div class="slide-card">
    <h3>Markdown-Native</h3>
    <p>Author slides in plain Markdown separated by <code>---</code>. Every deck automatically publishes an AI-readable <code>index.md</code> twin.</p>
  </div>
  <div class="slide-card">
    <h3>Honest Dark Mode</h3>
    <p>Screen presentation inherits <code>light-dark()</code> tokens automatically while printing switches back to pure <code>#000000</code> ink on crisp paper.</p>
  </div>
</div>

<div class="slide-callout"><strong>Progressive Enhancement:</strong> With JavaScript disabled, every slide remains readable as a vertical stack of 16:9 plates and still exports cleanly to PDF.</div>

---

<div class="slide-statement">
<div class="slide-kicker">02  |  CORE THESIS</div>

## Presentation slides should feel like a published monograph, not a cluttered dashboard.

Container-query typography locks every line break to the 16:9 frame across laptops, 4K screens, and printed paper.

<div class="slide-stat-row">
  <div>
    <div class="slide-stat-value">0 KB</div>
    <div class="slide-stat-label">External Deck Frameworks</div>
  </div>
  <div>
    <div class="slide-stat-value">16:9</div>
    <div class="slide-stat-label">Container-Locked Scaling</div>
  </div>
  <div>
    <div class="slide-stat-value">#000</div>
    <div class="slide-stat-label">Laser-Safe Print Ink</div>
  </div>
</div>
</div>

---

<div class="slide-kicker">03  |  QUANTITATIVE DATA AND EQUATIONS</div>

## Native Tables and Display Equations Fit Cleanly

Monograph Slides inherits right-aligned `tabular-nums` tables and optional math rendering directly from the core stylesheet.

| Pipeline Stage | Median Latency | P99 Latency | Memory Ceiling |
| :--- | ---: | ---: | ---: |
| Markdown parse | 1.4 ms | 3.1 ms | 8 MB |
| CSS cascade & layout | 6.2 ms | 11.8 ms | 19 MB |
| Headless PDF raster | 142.0 ms | 218.5 ms | 64 MB |

$$
\text{Throughput} = \frac{N_{\text{slides}}}{t_{\text{parse}} + t_{\text{layout}} + t_{\text{raster}}}
$$

> [!NOTE]
> Numeric columns align on decimal points automatically via `font-variant-numeric: tabular-nums`.

---

<div class="slide-kicker">04  |  SYSTEMS CODE AND TWO-COLUMN LAYOUTS</div>

## Minimal Frontmatter Activates Slide Mode

<div class="slide-cols">
<div>

```yaml
---
title: "Quarterly Architecture Review"
date: 2026-12-20
layout: "slides"
kicker: "ENGINEERING  |  Q4"
summary: "Core latency and storage milestones."
---

## First Content Slide

Write standard Markdown bullets, tables, or code.

---

## Second Content Slide
```

</div>
<div>

### Key Controls

- **Overview mode:** Scroll all slides vertically on desktop or mobile with zero horizontal overflow.
- **Present mode:** Click `Present` or press `P` to center one 16:9 slide full-screen.
- **Keyboard navigation:** Use `ArrowLeft`, `ArrowRight`, `Home`, `End`, and `Escape`.
- **PDF export:** Click `Print PDF` or run headless Chrome `--print-to-pdf` for exact 16:9 pages.

</div>
</div>

---

<div class="slide-kicker">05  |  PRINT DISCIPLINE</div>

## Laser-Ready 16:9 PDF Without Touching Essay Print

Regular Monograph essays continue printing on US Letter paper via `@page { size: letter; }`. Slide decks declare a CSS Paged Media named page so both formats coexist cleanly in one bundle.

```css
@page monograph-slide {
  size: 13.333in 7.5in;
  margin: 0;
}

.slides-deck {
  page: monograph-slide;
}
```

<div class="slide-callout"><strong>Canon & Monochrome Safe:</strong> Print mode sets every heading, body paragraph, and hairline rule to pure <code>#000000</code> on <code>#FFFFFF</code> to prevent halftone dithering.</div>
