---
title: "Wide Quantitative Tables, Comparison Matrices, and KaTeX Mathematics"
summary: "Stress-testing breakout numeric tables with tabular numerals, highlighted rows, multi-line prose comparison tables, and inline plus display KaTeX equations."
date: 2026-11-28T12:00:00-08:00
tags: [tables, finance, math, katex]
math: true
toc: true
---

Quantitative essays break fragile blog themes faster than anything else. A seven-column Monte Carlo table needs room to breathe on desktop, right-aligned monospace digits that never wrap mid-number, and smooth horizontal scrolling on a 390-pixel phone screen. At the same time, a three-column prose comparison table must wrap text naturally instead of stretching off the right edge of Chrome.

## Breakout Numeric Table With Row Highlight

Consider a simulated 10-year allocation study starting with \$1,000,000 across five rebalancing rules. Notice how currency prices like \$1,000,000 and \$2,450,000 render cleanly alongside KaTeX expressions such as \(r_f = 4.25\%\) because single-dollar inline math is deliberately disabled.

| Strategy | Median Terminal | 10th Pct Wealth | Max Drawdown | Annual Vol | Sharpe | Tax Drag |
|---|---:|---:|---:|---:|---:|---:|
| Buy and Hold 100% Equity | \$2,310,400 | \$1,180,200 | -48.6% | 17.4% | 0.61 | 0.12% |
| Quarterly Fixed Rebalance | \$2,185,900 | \$1,245,600 | -39.2% | 14.8% | 0.66 | 0.48% |
| Routine Margin Rebalance | \$2,142,100 | \$1,095,800 | -46.1% | 16.9% | 0.58 | 0.31% |
| <span class="row-highlight"></span>Deep-Crash Threshold Only | \$2,498,750 | \$1,312,900 | -37.8% | 15.1% | 0.74 | 0.16% |
| Cash Buffer 20% Static | \$1,964,300 | \$1,340,100 | -31.4% | 11.9% | 0.63 | 0.24% |

Every numeric column uses `tabular-nums` and right alignment (`---:`), so minus signs, decimals, and percentage symbols line up cleanly down each column.

## Prose Comparison Matrix

Unlike numeric schedules, prose comparison tables need top-aligned labels (`vertical-align: top`) and natural word wrapping inside the 940-pixel desktop breakout track so readers never have to scroll horizontally on a desktop monitor.

| Architecture | Operational Tradeoffs | Best Fit |
|---|---|---|
| **Static Site with Hugo** | Zero runtime servers, sub-second global CDN caching, and deterministic Git history across machines | Technical essays, documentation hubs, and personal archives |
| **Unified Local CLI Wrapper** | Single Desktop OAuth handshake, clean `jq` pre-filtering before context windows, and direct local disk I/O | Terminal AI agents working across multiple isolated accounts |
| **Remote MCP Endpoints** | Native form elicitation inside GUI chat clients, yet multiplies OAuth configs as service counts grow | Browser and desktop chat apps without local shell access |

## Inline and Display KaTeX Mathematics

Monograph loads KaTeX only on pages declaring `math: true` in frontmatter. Inline formulas such as \(E[R_p] = w^\top \mu\) and \(\sigma_p = \sqrt{w^\top \Sigma w}\) track body serif proportions smoothly.

For expected after-tax log-wealth growth under leverage ratio \(L\), borrowing spread \(s\), and effective tax drag \(\tau\):

$$
g(L) = r_f + L(\mu - r_f - s) - \frac{1}{2} L^2 \sigma^2 - \tau \max(0, \Delta w)
$$

Longer multi-term equations also stay safe on 390-pixel mobile viewports because `.katex-display` wraps overflow inside its own horizontal scroll container rather than pushing the entire page wider:

$$
\mathcal{L}(\theta, \lambda) = \sum_{t=1}^{T} \beta^t \, u\!\left(C_t(\theta)\right) - \lambda_1 \left(\sum_{i=1}^{N} w_{i,t} - 1\right) - \lambda_2 \left(\sqrt{\mathbf{w}_t^\top \mathbf{\Sigma}_t \mathbf{w}_t} - \sigma_{\max}\right)
$$

On desktop, the entire equation sits centered cleanly inside the reading column; on narrow phones, the reader can swipe the formula smoothly with zero page-width breakage.
