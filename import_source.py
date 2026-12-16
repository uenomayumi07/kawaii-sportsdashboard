"""Import the Sports Analytics theme source into this repository.

This helper is used once by the temporary GitHub Actions workflow and then
deletes itself together with the workflow file.
"""

from pathlib import Path
import re
import shutil
import urllib.request

BASE = "https://sportsdashboard.nekoweb.org/"

JS_FILES = [
    "kelly-optimizer.js",
    "import-export.js",
    "sport-models.js",
    "prop-calibration.js",
    "ml-ratings.js",
    "sim-models.js",
    "quant-engine.js",
    "espn-historical-odds.js",
    "data-feeds.js",
    "compliance-credits.js",
    "backtest-harness.js",
    "app-renderers.js",
    "dashboard-i18n.js",
    "ledger-controller.js",
    "app-ui.js",
    "wasm-bridge.js",
    "quant-worker.js",
]

VENDOR_FILES = {
    "vendor/tailwindcss.js": "https://cdn.tailwindcss.com/3.4.17",
    "vendor/chart.umd.min.js": "https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js",
}

NAV_FIX = """    /* Show the bottom tab bar only in phone layout or when Mobile View is on */
    #mobileBottomNav { display: none !important; }
    @media (max-width: 767px) {
      #mobileBottomNav { display: flex !important; }
      body { padding-bottom: 64px; }
    }
    body.mobile-view #mobileBottomNav { display: flex !important; }
    body.mobile-view { padding-bottom: 64px; }
"""


def download(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as response:
        return response.read()


def clean_host_markup(html: str) -> str:
    html = re.sub(
        r'<script src="/\.nekoweb-api/static/site\.js" defer></script>\s*', "", html
    )
    html = re.sub(
        r'<a href="https://sportsdashboard\.nekoweb\.org/cdn-cgi/content\?[^"]*"[^>]*></a>\s*',
        "",
        html,
        flags=re.DOTALL,
    )
    return html


def main() -> None:
    root = Path.cwd()

    for name in JS_FILES:
        (root / name).write_bytes(download(BASE + name))

    for name in ["manifest.webmanifest", "sw.js"]:
        (root / name).write_bytes(download(BASE + name))

    offline = clean_host_markup(download(BASE + "offline.html").decode("utf-8"))
    (root / "offline.html").write_text(offline, encoding="utf-8")

    index = clean_host_markup(download(BASE + "index.html").decode("utf-8"))
    index = index.replace(
        "https://cdn.tailwindcss.com/3.4.17", "./vendor/tailwindcss.js"
    )
    index = index.replace(
        "https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js",
        "./vendor/chart.umd.min.js",
    )
    needle = (
        "    .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; "
        "-webkit-overflow-scrolling: touch; }\n"
    )
    if needle not in index:
        raise RuntimeError("Style anchor not found in index.html")
    index = index.replace(needle, needle + NAV_FIX, 1)
    (root / "index.html").write_text(index, encoding="utf-8")

    vendor_dir = root / "vendor"
    vendor_dir.mkdir(exist_ok=True)
    for name, url in VENDOR_FILES.items():
        (root / name).write_bytes(download(url))

    # Remove the temporary import helper and its workflow.
    for name in ["import_source.py", ".github/workflows/import-source.yml"]:
        path = root / name
        if path.exists():
            path.unlink()
    github_dir = root / ".github"
    if github_dir.exists():
        shutil.rmtree(github_dir)

    print("Imported site source into", root)


if __name__ == "__main__":
    main()
