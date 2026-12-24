"""Copy SITE_URL from js/config.js into the social-sharing <meta> tags.

Social sites (WhatsApp, Facebook...) don't run JavaScript, so the full site
address has to be written into the HTML itself. js/config.js stays the single
place where you set it; this script copies it into the marked block of every
HTML page and into robots.txt.

Run from the project folder:   python scripts/apply_site_url.py
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

config = (ROOT / "js" / "config.js").read_text(encoding="utf-8")
m = re.search(r'SITE_URL:\s*"([^"]+)"', config)
if not m:
    sys.exit("Could not find SITE_URL in js/config.js")
url = m.group(1).strip()
if not re.fullmatch(r"https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/-]*)?", url):
    sys.exit(f"SITE_URL doesn't look like a valid https address: {url}")
if not url.endswith("/"):
    url += "/"

BLOCK = re.compile(r"(<!-- SITE_URL:START[^>]*-->)(.*?)(\s*<!-- SITE_URL:END -->)", re.S)


def block_for(page: str) -> str:
    page_url = url if page == "index.html" else url + page
    return (
        f'\n  <link rel="canonical" href="{page_url}">'
        f'\n  <meta property="og:url" content="{page_url}">'
        f'\n  <meta property="og:image" content="{url}assets/og-image.png">'
        f'\n  <meta name="twitter:image" content="{url}assets/og-image.png">'
    )


changed = []
for html in sorted(ROOT.glob("*.html")):
    text = html.read_text(encoding="utf-8")
    if not BLOCK.search(text):
        continue
    new = BLOCK.sub(lambda mm: mm.group(1) + block_for(html.name) + mm.group(3), text)
    if new != text:
        html.write_text(new, encoding="utf-8", newline="\n")
        changed.append(html.name)

robots = ROOT / "robots.txt"
robots_text = f"User-agent: *\nDisallow: /admin.html\nSitemap: {url}sitemap.xml\n"
sitemap = ROOT / "sitemap.xml"
sitemap_text = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    f"  <url><loc>{url}</loc></url>\n"
    "</urlset>\n"
)
for f, t in ((robots, robots_text), (sitemap, sitemap_text)):
    if not f.exists() or f.read_text(encoding="utf-8") != t:
        f.write_text(t, encoding="utf-8", newline="\n")
        changed.append(f.name)

print(f"SITE_URL = {url}")
print("Updated: " + (", ".join(changed) if changed else "nothing (already up to date)"))
