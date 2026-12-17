#!/usr/bin/env python3
"""Says whether the website needs a rebuild because a scheduled blog post has gone live.

Compares the posts the public can read in Supabase with the post pages in the
live sitemap. Run by deploy.yml on its timer; prints due=yes or due=no.
"""
import re
import sys
import time
import urllib.request

from blog import SITE, SLUG, fetch_posts


def main():
    try:
        slugs = {p["slug"] for p in fetch_posts() if SLUG.match(p.get("slug") or "")}
        url = "%s/sitemap.xml?t=%d" % (SITE, time.time())
        with urllib.request.urlopen(url, timeout=20) as r:
            built = set(re.findall(r"/posts/([a-z0-9-]+)</loc>", r.read().decode("utf-8")))
    except OSError as err:   # try again on the next run
        print("couldn't check: %s" % err, file=sys.stderr)
        print("due=no")
        return
    waiting = slugs - built
    print("waiting for a page: %s" % (", ".join(sorted(waiting)) or "none"), file=sys.stderr)
    print("due=yes" if waiting else "due=no")


if __name__ == "__main__":
    main()
