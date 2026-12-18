#!/usr/bin/env python3
"""Builds a real page for each published blog post.

Runs at deploy, after cms.py. For every published post in Supabase it writes
posts/<slug>.html from post.html, with the post's title, description, share
image and article already in the HTML, then lists those pages in sitemap.xml.
It also draws the post cards on the kiosk pages and the ROI calculator (the
posts picked for each page are in its data-posts attribute, put there by cms.py).
Search engines and social networks read these without running any JavaScript.

If Supabase can't be reached the deploy stops and the current site stays up.

  python3 scripts/blog.py public/landing-pages
  python3 scripts/blog.py <dir> --posts file.json    (test with local posts)
"""
import html
import html.parser
import json
import re
import shutil
import sys
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

SITE = "https://www.poweredbypfx.com"
SUPABASE_URL = "https://rhzhdtlmzogkfcgocdqk.supabase.co"
SUPABASE_KEY = "sb_publishable_sVcjNjTarvQlkZp_vFd2sA_m8YzBC-R"  # public, read-only
SLUG = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


def esc(value):
    return html.escape(str(value or ""), quote=True)


# ---- post bodies are HTML typed into the internal tool. Only normal formatting
# survives; scripts, embeds, styles, event handlers and javascript: links are
# dropped, so a hijacked editor account can't run code on the public site.
# Keep in step with cleanBody() in post.html.
ALLOWED = {"p", "br", "h2", "h3", "h4", "b", "strong", "i", "em", "u", "s", "sub", "sup",
           "ul", "ol", "li", "a", "img", "blockquote", "figure", "figcaption", "hr",
           "code", "pre", "table", "thead", "tbody", "tr", "th", "td"}
VOID = {"br", "img", "hr"}
DROP_WITH_CONTENT = {"script", "style", "iframe", "object", "embed", "template", "svg",
                     "math", "noscript", "textarea", "select", "head", "title"}
ATTRS = {"a": {"href", "title"}, "img": {"src", "alt", "width", "height", "title"},
         "th": {"colspan", "rowspan"}, "td": {"colspan", "rowspan"}}
# http(s), mailto, tel, or a path on this site; anything else with a ":" before
# the first "/" (javascript:, data:, vbscript:) is refused
SCHEME = re.compile(r"^([a-z][a-z0-9+.-]*):", re.I)


def safe_url(url, img=False):
    url = re.sub(r"[\x00-\x20\x7f]", "", url or "")
    m = SCHEME.match(url)
    if not url or (m and m.group(1).lower() not in (("http", "https") if img else ("http", "https", "mailto", "tel"))):
        return None
    return url


class _Cleaner(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.open, self.skip = [], [], 0

    def handle_starttag(self, tag, attrs):
        if tag in DROP_WITH_CONTENT:
            self.skip += 1
            return
        if self.skip or tag not in ALLOWED:
            return
        keep = []
        for name, value in attrs:
            if name not in ATTRS.get(tag, ()):
                continue
            if name in ("href", "src"):
                value = safe_url(value, img=(name == "src"))
                if value is None:
                    continue
            keep.append(' %s="%s"' % (name, esc(value)))
        self.out.append("<%s%s>" % (tag, "".join(keep)))
        if tag not in VOID:
            self.open.append(tag)

    def handle_startendtag(self, tag, attrs):
        if tag in DROP_WITH_CONTENT:
            return
        self.handle_starttag(tag, attrs)
        if tag not in VOID and self.open and self.open[-1] == tag:
            self.open.pop()
            self.out.append("</%s>" % tag)

    def handle_endtag(self, tag):
        if tag in DROP_WITH_CONTENT:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip or tag not in self.open:
            return
        while self.open:               # close anything left open inside it
            t = self.open.pop()
            self.out.append("</%s>" % t)
            if t == tag:
                break

    def handle_data(self, data):
        if not self.skip:
            self.out.append(html.escape(data, quote=False).replace("\xa0", "&nbsp;"))


def clean_body(body):
    c = _Cleaner()
    c.feed(body or "")
    c.close()
    return "".join(c.out) + "".join("</%s>" % t for t in reversed(c.open))


def opening(body):
    """The start of the post, for the description when there's no summary."""
    text = re.sub(r"<(h[2-4]|table)\b.*?</\1>", " ", clean_body(body), flags=re.S)
    text = " ".join(html.unescape(re.sub(r"<[^>]*>", " ", text)).split())
    return re.sub(r"\s+\S*$", "", text[:155]) + "…" if len(text) > 155 else text


def absolute(url):
    return url if re.match(r"https?://", url) else SITE + "/" + url.lstrip("/")


def nice_date(iso):
    d = date.fromisoformat(iso[:10])
    return f"{d:%B} {d.day}, {d.year}"


def fetch_posts():
    url = SUPABASE_URL + "/rest/v1/posts?status=eq.published&select=*&order=date.desc"
    req = urllib.request.Request(url, headers={"apikey": SUPABASE_KEY})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def set_tag(page, pattern, new):
    page, found = re.subn(pattern, lambda _: new, page, count=1)
    if not found:
        raise SystemExit("post.html is missing a tag this build needs: " + pattern)
    return page


def set_meta(page, attr, name, value):
    return set_tag(page, r'<meta %s="%s" content="[^"]*">' % (attr, re.escape(name)),
                   '<meta %s="%s" content="%s">' % (attr, name, esc(value)))


def headings(body):
    """Gives each section heading an id and returns the body and the
    "On this page" links (same rules as the script in post.html)."""
    toc, used = [], {}

    def add_id(m):
        inner = m.group(1)
        text = html.unescape(re.sub(r"<[^>]*>", "", inner)).replace("\xa0", " ").strip()
        key = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60] or "section"
        used[key] = used.get(key, 0) + 1
        if used[key] > 1:
            key += "-%d" % used[key]
        toc.append('<a href="#%s"><span>%s</span></a>' % (key, esc(text)))
        return '<h2 id="%s">%s</h2>' % (key, inner)

    return re.sub(r"<h2>(.*?)</h2>", add_id, body, flags=re.S), toc


TEAM_DIR = Path(".")  # set in main() to <site>/Images/team


def article(post, posts):
    body, toc = headings(clean_body(post.get("body")) or "<p>%s</p>" % esc(post.get("excerpt")))
    # wide tables scroll sideways inside this box (same as post.html)
    body = (body.replace("<table>", '<div class="bp-table" tabindex="0" role="region" aria-label="Table"><table>')
            .replace("</table>", "</table></div>"))
    words = len(re.sub(r"<[^>]*>", " ", body).split())
    chips = "".join("<span>%s</span>" % esc(t) for t in post.get("tags") or [])
    chips += "<span>%d min read</span>" % max(1, round(words / 220))
    lede = '<p class="bp-lede">%s</p>' % esc(post["excerpt"]) if post.get("excerpt") else ""
    image = ""
    if post.get("image") and safe_url(post["image"], img=True):
        image = '<img src="%s" alt="%s">' % (esc(post["image"]), esc(post.get("image_alt") or post["title"]))
    out = ('<header class="bp-cover">%s<div class="bp-cover-text"><h1>%s</h1>%s<div class="bp-chips">%s</div></div></header>'
           % (image, esc(post["title"]), lede, chips))
    author = post.get("author") or "PFX Team"
    side = ""
    if len(toc) > 1:
        side += ('<div class="bp-side-block bp-toc-block"><p class="bp-side-label">On this page</p>'
                 '<nav class="bp-toc">%s</nav></div>' % "".join(toc))
    # recommended posts: ones sharing a tag first, then the newest (same as post.html)
    tags = set(post.get("tags") or [])
    others = [p for p in posts if p["slug"] != post["slug"]]
    recs = []
    for p in [p for p in others if tags & set(p.get("tags") or [])] + others:
        if p not in recs:
            recs.append(p)
    recs = recs[:3]
    if recs:
        items = ""
        for p in recs:
            img = ('<img src="%s" alt="" loading="lazy">' % esc(p["image"])
                   if p.get("image") and safe_url(p["image"], img=True) else "")
            tag = '<span class="bp-recs-tag">%s</span>' % esc(p["tags"][0]) if p.get("tags") else ""
            items += ('<li><a href="/posts/%s"><span class="bp-recs-ph">%s</span><span>%s'
                      '<span class="bp-recs-t"><span>%s</span></span></span></a></li>'
                      % (p["slug"], img, tag, esc(p["title"])))
        side += ('<div class="bp-side-block"><p class="bp-side-label">More From the Blog</p>'
                 '<ul class="bp-recs">%s</ul></div>' % items)
    # authors on the About page's team get their photo
    photo = re.sub(r"[^a-z0-9]+", "-", author.lower()).strip("-")
    photo = '<img src="/Images/team/%s.webp" alt="">' % photo if (TEAM_DIR / (photo + ".webp")).is_file() else ""
    side += ('<div class="bp-side-block"><p class="bp-side-label">Written by</p><div class="bp-author">'
             '<span class="bp-avatar">%s%s</span><div><b>%s</b>%s</div></div></div>'
             % (esc(author[:1].upper()), photo, esc(author),
                "<small>%s</small>" % esc(nice_date(post["date"])) if post.get("date") else ""))
    side += '<div class="bp-side-block" data-pfx-news></div>'  # newsletter sign-up, filled in by pfx-site.js
    out += '<div class="bp-layout"><article class="bp-article">%s</article><aside class="bp-side">%s</aside></div>' % (body, side)
    others = [p for p in others if p not in recs][:3]  # the bottom list skips the sidebar's picks
    if others:
        items = "".join('<li><a href="/posts/%s"><b>%s</b><span>%s</span></a></li>' % (
            p["slug"], esc(p["title"]), esc(nice_date(p["date"])) if p.get("date") else "") for p in others)
        out += ('<section class="bp-more" aria-label="More posts"><div class="bp-more-head">'
                "<h2>More From the Blog</h2></div><ul>%s</ul></section>" % items)
    return out


def structured_data(post, title, description, url, image):
    data = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "headline": post["title"],
        "description": description,
        "image": image,
        "datePublished": post.get("date"),
        "dateModified": (post.get("updated_at") or post.get("date") or "")[:10],
        "author": {"@type": "Organization", "name": post.get("author") or "PFX Team"},
        "publisher": {"@type": "Organization", "name": "PFX",
                      "logo": {"@type": "ImageObject", "url": SITE + "/assets/pfx-light.png"}},
        "mainEntityOfPage": url,
    }
    return json.dumps(data, ensure_ascii=False).replace("</", "<\\/")


def build_page(template, post, posts):
    url = "%s/posts/%s" % (SITE, post["slug"])
    title = post.get("seo_title") or post["title"] + " | PFX Blog"
    description = post.get("seo_description") or post.get("excerpt") or opening(post.get("body"))
    page = template.replace("<head>", '<head>\n<base href="/">', 1)
    page = set_tag(page, r"<title>[^<]*</title>", "<title>%s</title>" % esc(title))
    page = set_tag(page, r'<link rel="canonical" href="[^"]*">', '<link rel="canonical" href="%s">' % url)
    page = set_meta(page, "name", "description", description)
    page = set_meta(page, "property", "og:type", "article")
    page = set_meta(page, "property", "og:title", title)
    page = set_meta(page, "property", "og:description", description)
    page = set_meta(page, "property", "og:url", url)
    page = set_meta(page, "name", "twitter:title", title)
    page = set_meta(page, "name", "twitter:description", description)
    image = re.search(r'<meta property="og:image" content="([^"]*)">', page).group(1)
    if post.get("image") and safe_url(post["image"], img=True):
        image = absolute(post["image"])
        page = set_meta(page, "property", "og:image", image)
        page = set_meta(page, "name", "twitter:image", image)
        page = set_meta(page, "property", "og:image:alt", post.get("image_alt") or post["title"])
        page = re.sub(r'<meta property="og:image:(width|height)" content="[^"]*">\n?', "", page)
    extra = '<script type="application/ld+json">%s</script>\n' % structured_data(post, title, description, url, image)
    if post.get("date"):
        extra = '<meta property="article:published_time" content="%s">\n' % esc(post["date"]) + extra
    page = page.replace("</head>", extra + "</head>", 1)
    return page.replace("</main>", article(post, posts) + "</main>", 1)


BOX = re.compile(r'(<section\b[^>]*?) data-posts-box hidden>(.*?)</section>', re.S)
PICKS = re.compile(r'<ul class="pp-posts" data-posts="([^"]*)"></ul>')


def picked_posts(root, posts):
    """Fills each page's "From The Blog" row. Posts that aren't live are left out;
    a row with none left goes away."""
    by_slug = {p["slug"]: p for p in posts}

    def card(p):
        img = ('<img src="%s" alt="" loading="lazy">' % esc(p["image"])
               if p.get("image") and safe_url(p["image"], img=True) else "")
        tag = "<small>%s</small>" % esc(p["tags"][0]) if p.get("tags") else "<small></small>"
        return '<li><a href="/posts/%s"><span class="ph">%s</span>%s<b>%s</b></a></li>' % (p["slug"], img, tag, esc(p["title"]))

    def box(m):
        ul = PICKS.search(m.group(2))
        if not ul:
            raise SystemExit("a data-posts-box section has no post list")
        cards = [card(by_slug[s]) for s in dict.fromkeys(ul.group(1).split(",")) if s in by_slug][:3]
        if not cards:
            return ""
        body = m.group(2).replace(ul.group(0), '<ul class="pp-posts">%s</ul>' % "".join(cards))
        return m.group(1) + ">" + body + "</section>"

    for path in sorted(root.glob("*.html")):
        page = path.read_text(encoding="utf-8")
        if " data-posts-box hidden>" in page:
            path.write_text(BOX.sub(box, page), encoding="utf-8")


def update_sitemap(path, posts):
    xml = path.read_text(encoding="utf-8")
    old = re.compile(r"[ \t]*<url>\s*<loc>[^<]*/posts?(?:\?p=|/)[^<]*</loc>.*?</url>\n", re.S)
    first = old.search(xml)
    at = first.start() if first else xml.index("</urlset>")
    entries = "".join(
        "  <url>\n    <loc>%s/posts/%s</loc>\n    <lastmod>%s</lastmod>\n    <changefreq>monthly</changefreq>\n  </url>\n"
        % (SITE, p["slug"], (p.get("updated_at") or p.get("date"))[:10]) for p in posts)
    xml = old.sub("", xml[:at]) + entries + old.sub("", xml[at:])
    path.write_text(xml, encoding="utf-8")


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    root = Path(argv[1])
    if "--posts" in argv:
        posts = json.loads(Path(argv[argv.index("--posts") + 1]).read_text(encoding="utf-8"))
    else:
        try:
            posts = fetch_posts()
        except (urllib.error.URLError, OSError) as err:
            print("Couldn't read blog posts from Supabase: %s" % err)
            return 1
    posts = [p for p in posts if SLUG.match(p.get("slug") or "")]
    if not posts:
        print("no published posts in Supabase, so the built-in blog stays as it is")
        return 0
    global TEAM_DIR
    TEAM_DIR = root / "Images" / "team"
    template = (root / "post.html").read_text(encoding="utf-8")
    folder = root / "posts"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir()
    for post in posts:
        (folder / (post["slug"] + ".html")).write_text(build_page(template, post, posts), encoding="utf-8")
    update_sitemap(root / "sitemap.xml", posts)
    picked_posts(root, posts)
    print("built %d post pages" % len(posts))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
