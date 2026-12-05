from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent

PAGES = [
    Path("index.html"),
    Path("pages/portfolio.html"),
    Path("pages/films.html"),
    Path("pages/about.html"),
    Path("pages/contact.html"),
    Path("pages/stories.html"),
    Path("pages/project.html"),
    Path("pages/showreel.html"),
    Path("pages/booking.html"),
    Path("pages/client-guide.html"),
]


def insert_before_closing_tag(content: str, tag: str, snippet: str) -> str:
    pattern = re.compile(rf"</{tag}\s*>", re.IGNORECASE)
    match = list(pattern.finditer(content))
    if not match:
        raise ValueError(f"Could not find </{tag}> in the HTML file")
    last = match[-1]
    return content[:last.start()] + snippet + "\n" + content[last.start():]


def install_page(relative_path: Path) -> bool:
    page_path = ROOT / relative_path
    if not page_path.exists():
        print(f"SKIP (not found): {relative_path.as_posix()}")
        return False

    content = page_path.read_text(encoding="utf-8")
    is_root = relative_path.parent == Path(".")
    css_path = "css/story-motion.css" if is_root else "../css/story-motion.css"
    js_path = "js/public/story-motion.js" if is_root else "../js/public/story-motion.js"

    changed = False

    if "story-motion.css" not in content:
        stylesheet = f'    <link rel="stylesheet" href="{css_path}">'
        content = insert_before_closing_tag(content, "head", stylesheet)
        changed = True

    if "story-motion.js" not in content:
        script = f'\n<script src="{js_path}"></script>'
        content = insert_before_closing_tag(content, "body", script)
        changed = True

    if changed:
        page_path.write_text(content, encoding="utf-8", newline="")
        print(f"UPDATED: {relative_path.as_posix()}")
    else:
        print(f"ALREADY INSTALLED: {relative_path.as_posix()}")

    return changed


def main() -> None:
    css_file = ROOT / "css/story-motion.css"
    js_file = ROOT / "js/public/story-motion.js"

    if not css_file.exists() or not js_file.exists():
        raise SystemExit(
            "Patch files are missing. Extract the css/ and js/ folders into the project root first."
        )

    print("Installing ZIRIA editorial text and image motion...\n")
    changed_count = sum(install_page(page) for page in PAGES)
    print(f"\nComplete. {changed_count} HTML page(s) updated.")
    print("No HTML structure, database, or existing form logic was replaced.")


if __name__ == "__main__":
    main()
