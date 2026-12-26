"""Add ?v=<hash of the file> to the site's own css/js links in the HTML pages.

Browsers keep old copies of files. A new hash is a new address, so after an update
everyone gets the new files at once. Run before every commit that changes css/ or js/:
    python scripts/stamp_versions.py
"""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LINK = re.compile(r'((?:src|href)=")((?:js|css)/[^"?]+)(?:\?v=[0-9a-f]+)?(")')


def stamp(m):
    data = (ROOT / m[2]).read_bytes().replace(b"\r\n", b"\n")
    return f"{m[1]}{m[2]}?v={hashlib.sha1(data).hexdigest()[:8]}{m[3]}"


for name in ("index.html", "about.html", "rights.html", "stats.html", "admin.html"):
    page = ROOT / name
    old = page.read_bytes().decode("utf-8")
    new = LINK.sub(stamp, old)
    if new != old:
        page.write_bytes(new.encode("utf-8"))
        print("updated", name)
