---
title: "AI-Native Publishing and US Letter Print Ergonomics"
summary: "How Monograph serves clean Markdown twins, llms.txt indexes, JSON-LD metadata, and bound-quality print stylesheets from a single static Hugo build."
date: 2026-11-28T09:00:00-08:00
tags: [ai-native, print, llms-txt, hugo]
---

Modern technical writing serves three distinct audiences from the same Markdown source file: humans reading on backlit screens, humans printing drafts onto paper with a pen in hand, and AI agents retrieving references into a coding session.

## Zero-HTML Ingestion for AI Agents

Every page built with Monograph advertises its raw Markdown twin in `<head>` via `<link rel="alternate" type="text/markdown">` and exposes a discreet `index.md` button in the article header. At the site root, `/llms.txt` lists every published essay with its date, summary, and direct Markdown URL, while `/llms-full.txt` bundles the entire corpus for single-fetch indexing.

Structured Schema.org `BlogPosting` JSON-LD travels inside every article head, and `robots.txt` explicitly welcomes user-initiated AI link fetchers alongside standard sitemaps.

## Designed to Be Printed and Annotated

When you press print in Chrome or Safari, Monograph forces `color-scheme: light`, flattens the five-track screen grid into clean US Letter margins, hides navigation bars and interactive buttons, wraps long code lines so nothing vanishes past the paper edge, repeats table headers across page breaks, and keeps headings glued to their opening paragraphs.
