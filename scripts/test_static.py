#!/usr/bin/env python3
"""
Tier 1 Static Unit, Standards Validation & Build Integration Tests for Monograph.

Verifies across 3 Hugo build matrices (subpath+full, root+no-taxonomies, minimal HTML-only):
  1. Pure-CSS layer invariants (@layer order, zero !important outside 08-print.css).
  2. Vendor SHA-256 checksum manifest integrity (VENDOR_CHECKSUMS.sha256).
  3. Strict HTML5 validation on every generated .html file:
     - <!doctype html>, balanced non-void tags, zero duplicate IDs
     - Zero invalid nesting (no block elements inside <p>, no nested <a>/<button>)
     - Required landmarks/a11y (<html lang dir>, <title>, <main>, single <h1>, img[alt], ISO <time>)
     - Zero broken internal links/assets (<a href>, <img/audio/video/source/track src>, video[poster], og:image)
     - 100% self-hosted stylesheets/scripts with sha384 SRI integrity
     - Valid Schema.org JSON-LD blocks
  4. Strict materialized CSS validation on every generated .css file:
     - Balanced braces/parens/brackets/strings/comments, zero template leaks
     - Every relative url(...) font/asset resolves to an actual built file in public/
  5. Strict XML, RSS 2.0, and Sitemap validation on every generated .xml file:
     - Well-formed XML (ElementTree), valid RSS channels/items/RFC-2822 dates/links
     - Valid Sitemap 0.9 namespace, zero duplicate <loc>, every <loc> exists in public/
  6. Strict WebVTT (.vtt), robots.txt, llms.txt, llms-full.txt, and index.md validation.
"""

import email.utils
import glob
import hashlib
import html.parser
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.parse
import xml.etree.ElementTree as ET

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
THEME_NAME = os.path.basename(REPO_ROOT)
THEMES_DIR = os.path.dirname(REPO_ROOT)
EXAMPLE_SITE = os.path.join(REPO_ROOT, "exampleSite")

VOID_ELEMENTS = frozenset({
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
})

BLOCK_ELEMENTS = frozenset({
    "address", "article", "aside", "blockquote", "details", "dialog",
    "dd", "div", "dl", "dt", "fieldset", "figcaption", "figure",
    "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header",
    "hgroup", "hr", "li", "main", "nav", "ol", "p", "pre", "section",
    "table", "ul",
})

ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2}))?$")
VTT_TIME_RE = re.compile(r"^(\d{2}:)?\d{2}:\d{2}\.\d{3}$")


class StrictHTMLValidator(html.parser.HTMLParser):
    def __init__(self, rel_path):
        super().__init__(convert_charrefs=True)
        self.rel_path = rel_path
        self.links = []
        self.assets = []
        self.og_images = []
        self.sri_resources = []
        self.md_alternates = []
        self.jsonld_blocks = []
        self.errors = []

        self._stack = []
        self._svg_depth = 0
        self._ids = set()
        self._in_jsonld = False
        self._jsonld_buf = []
        self._in_title = False
        self._title_buf = []

        self.is_redirect = False
        self.html_lang = ""
        self.html_dir = ""
        self.has_charset = False
        self.has_viewport = False
        self.has_canonical = False
        self.main_count = 0
        self.h1_count = 0

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        attr = {k.lower(): (v if v is not None else "") for k, v in attrs}

        if tag == "svg":
            self._svg_depth += 1
        elif self._svg_depth > 0:
            # Inside inline SVG, skip HTML nesting/id rules
            return

        if "id" in attr and attr["id"]:
            elem_id = attr["id"]
            if elem_id in self._ids:
                self.errors.append(f"Duplicate id={elem_id!r}")
            self._ids.add(elem_id)

        # Forbidden HTML5 nesting checks
        if "p" in self._stack and tag in BLOCK_ELEMENTS:
            self.errors.append(f"Invalid HTML5 nesting: <{tag}> inside <p>")
        if "a" in self._stack and tag == "a":
            self.errors.append("Invalid HTML5 nesting: <a> inside <a>")
        if ("a" in self._stack or "button" in self._stack) and tag == "button":
            self.errors.append(f"Invalid HTML5 nesting: <button> inside <{self._stack[-1]}>")

        if tag == "html":
            self.html_lang = attr.get("lang", "")
            self.html_dir = attr.get("dir", "")
        elif tag == "meta":
            if attr.get("charset", "").lower() == "utf-8":
                self.has_charset = True
            if attr.get("name", "").lower() == "viewport" and attr.get("content"):
                self.has_viewport = True
            if attr.get("http-equiv", "").lower() == "refresh":
                self.is_redirect = True
            if attr.get("property") == "og:image" and attr.get("content"):
                self.og_images.append(attr["content"])
        elif tag == "title":
            self._in_title = True
            self._title_buf = []
        elif tag == "main":
            self.main_count += 1
        elif tag == "h1":
            self.h1_count += 1
        elif tag == "img":
            if "alt" not in attr:
                self.errors.append(f"<img> missing required alt attribute (src={attr.get('src')!r})")
            if "src" in attr:
                self.assets.append(attr["src"])
        elif tag == "time":
            dt = attr.get("datetime", "")
            if dt and (not ISO_DATE_RE.match(dt) or dt.startswith("0001-")):
                self.errors.append(f"Invalid <time datetime={dt!r}>")
        elif tag == "a" and "href" in attr:
            self.links.append(attr["href"])
        elif tag in ("audio", "video", "source", "track"):
            if "src" in attr and attr["src"]:
                self.assets.append(attr["src"])
            if tag == "video" and attr.get("poster"):
                self.assets.append(attr["poster"])
        elif tag == "link":
            rel = attr.get("rel", "").lower()
            if rel == "canonical" and attr.get("href"):
                self.has_canonical = True
            if rel == "alternate" and attr.get("type") == "text/markdown" and "href" in attr:
                self.md_alternates.append(attr["href"])
            if rel == "stylesheet" and "href" in attr:
                self.assets.append(attr["href"])
                self.sri_resources.append(("stylesheet", attr["href"], attr.get("integrity", "")))
        elif tag == "script":
            if attr.get("type") == "application/ld+json":
                self._in_jsonld = True
                self._jsonld_buf = []
            elif "src" in attr:
                self.assets.append(attr["src"])
                self.sri_resources.append(("script", attr["src"], attr.get("integrity", "")))

        if tag not in VOID_ELEMENTS:
            self._stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        tag = tag.lower()
        if self._svg_depth > 0 or tag == "svg":
            return
        self.handle_starttag(tag, attrs)
        if tag not in VOID_ELEMENTS and self._stack and self._stack[-1] == tag:
            self._stack.pop()

    def handle_data(self, data):
        if self._in_jsonld:
            self._jsonld_buf.append(data)
        if self._in_title:
            self._title_buf.append(data)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag == "svg" and self._svg_depth > 0:
            self._svg_depth -= 1
            return
        if self._svg_depth > 0:
            return
        if tag in VOID_ELEMENTS:
            return
        if tag == "script" and self._in_jsonld:
            self._in_jsonld = False
            self.jsonld_blocks.append("".join(self._jsonld_buf))
        if tag == "title" and self._in_title:
            self._in_title = False

        # HTML5 minifier may omit optional end tags for html/head/body/li/p/tr/td/th/thead/tbody/dt/dd
        optional_close = {"html", "head", "body", "li", "p", "tr", "td", "th", "thead", "tbody", "dt", "dd"}
        if not self._stack:
            self.errors.append(f"Stray closing tag </{tag}>")
            return
        if self._stack[-1] == tag:
            self._stack.pop()
            return
        if tag in self._stack:
            while self._stack and self._stack[-1] != tag:
                unclosed = self._stack.pop()
                if unclosed not in optional_close:
                    self.errors.append(f"Unclosed <{unclosed}> before </{tag}>")
            if self._stack and self._stack[-1] == tag:
                self._stack.pop()
        else:
            self.errors.append(f"Mismatched closing tag </{tag}> (open: {self._stack[-3:]})")

    def finalize(self):
        optional_close = {"html", "head", "body"}
        for unclosed in self._stack:
            if unclosed not in optional_close:
                self.errors.append(f"Unclosed <{unclosed}> at EOF")
        if not self.is_redirect:
            if not self.html_lang:
                self.errors.append("Missing <html lang>")
            if self.html_dir not in ("ltr", "rtl"):
                self.errors.append(f"Invalid or missing <html dir={self.html_dir!r}>")
            if not self.has_charset:
                self.errors.append("Missing <meta charset='utf-8'>")
            if not self.has_viewport:
                self.errors.append("Missing <meta name='viewport'>")
            if not self.has_canonical:
                self.errors.append("Missing <link rel='canonical'>")
            if not "".join(self._title_buf).strip():
                self.errors.append("Empty or missing <title>")
            if self.main_count != 1:
                self.errors.append(f"Expected exactly 1 <main>, found {self.main_count}")
            if self.h1_count != 1:
                self.errors.append(f"Expected exactly 1 <h1>, found {self.h1_count}")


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


def validate_materialized_css(public_dir):
    css_files = sorted(glob.glob(os.path.join(public_dir, "**", "*.css"), recursive=True))
    assert len(css_files) >= 1, "No materialized CSS files found"

    url_assets_checked = 0
    for css_path in css_files:
        rel_css = os.path.relpath(css_path, public_dir)
        text = open(css_path, "r", encoding="utf-8").read()
        assert len(text) > 0, f"Empty materialized CSS: {rel_css}"
        for bad in ("<nil>", "ZgotmplZ", "undefined;", "NaNpx"):
            assert bad not in text, f"Template leak {bad!r} in materialized CSS {rel_css}"

        # Lexical validation: balanced braces, parens, brackets, strings, and comments
        brace = paren = bracket = 0
        i = 0
        n = len(text)
        while i < n:
            ch = text[i]
            if ch == "/" and i + 1 < n and text[i + 1] == "*":
                end = text.find("*/", i + 2)
                assert end != -1, f"Unclosed CSS comment in {rel_css}"
                i = end + 2
                continue
            if ch in ('"', "'"):
                q = ch
                i += 1
                while i < n:
                    if text[i] == "\\":
                        i += 2
                        continue
                    if text[i] == q:
                        break
                    i += 1
                assert i < n and text[i] == q, f"Unclosed CSS string ({q}) in {rel_css}"
                i += 1
                continue
            if ch == "{":
                brace += 1
            elif ch == "}":
                brace -= 1
                assert brace >= 0, f"Unexpected '}}' in {rel_css}"
            elif ch == "(":
                paren += 1
            elif ch == ")":
                paren -= 1
                assert paren >= 0, f"Unexpected ')' in {rel_css}"
            elif ch == "[":
                bracket += 1
            elif ch == "]":
                bracket -= 1
                assert bracket >= 0, f"Unexpected ']' in {rel_css}"
            i += 1
        assert brace == 0 and paren == 0 and bracket == 0, (
            f"Unbalanced delimiters in {rel_css}: brace={brace}, paren={paren}, bracket={bracket}"
        )

        # Verify every url(...) relative asset resolves inside public/
        css_dir = os.path.dirname(css_path)
        for m in re.finditer(r"url\(\s*(['\"]?)([^)'\"]+)\1\s*\)", text):
            raw_u = m.group(2).strip()
            if not raw_u or raw_u.startswith(("data:", "http://", "https://", "#")):
                continue
            clean_u = raw_u.split("?", 1)[0].split("#", 1)[0]
            if clean_u.startswith("/"):
                target = os.path.join(public_dir, clean_u.lstrip("/"))
            else:
                target = os.path.normpath(os.path.join(css_dir, clean_u))
            assert os.path.isfile(target), (
                f"Broken CSS url({raw_u!r}) in {rel_css} (resolved {target})"
            )
            url_assets_checked += 1

        if os.path.basename(rel_css).startswith("monograph."):
            assert text.startswith("@layer reset,tokens,base,layout,prose,components,syntax,print;"), (
                f"Materialized {rel_css} missing leading @layer order declaration"
            )

    return len(css_files), url_assets_checked


def validate_xml_files(public_dir, base_url):
    xml_files = sorted(glob.glob(os.path.join(public_dir, "**", "*.xml"), recursive=True))
    base_url_norm = base_url.rstrip("/") + "/"
    parsed_base = urllib.parse.urlparse(base_url_norm)
    base_path = parsed_base.path.rstrip("/")

    rss_count = 0
    sitemap_count = 0
    for xml_path in xml_files:
        rel_xml = os.path.relpath(xml_path, public_dir)
        try:
            tree = ET.parse(xml_path)
        except ET.ParseError as exc:
            raise AssertionError(f"Malformed XML in {rel_xml}: {exc}") from exc
        root = tree.getroot()

        if root.tag == "rss":
            rss_count += 1
            assert root.attrib.get("version") == "2.0", f"RSS {rel_xml} missing version='2.0'"
            channel = root.find("channel")
            assert channel is not None, f"RSS {rel_xml} missing <channel>"
            for req in ("title", "link", "description"):
                el = channel.find(req)
                assert el is not None and (el.text or "").strip(), f"RSS {rel_xml} missing <channel><{req}>"
            chan_link = channel.find("link").text.strip()
            assert chan_link.startswith(base_url_norm), f"RSS {rel_xml} channel link {chan_link!r} != {base_url_norm!r}"

            for date_tag in ("pubDate", "lastBuildDate"):
                el = channel.find(date_tag)
                if el is not None and (el.text or "").strip():
                    dt = email.utils.parsedate_to_datetime(el.text.strip())
                    assert dt.year >= 2000, f"RSS {rel_xml} invalid <{date_tag}>: {el.text!r}"

            for item in channel.findall("item"):
                for req in ("title", "link", "guid"):
                    el = item.find(req)
                    assert el is not None and (el.text or "").strip(), f"RSS {rel_xml} <item> missing <{req}>"
                item_link = item.find("link").text.strip()
                assert item_link.startswith(base_url_norm), f"RSS {rel_xml} item link {item_link!r} escapes {base_url_norm!r}"
                rel_target = urllib.parse.urlparse(item_link).path
                resolve_local_target(public_dir, "", rel_target, base_path)
                pub = item.find("pubDate")
                if pub is not None and (pub.text or "").strip():
                    dt = email.utils.parsedate_to_datetime(pub.text.strip())
                    assert dt.year >= 2000, f"RSS {rel_xml} item invalid <pubDate>: {pub.text!r}"

        elif root.tag == "{http://www.sitemaps.org/schemas/sitemap/0.9}urlset":
            sitemap_count += 1
            ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
            seen_locs = set()
            urls = root.findall(f"{ns}url")
            assert len(urls) >= 5, f"Sitemap {rel_xml} has too few URLs ({len(urls)})"
            for u in urls:
                loc_el = u.find(f"{ns}loc")
                assert loc_el is not None and (loc_el.text or "").strip(), f"Sitemap {rel_xml} <url> missing <loc>"
                loc = loc_el.text.strip()
                assert loc not in seen_locs, f"Duplicate <loc> in {rel_xml}: {loc}"
                seen_locs.add(loc)
                assert loc.startswith(base_url_norm), f"Sitemap {rel_xml} <loc> {loc!r} escapes {base_url_norm!r}"
                resolve_local_target(public_dir, "", urllib.parse.urlparse(loc).path, base_path)
                lm_el = u.find(f"{ns}lastmod")
                if lm_el is not None and (lm_el.text or "").strip():
                    lm = lm_el.text.strip()
                    assert ISO_DATE_RE.match(lm) and not lm.startswith("0001-"), f"Invalid <lastmod> {lm!r} in {rel_xml}"
        else:
            raise AssertionError(f"Unexpected XML root tag {root.tag!r} in {rel_xml}")

    return rss_count, sitemap_count


def validate_vtt_files(public_dir):
    vtt_files = sorted(glob.glob(os.path.join(public_dir, "**", "*.vtt"), recursive=True))

    def to_sec(ts):
        parts = ts.split(":")
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
        return int(parts[0]) * 60 + float(parts[1])

    for vtt_path in vtt_files:
        rel_vtt = os.path.relpath(vtt_path, public_dir)
        text = open(vtt_path, "r", encoding="utf-8").read().replace("\r\n", "\n")
        assert text.startswith("WEBVTT"), f"{rel_vtt} missing WEBVTT header"
        cue_count = 0
        prev_start = -1.0
        for block in text.split("\n\n"):
            if "-->" not in block:
                continue
            for ln in block.splitlines():
                if "-->" in ln:
                    left, right = [p.strip() for p in ln.split("-->", 1)]
                    right = right.split()[0]
                    assert VTT_TIME_RE.match(left) and VTT_TIME_RE.match(right), (
                        f"Invalid WebVTT timestamp in {rel_vtt}: {ln!r}"
                    )
                    s, e = to_sec(left), to_sec(right)
                    assert e > s, f"WebVTT cue end <= start in {rel_vtt}: {ln!r}"
                    assert s >= prev_start, f"Out-of-order WebVTT cue in {rel_vtt}: {ln!r}"
                    prev_start = s
                    cue_count += 1
                    break
        assert cue_count >= 1, f"Zero cues found in {rel_vtt}"
    return len(vtt_files)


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


def verify_build(public_dir, base_url, taxonomies_enabled=True, full_outputs=True):
    base_url_norm = base_url.rstrip("/") + "/"
    parsed_base = urllib.parse.urlparse(base_url_norm)
    base_path = parsed_base.path.rstrip("/")

    required = [
        "index.html",
        "404.html",
        "robots.txt",
        "sitemap.xml",
        "posts/index.html",
        "posts/editorial-typography-and-callouts/index.html",
        "posts/tables-and-quantitative-math/index.html",
        "posts/systems-code-and-diagrams/index.html",
        "posts/figures-visuals-and-media/index.html",
    ]
    if full_outputs:
        required.extend([
            "llms.txt",
            "llms-full.txt",
            "index.xml",
            "posts/editorial-typography-and-callouts/index.md",
            "posts/tables-and-quantitative-math/index.md",
            "posts/systems-code-and-diagrams/index.md",
            "posts/figures-visuals-and-media/index.md",
        ])
    if taxonomies_enabled:
        required.append("tags/index.html")

    for rel in required:
        full = os.path.join(public_dir, rel)
        assert os.path.isfile(full) and os.path.getsize(full) > 0, f"Missing or empty output: {rel}"

    # Validate robots.txt
    robots = open(os.path.join(public_dir, "robots.txt"), "r", encoding="utf-8").read()
    assert f"Sitemap: {base_url_norm}sitemap.xml" in robots, f"robots.txt missing Sitemap for {base_url_norm}"
    assert "User-agent:" in robots and "Allow: /" in robots, "robots.txt missing standard directives"

    # Validate llms.txt & llms-full.txt when enabled
    if full_outputs:
        for txt_name in ("llms.txt", "llms-full.txt"):
            txt = open(os.path.join(public_dir, txt_name), "r", encoding="utf-8").read()
            assert "0001-01-01" not in txt, f"Zero-date leaked in {txt_name}"
            if txt_name == "llms.txt":
                for m in re.finditer(r"\]\((https?://[^)]+)\)", txt):
                    link = m.group(1)
                    assert link.startswith(base_url_norm), f"llms.txt link {link!r} escapes {base_url_norm!r}"
                    resolve_local_target(public_dir, "", urllib.parse.urlparse(link).path, base_path)

    css_bundles = glob.glob(os.path.join(public_dir, "css", "monograph.*.css"))
    assert len(css_bundles) == 1, f"Expected 1 fingerprinted monograph CSS bundle, found {css_bundles}"

    # Materialized CSS, XML/RSS/Sitemap, and WebVTT validation
    css_count, css_url_count = validate_materialized_css(public_dir)
    rss_count, sitemap_count = validate_xml_files(public_dir, base_url_norm)
    assert sitemap_count == 1, f"Expected 1 sitemap.xml, found {sitemap_count}"
    if full_outputs:
        assert rss_count >= 2, f"Expected RSS feeds across root & sections, found {rss_count}"
    vtt_count = validate_vtt_files(public_dir)
    assert vtt_count >= 1, "Expected at least 1 validated WebVTT file"

    # Strict HTML5 validation across every .html file
    html_files = sorted(glob.glob(os.path.join(public_dir, "**", "*.html"), recursive=True))
    assert len(html_files) >= 10, f"Too few HTML files generated: {len(html_files)}"

    checked_links = 0
    checked_jsonld = 0
    for html_path in html_files:
        rel_html = os.path.relpath(html_path, public_dir)
        page_rel_dir = os.path.dirname(rel_html)
        content = open(html_path, "r", encoding="utf-8").read()

        assert content.lstrip().lower().startswith("<!doctype html>"), f"{rel_html} missing <!doctype html>"
        assert "Jan 1, 0001" not in content and "0001, January 1" not in content, f"Zero-date leaked in {rel_html}"
        assert not re.search(r"</a>\r?\n[.,;:!?)]", content), f"Stray newline/space after </a> before punctuation in {rel_html}"

        parser = StrictHTMLValidator(rel_html)
        parser.feed(content)
        parser.finalize()
        assert not parser.errors, f"HTML5 validation errors in {rel_html}: {parser.errors}"

        for href in parser.links + parser.assets:
            resolve_local_target(public_dir, page_rel_dir, href, base_path)
            checked_links += 1

        for og_img in parser.og_images:
            if og_img.startswith(base_url_norm):
                resolve_local_target(public_dir, "", urllib.parse.urlparse(og_img).path, base_path)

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

        if full_outputs and rel_html.startswith("posts/") and rel_html.count("/") == 2 and rel_html.endswith("/index.html"):
            assert len(parser.md_alternates) == 1, f"Missing Markdown alternate link in {rel_html}"
            md_url = parser.md_alternates[0]
            assert md_url.endswith("/index.md"), f"Unexpected Markdown alternate URL: {md_url}"

    print(
        f"✓ Build validated ({base_url_norm}, tax={taxonomies_enabled}, full={full_outputs}): "
        f"{len(html_files)} HTML5, {css_count} CSS ({css_url_count} url assets), "
        f"{rss_count} RSS + {sitemap_count} sitemap XML, {vtt_count} VTT, "
        f"{checked_links} links/assets, {checked_jsonld} JSON-LD."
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
        # Matrix 1: Subpath deployment with full outputs & taxonomies
        out_subpath = os.path.join(tmp, "subpath")
        run_hugo("https://example.com/hugo-theme-monograph/", out_subpath)
        verify_build(out_subpath, "https://example.com/hugo-theme-monograph/", taxonomies_enabled=True, full_outputs=True)

        # Matrix 2: Root domain with taxonomies disabled (tests dead-tag-link guard)
        no_tax_cfg = os.path.join(tmp, "no-tax.toml")
        with open(no_tax_cfg, "w", encoding="utf-8") as f:
            f.write('disableKinds = ["taxonomy", "term"]\n')
            f.write('[[params.menu]]\n  name = "Posts"\n  url = "/posts/"\n')
            f.write('[[params.menu]]\n  name = "About"\n  url = "/about/"\n')
        out_root = os.path.join(tmp, "root")
        run_hugo("https://example.com/", out_root, extra_config=no_tax_cfg)
        verify_build(out_root, "https://example.com/", taxonomies_enabled=False, full_outputs=True)

        # Matrix 3: Minimal HTML-only outputs (no RSS, LLMSTXT, LLMSFULL, or Markdown twins)
        minimal_cfg = os.path.join(tmp, "minimal.toml")
        with open(minimal_cfg, "w", encoding="utf-8") as f:
            f.write('[outputs]\n  home = ["HTML"]\n  section = ["HTML"]\n  taxonomy = ["HTML"]\n  term = ["HTML"]\n  page = ["HTML"]\n')
            f.write('[[params.social]]\n  name = "GitHub"\n  url = "https://github.com/wjkoh/hugo-theme-monograph"\n')
        out_min = os.path.join(tmp, "minimal")
        run_hugo("https://example.com/blog/", out_min, extra_config=minimal_cfg)
        verify_build(out_min, "https://example.com/blog/", taxonomies_enabled=True, full_outputs=False)

    print("ALL TIER 1 STATIC, HTML5, CSS, XML/RSS & INTEGRATION TESTS PASSED.")


if __name__ == "__main__":
    main()
