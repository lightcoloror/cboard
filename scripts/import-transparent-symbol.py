"""Prepare local symbol files and validate them with the repository gate."""

import argparse
from decimal import Decimal, InvalidOperation
from pathlib import Path
import os
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
from xml.dom import Node, minidom
from xml.parsers.expat import ExpatError

from PIL import Image, ImageChops, ImageDraw, ImageOps


EXTENSIONS = {".svg", ".png", ".jpg", ".jpeg", ".webp"}
SVG_NAMESPACE = "http://www.w3.org/2000/svg"
WHITE_FILLS = {"white", "#fff", "#ffffff", "rgb(255,255,255)"}
RECT_ATTRIBUTES = {
    "id", "x", "y", "width", "height", "fill", "opacity", "fill-opacity",
    "stroke", "rx", "ry", "style",
}


def canvas_rect(root, rect):
    if rect.namespaceURI != SVG_NAMESPACE or rect.localName != "rect":
        return False
    attrs = dict(rect.attributes.items())
    if attrs.keys() - RECT_ATTRIBUTES:
        return False
    for declaration in attrs.pop("style", "").split(";"):
        if declaration.strip():
            name, _, value = declaration.partition(":")
            if name.strip() not in {"fill", "opacity", "fill-opacity", "stroke"}:
                return False
            attrs[name.strip()] = value.strip()
    if (
        re.sub(r"\s+", "", attrs.get("fill", "").lower()) not in WHITE_FILLS
        or attrs.get("stroke", "none") != "none"
    ):
        return False

    def number(value):
        result = Decimal(value.removesuffix("px"))
        if not result.is_finite():
            raise InvalidOperation
        return result

    try:
        if any(number(attrs.get(key, "1")) != 1 for key in ("opacity", "fill-opacity")):
            return False
        if any(number(attrs.get(key, "0")) != 0 for key in ("rx", "ry")):
            return False
        if root.hasAttribute("viewBox"):
            left, top, width, height = map(number, re.split(r"[\s,]+", root.getAttribute("viewBox").strip()))
        else:
            left = top = Decimal(0)
            width = height = None
        for key, expected, percent, default in (
            ("x", left, "0%", "0"),
            ("y", top, "0%", "0"),
            ("width", width, "100%", ""),
            ("height", height, "100%", ""),
        ):
            value = attrs.get(key, default)
            if value == percent and (key in {"width", "height"} or expected == 0):
                continue
            if expected is None:
                expected = number(root.getAttribute(key))
            if number(value) != expected:
                return False
    except (InvalidOperation, ValueError):
        return False
    return True


def prepare_svg(source, target):
    original = source.read_bytes()
    doc = minidom.parseString(original)
    root = doc.documentElement
    # CSS, inherited render modifiers and references make static removal ambiguous.
    skip = (
        root.namespaceURI != SVG_NAMESPACE
        or root.localName != "svg"
        or doc.getElementsByTagNameNS(SVG_NAMESPACE, "style")
        or any(root.hasAttribute(attr) for attr in (
            "style", "transform", "stroke", "opacity", "fill-opacity", "filter",
            "mask", "clip-path", "visibility", "display",
        ))
    )
    changed = False
    if not skip:
        for child in list(root.childNodes):
            if child.nodeType != Node.ELEMENT_NODE:
                continue
            if child.namespaceURI == SVG_NAMESPACE and child.localName in {"title", "desc", "defs", "metadata"}:
                continue
            if not canvas_rect(root, child):
                break
            rect_id = child.getAttribute("id")
            if rect_id and doc.toxml().count("#" + rect_id):
                break
            root.removeChild(child)
            changed = True
    target.write_bytes(doc.toxml(encoding="utf-8") if changed else original)


def prepare_bitmap(source, target):
    with Image.open(source) as original:
        if getattr(original, "is_animated", False):
            raise ValueError("animated images are unsupported")
        width, height = original.size
        if width * height > 16777216 or max(width, height) > 8192:
            raise ValueError("image exceeds the transparency gate size limit")
        image = ImageOps.exif_transpose(original).convert("RGBA")
    width, height = image.size
    red, green, blue, alpha = image.split()
    corners = ((0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1))
    if any(alpha.getpixel(point) for point in corners):
        # Connect only light, opaque pixels to the outside. Closed outlines
        # isolate white details from the flood fill, even with JPEG compression.
        lightest_floor = ImageChops.darker(ImageChops.darker(red, green), blue)
        white = lightest_floor.point(lambda value: 255 if value >= 245 else 0)
        opaque = alpha.point(lambda value: 255 if value == 255 else 0)
        mask = Image.new("L", (width + 2, height + 2), 255)
        mask.paste(ImageChops.darker(white, opaque), (1, 1))
        ImageDraw.floodfill(mask, (0, 0), 128)
        outside = mask.crop((1, 1, width + 1, height + 1)).point(
            lambda value: 255 if value == 128 else 0
        )
        image.putalpha(ImageChops.subtract(alpha, outside))
    if image.getbbox() is None:
        raise ValueError("image has no visible subject")
    image.save(target, format="PNG")


def import_symbols(source, output_dir):
    candidates = sorted(source.iterdir()) if source.is_dir() else [source]
    sources = [file for file in candidates if file.is_file() and file.suffix.lower() in EXTENSIONS]
    if not sources:
        raise ValueError("no supported SVG, PNG, JPG or WEBP inputs")
    output_dir.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".transparent-", dir=output_dir) as temp:
        staging = Path(temp)
        outputs = {}
        for file in sources:
            svg = file.suffix.lower() == ".svg"
            name = file.stem + (".svg" if svg else ".png")
            target = output_dir / name
            if name.casefold() in outputs or os.path.lexists(target):
                raise ValueError(f"output already exists or collides: {target}")
            outputs[name.casefold()] = name
            try:
                (prepare_svg if svg else prepare_bitmap)(file, staging / name)
            except (OSError, ValueError, ExpatError) as error:
                raise ValueError(f"{file}: {error}") from error
        checker = Path(__file__).with_name("check-symbol-transparency.cjs")
        result = subprocess.run(["node", str(checker), "--directory", str(staging)], check=False)
        if result.returncode:
            return result.returncode
        created = []
        try:
            for name in outputs.values():
                target = output_dir / name
                # Exclusive creation keeps original assets safe even if another
                # process publishes the same name while the gate is running.
                with target.open("xb") as destination:
                    created.append(target)
                    with (staging / name).open("rb") as verified:
                        shutil.copyfileobj(verified, destination)
        except OSError:
            for target in created:
                target.unlink()
            raise
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="image file or flat directory")
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    try:
        return import_symbols(args.source, args.output_dir)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
