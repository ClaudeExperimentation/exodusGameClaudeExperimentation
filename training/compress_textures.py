"""Convert the 2K PNG texture set to 1K WebP for the web build (needs Pillow).

The originals under static/assets are left alone. The renderer redirects
texture requests to the compressed copies.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "static"
OUT = ROOT / "exodus" / "textures"

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for source in sorted((ROOT / "assets").glob("*/*.png")):
        image = Image.open(source)
        image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
        image.thumbnail((1024, 1024), Image.LANCZOS)
        quality = 90 if "Normal" in source.name else 82
        target = OUT / (source.stem + ".webp")
        image.save(target, quality=quality, method=6)
        print(f"{source.name}: {source.stat().st_size >> 10} KB -> {target.stat().st_size >> 10} KB")
