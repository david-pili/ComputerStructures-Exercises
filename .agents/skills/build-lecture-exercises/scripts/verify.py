#!/usr/bin/env python3
"""Static verification suite for ComputerStructures-Exercises.

Checks:
1. HTML parsing & local asset path existence across index.html, chapters/*.html, and tests.html.
2. Balanced `$` LaTeX delimiters inside every `.concepts-box` block.
3. Balanced `()`, `{}`, `[]`, strings, template literals, and comments across all `js/**/*.js`.
4. Full ES module `import`/`export` graph resolution across `js/**/*.js` and `tests.html`.
5. Static `getElementById('...')` ID verification against HTML IDs and inline `style:` audit.
"""

from html.parser import HTMLParser
import pathlib
import re
import sys


class HtmlChecker(HTMLParser):
    def __init__(self, html_dir: pathlib.Path) -> None:
        super().__init__()
        self.html_dir = html_dir
        self.missing: list[str] = []
        self.ids: set[str] = set()
        self.in_concepts = 0
        self.concepts: list[str] = []
        self._cur: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        d = dict(attrs)
        if d.get("id"):
            self.ids.add(d["id"])
        for attr in ("src", "href"):
            v = d.get(attr)
            if v and not v.startswith(("http://", "https://", "#", "mailto:")):
                if not (self.html_dir / v).resolve().exists():
                    self.missing.append(v)
        if "concepts-box" in (d.get("class") or ""):
            self.in_concepts += 1
            self._cur = []
        elif self.in_concepts > 0:
            self.in_concepts += 1

    def handle_endtag(self, tag: str) -> None:
        if self.in_concepts > 0:
            self.in_concepts -= 1
            if self.in_concepts == 0:
                self.concepts.append("".join(self._cur))

    def handle_data(self, data: str) -> None:
        if self.in_concepts > 0:
            self._cur.append(data)


def check_js_balance(path: pathlib.Path) -> None:
    src = path.read_text(encoding="utf-8")
    i, n = 0, len(src)
    stack: list[str] = []
    pairs = {"(": ")", "[": "]", "{": "}"}
    inv = {v: k for k, v in pairs.items()}
    while i < n:
        ch = src[i]
        nxt = src[i : i + 2]
        if nxt == "//":
            nl = src.find("\n", i)
            i = n if nl == -1 else nl + 1
            continue
        if nxt == "/*":
            end = src.find("*/", i + 2)
            assert end != -1, f"{path}: unclosed block comment"
            i = end + 2
            continue
        if ch in ("'", '"'):
            q = ch
            i += 1
            while i < n and src[i] != q:
                i += 2 if src[i] == "\\" else 1
            assert i < n, f"{path}: unclosed string {q}"
            i += 1
            continue
        if ch == "`":
            i += 1
            while i < n and src[i] != "`":
                if src[i] == "\\":
                    i += 2
                elif src[i : i + 2] == "${":
                    stack.append("${")
                    i += 2
                    break
                else:
                    i += 1
            else:
                assert i < n, f"{path}: unclosed template literal"
                i += 1
            continue
        if ch in pairs:
            stack.append(ch)
        elif ch in inv:
            if ch == "}" and stack and stack[-1] == "${":
                stack.pop()
                i += 1
                while i < n and src[i] != "`":
                    if src[i] == "\\":
                        i += 2
                    elif src[i : i + 2] == "${":
                        stack.append("${")
                        i += 2
                        break
                    else:
                        i += 1
                else:
                    assert i < n, f"{path}: unclosed template literal after }}"
                    i += 1
                continue
            assert stack and stack[-1] == inv[ch], f"{path}: unmatched {ch} at offset {i}"
            stack.pop()
        i += 1
    assert not stack, f"{path}: unclosed delimiters {stack}"


def check_imports(
    src_text: str,
    base_dir: pathlib.Path,
    label: str,
    exports: dict[pathlib.Path, set[str]],
) -> None:
    for m in re.finditer(r"import\s*\{([^}]+)\}\s*from\s*['\"]([^'\"]+)['\"]", src_text, re.S):
        names = [x.strip().split(" as ")[0].strip() for x in m.group(1).split(",") if x.strip()]
        target = (base_dir / m.group(2)).resolve()
        assert target in exports, f"{label}: unresolved import {m.group(2)}"
        missing = [nm for nm in names if nm not in exports[target]]
        assert not missing, f"{label}: missing exports {missing} in {m.group(2)}"


def main() -> int:
    default_root = pathlib.Path(__file__).resolve().parents[4]
    root = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else default_root

    html_files: list[pathlib.Path] = []
    for rel in ("index.html", "tests.html"):
        p = root / rel
        if p.exists():
            html_files.append(p)
    chapters_dir = root / "chapters"
    if chapters_dir.is_dir():
        html_files.extend(sorted(chapters_dir.glob("*.html")))

    assert html_files, f"No HTML files found under {root}"

    all_ids: set[str] = set()
    total_concepts = 0
    for hp in html_files:
        checker = HtmlChecker(hp.parent)
        checker.feed(hp.read_text(encoding="utf-8"))
        assert not checker.missing, f"{hp.relative_to(root)} missing local assets: {checker.missing}"
        all_ids.update(checker.ids)
        for idx, txt in enumerate(checker.concepts, 1):
            assert txt.count("$") % 2 == 0, f"Unbalanced $ in {hp.relative_to(root)} .concepts-box #{idx}"
        total_concepts += len(checker.concepts)

    print(f"HTML OK: {len(html_files)} file(s), {total_concepts} .concepts-box block(s) with balanced $")

    js_files = sorted((root / "js").rglob("*.js"))
    assert js_files, f"No JS files found under {root / 'js'}"
    exports: dict[pathlib.Path, set[str]] = {}
    for jf in js_files:
        check_js_balance(jf)
        txt = jf.read_text(encoding="utf-8")
        ex = re.findall(r"export\s+(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)", txt)
        assert len(ex) == len(set(ex)), f"Duplicate exports in {jf.relative_to(root)}: {ex}"
        exports[jf.resolve()] = set(ex)

    print(f"JS balance OK: {len(js_files)} file(s)")

    for jf in js_files:
        check_imports(jf.read_text(encoding="utf-8"), jf.parent, str(jf.relative_to(root)), exports)

    tests_html = root / "tests.html"
    if tests_html.exists():
        check_imports(tests_html.read_text(encoding="utf-8"), root, "tests.html", exports)

    print("ES module import/export graph OK: 0 mismatches, 0 unresolved paths")

    missing_dom_ids: list[str] = []
    style_hits: list[str] = []
    total_lines = 0
    for jf in js_files:
        txt = jf.read_text(encoding="utf-8")
        rel = jf.relative_to(root)
        for m in re.finditer(r"document\.getElementById\(\s*['\"]([A-Za-z0-9_-]+)['\"]\s*\)", txt):
            dom_id = m.group(1)
            if dom_id not in all_ids:
                missing_dom_ids.append(f"{rel}: #{dom_id}")
        lines = txt.splitlines()
        total_lines += len(lines)
        for ln, line in enumerate(lines, 1):
            if "style:" in line:
                style_hits.append(f"{rel}:{ln}: {line.strip()}")

    assert not missing_dom_ids, f"Missing HTML IDs referenced by getElementById: {missing_dom_ids}"
    print(f"DOM IDs OK | Total JS lines: {total_lines} | Remaining style: in js/ ({len(style_hits)}):")
    for hit in style_hits:
        print(f"  {hit}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
