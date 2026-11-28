#!/usr/bin/env python3
"""
Tier 1 Static Unit & Build Integration Tests for Monograph Hugo Theme.

Verifies:
  1. Pure-CSS layer invariants (@layer order, zero !important outside 08-print.css).
  2. Dual-matrix Hugo builds:
     - Subpath deployment with taxonomies enabled (/hugo-theme-monograph/)
     - Root deployment with taxonomies disabled (disableKinds = ["taxonomy", "term"])
  3. Zero broken internal links/assets, zero 0001 placeholder dates, valid JSON-LD,
     and presence of all AI-native outputs (index.md twins, llms.txt, llms-full.txt,
     robots.txt, 404.html, RSS, sitemap).
"""

import glob
import hashlib
import html.parser
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
THEME_NAME = os.path.basename(REPO_ROOT)
THEMES_DIR = os.path.dirname(REPO_ROOT)
EXAMPLE_SITE = os.path.join(REPO_ROOT, "exampleSite")


class LinkAndSchemaParser(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.assets = []
        self.sri_resources = []
        self.md_alternates = []
        self.jsonld_blocks = []
        self._in_jsonld = False
        self._jsonld_buf = []

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if tag == "a" and "href" in attr:
            self.links.append(attr["href"])
        elif tag in ("img", "audio", "video", "source") and "src" in attr:
            self.assets.append(attr["src"])
        elif tag == "link":
            if attr.get("rel") == "alternate" and attr.get("type") == "text/markdown" and "href" in attr:
                self.md_alternates.append(attr["href"])
            if attr.get("rel") == "stylesheet" and "href" in attr:
                self.assets.append(attr["href"])
                self.sri_resources.append(("stylesheet", attr["href"], attr.get("integrity", "")))
        elif tag == "script":
            if attr.get("type") == "application/ld+json":
                self._in_jsonld = True
                self._jsonld_buf = []
            elif "src" in attr:
                self.assets.append(attr["src"])
                self.sri_resources.append(("script", attr["src"], attr.get("integrity", "")))

    def handle_data(self, data):
        if self._in_jsonld:
            self._jsonld_buf.append(data)

    def handle_endtag(self, tag):
        if tag == "script" and self._in_jsonld:
            self._in_jsonld = False
            self.jsonld_blocks.append("".join(self._jsonld_buf))


def test_css_invariants():
    css_dir = os.path.join(REPO_ROOT, "assets", "css")
    layers_path = os.path.join(css_dir, "00-layers.css")
    with open(layers_path, "r", encoding="utf-8") as f:
        layers = f.read().strip()
    expected = "@layer reset, tokens, base, layout, prose, components, syntax, print;"
    assert layers == expected, f"Unexpected 00-layers.css: {layers!r}"

    for path in sorted(glob.glob(os.path.join(css_dir, "*.css"))):
        name = os.path.basename(path)
        if name == "08-print.css":
            continue
        text = open(path, "r", encoding="utf-8").read()
        assert "!important" not in text, f"Disallowed !important in screen stylesheet {name}"

    print("✓ CSS invariants passed (layer order verified, zero !important in screen CSS).")


def test_vendor_checksums():
    manifest_path = os.path.join(REPO_ROOT, "VENDOR_CHECKSUMS.sha256")
    assert os.path.isfile(manifest_path), "Missing VENDOR_CHECKSUMS.sha256"

    expected = {}
    with open(manifest_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            digest, rel = line.split(None, 1)
            expected[rel.strip()] = digest

    assert len(expected) > 0, "VENDOR_CHECKSUMS.sha256 is empty"

    actual_files = set()
    for base_rel in ("assets/vendor", "static/vendor"):
        full_base = os.path.join(REPO_ROOT, base_rel)
        if os.path.isdir(full_base):
            for dirpath, _, filenames in os.walk(full_base):
                for fn in filenames:
                    actual_files.add(os.path.relpath(os.path.join(dirpath, fn), REPO_ROOT))

    untracked = sorted(actual_files - set(expected.keys()))
    missing = sorted(set(expected.keys()) - actual_files)
    assert not untracked, f"Vendored files missing from VENDOR_CHECKSUMS.sha256: {untracked}"
    assert not missing, f"Files listed in VENDOR_CHECKSUMS.sha256 not found on disk: {missing}"

    for rel, want in expected.items():
        got = hashlib.sha256(open(os.path.join(REPO_ROOT, rel), "rb").read()).hexdigest()
        assert got == want, f"SHA-256 mismatch for {rel}: expected {want}, got {got}"

    print(f"✓ Vendor SHA-256 checksums verified ({len(expected)} vendored files intact).")


def resolve_local_target(public_dir, page_rel_dir, url, base_path):
    if not url or url.startswith(("#", "mailto:", "tel:", "javascript:")):
        return None
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme in ("http", "https"):
        return None
    path = parsed.path
    if not path:
        return None
    if path.startswith("/"):
        if base_path and path.startswith(base_path):
            rel = path[len(base_path):].lstrip("/")
        elif base_path:
            raise AssertionError(f"Root-relative URL {url!r} escapes subpath {base_path!r} (from {page_rel_dir})")
        else:
            rel = path.lstrip("/")
    else:
        rel = os.path.normpath(os.path.join(page_rel_dir, path)).lstrip("/")
    candidate = os.path.join(public_dir, rel)
    if os.path.isfile(candidate):
        return candidate
    if os.path.isfile(os.path.join(candidate, "index.html")):
        return os.path.join(candidate, "index.html")
    raise AssertionError(f"Broken internal link/asset {url!r} in {page_rel_dir} (checked {candidate})")


def verify_build(public_dir, base_url, taxonomies_enabled):
    parsed_base = urllib.parse.urlparse(base_url)
    base_path = parsed_base.path.rstrip("/")
    if base_path == "":
        base_path = ""

    required = [
        "index.html",
        "404.html",
        "llms.txt",
        "llms-full.txt",
        "robots.txt",
        "index.xml",
        "sitemap.xml",
        "posts/index.html",
        "posts/editorial-typography-and-callouts/index.html",
        "posts/editorial-typography-and-callouts/index.md",
        "posts/tables-and-quantitative-math/index.html",
        "posts/tables-and-quantitative-math/index.md",
        "posts/systems-code-and-diagrams/index.html",
        "posts/systems-code-and-diagrams/index.md",
        "posts/figures-visuals-and-media/index.html",
        "posts/figures-visuals-and-media/index.md",
    ]
    if taxonomies_enabled:
        required.append("tags/index.html")

    for rel in required:
        full = os.path.join(public_dir, rel)
        assert os.path.isfile(full) and os.path.getsize(full) > 0, f"Missing or empty output: {rel}"

    css_bundles = glob.glob(os.path.join(public_dir, "css", "monograph.*.css"))
    assert len(css_bundles) == 1, f"Expected 1 fingerprinted monograph CSS bundle, found {css_bundles}"

    html_files = sorted(glob.glob(os.path.join(public_dir, "**", "*.html"), recursive=True))
    assert len(html_files) >= 10, f"Too few HTML files generated: {len(html_files)}"

    checked_links = 0
    checked_jsonld = 0
    for html_path in html_files:
        rel_html = os.path.relpath(html_path, public_dir)
        page_rel_dir = os.path.dirname(rel_html)
        content = open(html_path, "r", encoding="utf-8").read()

        assert "Jan 1, 0001" not in content and "0001, January 1" not in content, f"Zero-date leaked in {rel_html}"

        parser = LinkAndSchemaParser()
        parser.feed(content)

        for href in parser.links + parser.assets:
            resolve_local_target(public_dir, page_rel_dir, href, base_path)
            checked_links += 1

        for kind, url, integrity in parser.sri_resources:
            assert not url.startswith(("http://", "https://", "//")), (
                f"External third-party {kind} URL forbidden (must be vendored): {url} in {rel_html}"
            )
            assert integrity.startswith("sha384-"), (
                f"Missing sha384 SRI integrity on {kind} {url} in {rel_html} (got {integrity!r})"
            )

        if not taxonomies_enabled and rel_html.startswith("posts/"):
            tag_links = [h for h in parser.links if "/tags/" in h]
            assert not tag_links, f"Dead tag links emitted when taxonomies disabled in {rel_html}: {tag_links}"

        for block in parser.jsonld_blocks:
            obj = json.loads(block)
            assert obj.get("@context") == "https://schema.org", f"Bad JSON-LD @context in {rel_html}"
            assert obj.get("@type") in ("WebSite", "BlogPosting"), f"Bad JSON-LD @type in {rel_html}"
            checked_jsonld += 1

        if rel_html.startswith("posts/") and rel_html.count("/") == 2 and rel_html.endswith("/index.html"):
            assert len(parser.md_alternates) == 1, f"Missing Markdown alternate link in {rel_html}"
            md_url = parser.md_alternates[0]
            assert md_url.endswith("/index.md"), f"Unexpected Markdown alternate URL: {md_url}"

    print(
        f"✓ Build verified ({base_url}, taxonomies={taxonomies_enabled}): "
        f"{len(html_files)} HTML pages, {checked_links} internal links/assets, {checked_jsonld} JSON-LD blocks."
    )


def run_hugo(base_url, dest_dir, extra_config=None):
    cmd = [
        "hugo",
        "--source", EXAMPLE_SITE,
        "--themesDir", THEMES_DIR,
        "--theme", THEME_NAME,
        "--gc",
        "--minify",
        "--cleanDestinationDir",
        "--baseURL", base_url,
        "--destination", dest_dir,
    ]
    if extra_config:
        cmd.extend(["--config", f"{os.path.join(EXAMPLE_SITE, 'hugo.toml')},{extra_config}"])
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        sys.stderr.write(res.stdout + "\n" + res.stderr)
        raise SystemExit(f"Hugo build failed for {base_url}")


def main():
    test_css_invariants()
    test_vendor_checksums()
    with tempfile.TemporaryDirectory(prefix="monograph-static-test-") as tmp:
        # Matrix 1: Subpath deployment with taxonomies
        out_subpath = os.path.join(tmp, "subpath")
        run_hugo("https://example.com/hugo-theme-monograph/", out_subpath)
        verify_build(out_subpath, "https://example.com/hugo-theme-monograph/", taxonomies_enabled=True)

        # Matrix 2: Root domain with taxonomies disabled (tests dead-tag-link guard)
        no_tax_cfg = os.path.join(tmp, "no-tax.toml")
        with open(no_tax_cfg, "w", encoding="utf-8") as f:
            f.write('disableKinds = ["taxonomy", "term"]\n')
            f.write('[[params.menu]]\n  name = "Posts"\n  url = "/posts/"\n')
            f.write('[[params.menu]]\n  name = "About"\n  url = "/about/"\n')
        out_root = os.path.join(tmp, "root")
        run_hugo("https://example.com/", out_root, extra_config=no_tax_cfg)
        verify_build(out_root, "https://example.com/", taxonomies_enabled=False)

    print("ALL TIER 1 STATIC & INTEGRATION TESTS PASSED.")


if __name__ == "__main__":
    main()
