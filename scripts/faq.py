#!/usr/bin/env python3
"""Keeps the home page's FAQ in step with the FAQ page.

FAQs are edited in the internal site (FAQs), which saves them to the FAQ page
(faq.html). At deploy, after cms.py has written those edits in, this copies the
FAQ page's main list onto the home page and adds the FAQPage structured data
search engines read to the FAQ page.

  python3 scripts/faq.py public/landing-pages
"""
import html
import json
import re
import sys
from pathlib import Path

OPEN = re.compile(r'<div class="faq-list" id="faqList"[^>]*>')


def list_span(page):
    """Start and end of the FAQ list's contents (between its opening and closing div)."""
    m = OPEN.search(page)
    if not m:
        raise SystemExit("couldn't find the FAQ list (id=\"faqList\")")
    depth, pos = 1, m.end()
    for tag in re.finditer(r"<(/?)div\b[^>]*>", page[pos:]):
        depth += -1 if tag.group(1) else 1
        if depth == 0:
            return m.end(), pos + tag.start()
    raise SystemExit("the FAQ list isn't closed")


def text(fragment):
    return html.unescape(re.sub(r"<[^>]+>", "", fragment)).strip()


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    root = Path(argv[1])
    home_path, page_path = root / "index.html", root / "faq.html"
    home, page = home_path.read_text(encoding="utf-8"), page_path.read_text(encoding="utf-8")
    a, b = list_span(page)
    items = re.sub(r'\sdata-cms(?:-[\w-]+)?(?:="[^"]*")?', "", page[a:b]).replace("<bdi>", "").replace("</bdi>", "")
    c, d = list_span(home)
    home_path.write_text(home[:c] + items + home[d:], encoding="utf-8")
    # every question on the FAQ page (the main list and "For Licensees")
    pairs = re.findall(r'class="faq-q"[^>]*>(.*?)<svg.*?class="faq-a"[^>]*>(.*?)</div>', page, re.S)
    data = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": text(q), "acceptedAnswer": {"@type": "Answer", "text": text(ans)}} for q, ans in pairs]}
    ld = '<script type="application/ld+json">%s</script>\n' % json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    page = re.sub(r'<script type="application/ld\+json">.*?</script>\n', "", page, flags=re.S)
    page = page.replace("</head>", ld + "</head>", 1)
    page_path.write_text(page, encoding="utf-8")
    print("faq.html: %d questions; home page FAQ copied from it" % len(pairs))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
