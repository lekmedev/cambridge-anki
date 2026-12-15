#!/usr/bin/env python3
"""Trích token thiết kế từ CSS bundle của quizlet.com.

Cách dùng:
    # tải bundle (site chặn curl trực tiếp, nhưng asset host thì không):
    curl -s -A "Mozilla/5.0 ... Chrome/131" -o /tmp/qz.css \
      https://assets.quizlet.com/_next/static/css/8defa9395a5d120c.css
    python3 scripts/qz-tokens.py /tmp/qz.css

In ra: thang màu, font-family, thang spacing (tần suất), radius, shadow, line-height,
và rule của các class component chính (ButtonBase, SiteHeaderSearchInput, ...).
"""
import collections
import re
import sys

PATS = {
    "màu hex": r"#[0-9a-fA-F]{3,8}\b",
    "font-family": r"font-family:([^;}]+)",
    "font-size": r"font-size:\s*([^;}]+)",
    "font-weight": r"font-weight:\s*([^;}]+)",
    "line-height": r"line-height:\s*([^;}]+)",
    "border-radius": r"border-radius:\s*([^;}]+)",
    "padding": r"padding:\s*([^;}]+)",
    "padding-x/y": r"padding-(?:top|bottom|left|right):\s*([^;}]+)",
    "margin": r"margin:\s*([^;}]+)",
    "gap": r"gap:\s*([^;}]+)",
    "box-shadow": r"box-shadow:\s*([^;}]+)",
}

COMPONENTS = ["AssemblyButtonBase", "SiteHeaderSearchInput", "SiteHeaderLogo", "AssemblyLabel"]


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    css = open(sys.argv[1], encoding="utf-8", errors="ignore").read()
    print(f"# {sys.argv[1]} ({len(css)} bytes)\n")

    root = re.search(r":root\{(.*?)\}", css, re.S)
    if root:
        print("## :root")
        for decl in root.group(1).split(";"):
            if decl.strip():
                print("  " + decl.strip())
        print()

    for name, pat in PATS.items():
        c = collections.Counter(re.findall(pat, css)).most_common(15)
        print(f"## {name}")
        for val, n in c:
            print(f"  {n:4d}  {val}")
        print()

    for kw in COMPONENTS:
        rules = re.findall(r"\.([A-Za-z0-9_-]*" + kw + r"[A-Za-z0-9_-]*)\{([^}]*)\}", css)
        print(f"## .*{kw}* ({len(rules)} rule)")
        for cls, body in rules[:8]:
            print(f"  .{cls} {{ {body} }}")
        print()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
