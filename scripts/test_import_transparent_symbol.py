import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from xml.dom import minidom

from PIL import Image, ImageDraw


SCRIPTS = Path(__file__).resolve().parent


class ImportTransparentSymbolTest(unittest.TestCase):
    def run_import(self, source, output):
        return subprocess.run(
            [sys.executable, str(SCRIPTS / "import-transparent-symbol.py"),
             str(source), "--output-dir", str(output)],
            capture_output=True,
        )

    def test_batch_clears_white_backgrounds_and_preserves_white_details(self):
        with TemporaryDirectory() as temp:
            source = Path(temp) / "incoming"
            source.mkdir()
            output = Path(temp) / "prepared"
            bitmap = Image.new("RGB", (40, 40), "white")
            ImageDraw.Draw(bitmap).rectangle((8, 8, 31, 31), outline="black", width=4)
            for name in ("card.png", "photo.jpg", "reference.webp"):
                bitmap.save(source / name)
            (source / "vector.svg").write_text(
                '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">'
                '<rect width="100%" height="100%" style="fill: rgb(255, 255, 255)"/>'
                '<rect x="8" y="8" width="24" height="24" fill="black"/>'
                '<rect x="12" y="12" width="16" height="16" fill="white"/>'
                '</svg>',
                encoding="utf-8",
            )

            result = self.run_import(source, output)
            self.assertEqual(result.returncode, 0, result.stderr)
            for name in ("card.png", "photo.png", "reference.png"):
                with Image.open(output / name) as image:
                    self.assertEqual(image.mode, "RGBA")
                    for corner in ((0, 0), (39, 0), (0, 39), (39, 39)):
                        self.assertEqual(image.getpixel(corner)[3], 0)
                    self.assertEqual(image.getpixel((20, 20)), (255, 255, 255, 255))
            svg = minidom.parse(str(output / "vector.svg"))
            rects = svg.getElementsByTagName("rect")
            self.assertEqual([rect.getAttribute("fill") for rect in rects], ["black", "white"])
            gate = subprocess.run(
                ["node", str(SCRIPTS / "check-symbol-transparency.cjs"), "--directory", str(output)],
                capture_output=True,
            )
            self.assertEqual(gate.returncode, 0, gate.stderr)

    def test_single_file_failing_gate_is_not_published(self):
        with TemporaryDirectory() as temp:
            source = Path(temp) / "opaque.png"
            output = Path(temp) / "prepared"
            Image.new("RGB", (20, 20), "red").save(source)

            result = self.run_import(source, output)

            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertEqual(list(output.iterdir()), [])
            with Image.open(source) as image:
                self.assertEqual(image.getpixel((0, 0)), (255, 0, 0))


if __name__ == "__main__":
    unittest.main()
