---
title: "Systems Code Blocks, Long Lines, Diffs, and Mermaid Architecture Diagrams"
summary: "Testing GitHub Light and Dark Chroma syntax highlighting across Nix, Go, Bash, YAML, SQL, JSON, and unified diffs alongside light- and dark-aware Mermaid diagrams."
date: 2026-11-28T11:00:00-08:00
tags: [nix, golang, code, mermaid, systems]
toc: true
---

Code blocks in technical posts need three things simultaneously: legible syntax contrast in both light and dark modes, wide horizontal room on desktop so 90-character lines stay unwrapped, and clean wrapping when printed on US Letter paper. Every code frame in Monograph automatically snaps to the breakout column and carries a language header plus a one-click copy button.

## Nix Home Manager Configuration

```nix
{pkgs, ...}: {
  home.packages = [
    (pkgs.writeShellScriptBin "workspace-work" ''
      set -euo pipefail
      REAL_HOME="$HOME"
      PROFILE_HOME="$REAL_HOME/.config/workspace/profiles/work"
      mkdir -p "$PROFILE_HOME"
      chmod 700 "$PROFILE_HOME"
      export HOME="$PROFILE_HOME"
      export XDG_CONFIG_HOME="$PROFILE_HOME/.config"
      exec "$REAL_HOME/.local/bin/workspace-cli" "$@"
    '')
  ];
}
```

## Go Static Audit Function

```go
package audit

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"strings"
)

// VerifyReadOnly ensures no banned mutation calls appear in non-test Go files.
func VerifyReadOnly(files []string, bannedPrefixes []string) error {
	fset := token.NewFileSet()
	for _, path := range files {
		node, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			return fmt.Errorf("parse %s: %w", path, err)
		}
		var violation error
		ast.Inspect(node, func(n ast.Node) bool {
			sel, ok := n.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			for _, prefix := range bannedPrefixes {
				if strings.HasPrefix(sel.Sel.Name, prefix) {
					violation = fmt.Errorf("%s: forbidden call %s", path, sel.Sel.Name)
					return false
				}
			}
			return true
		})
		if violation != nil {
			return violation
		}
	}
	return nil
}
```

## Long-Line Shell Command and Diff Highlighting

This Bash block intentionally includes a 135-character pipeline to verify horizontal scroll containment on desktop and mobile plus automatic wrapping on printed pages:

```bash
# Deliberately long pipeline to verify clean horizontal scroll on screen and clean wrap on print
curl -fsSL "https://api.example.com/v2/accounts/primary/transactions?since=2026-11-01&limit=250&include_pending=false" | jq -r '.items[] | [.posted_at, .merchant, .amount_usd] | @tsv'
```

Unified diffs highlight additions and deletions cleanly in both light and dark modes:

```diff
--- a/assets/css/06-components.css
+++ b/assets/css/06-components.css
@@ -78,7 +78,10 @@
-.table-outer td:not(:first-child) {
-  white-space: nowrap;
+.table-outer td[style*="text-align:right"],
+.table-outer td[style*="text-align: right"] {
+  white-space: nowrap;
+  font-family: var(--font-mono);
 }
```

## YAML, SQL, and JSON Snippets

```yaml
version: '3'
tasks:
  verify:
    desc: Run build, content lint, and deterministic checks
    cmds:
      - hugo --gc --minify --cleanDestinationDir
      - python3 scripts/check_links.py
```

```sql
SELECT
  account_id,
  COUNT(*) AS tx_count,
  ROUND(SUM(amount_cents) / 100.0, 2) AS net_usd
FROM ledger_entries
WHERE posted_date >= DATE '2026-01-01'
GROUP BY account_id
HAVING COUNT(*) >= 5
ORDER BY net_usd DESC;
```

```json
{
  "theme": "monograph",
  "cssLayers": ["reset", "tokens", "base", "layout", "prose", "components", "syntax", "print"],
  "breakoutMaxPx": 940,
  "aiNative": {
    "llmsTxt": true,
    "markdownTwins": true
  }
}
```

## Mermaid Architecture and Sequence Diagrams

Mermaid loads dynamically only on pages containing a `mermaid` code fence and re-renders automatically when the reader toggles light or dark theme.

```mermaid
flowchart LR
    Author["Author (Markdown)"] --> Hugo["Hugo Extended"]
    Hugo --> HTML["Semantic HTML5 + CSS Grid"]
    Hugo --> MD["Raw index.md Twins"]
    Hugo --> LLMS["llms.txt + llms-full.txt"]
    HTML --> Browser["Desktop & Mobile Readers"]
    HTML --> Print["US Letter Print PDF"]
    MD --> Agents["AI Coding Agents"]
    LLMS --> Agents
```

```mermaid
sequenceDiagram
    participant Reader as Reader / Agent
    participant CDN as Static CDN
    participant Page as HTML Page
    participant Raw as index.md Twin

    Reader->>CDN: GET /posts/systems-code-and-diagrams/
    CDN-->>Reader: 200 HTML with link rel="alternate" type="text/markdown"
    Reader->>CDN: GET /posts/systems-code-and-diagrams/index.md
    CDN-->>Reader: 200 Clean Markdown (zero chrome)
```
