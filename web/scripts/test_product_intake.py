"""Offline regression tests. No production credentials or product directories required."""

import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image

from check_library import check, sha256
from product_library import INDEX, read_index, read_products


def run(script, *args):
    return subprocess.run([sys.executable, "-B", str(Path(__file__).with_name(script)), *args],
                          check=True, capture_output=True, text=True).stdout


class ProductIntake(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.product = self.root / "产品素材" / "测试 商品"

    def test_build_supplement_and_revision(self):
        folder = self.product
        run("init_product_library.py", folder)
        source = folder / "来源素材/实拍"
        source.mkdir()
        original = source / "正面.png"
        Image.new("RGB", (300, 240), "blue").save(original)
        (source / "实况.HEIC").write_bytes(b"still")
        (source / "实况.MOV").write_bytes(b"motion")
        batch = self.root / "补图"
        batch.mkdir()
        shutil.copy(original, batch / "重命名.png")
        shutil.copy(original, batch / "重复.png")
        totals = json.loads(run("inventory.py", folder, "来源素材"))["totals"]
        self.assertEqual(totals["heic_mov_pairs"], 1)
        ref = folder / "AI参考图/单图/B01-正面.jpg"
        run("prepare_reference.py", original, ref, "--crop", "20", "20", "220", "220")
        data = read_index(folder)
        item = dict(id="B01", path=ref.relative_to(folder).as_posix(), dimensions=[200, 200],
                    sha256=sha256(ref), source_sha256=sha256(original), color="蓝", view="正面",
                    use_mode="生图主参考", uses=["开箱"], sources=["来源素材/实拍/正面.png"])
        data.update(asset_groups=["product_references"], preview_groups=["product_references"],
                    product_references=[item], page_lookup=[dict(page="开箱", color="蓝", primary=["B01"], optional=[])])
        index = folder / INDEX
        index.write_text(json.dumps(data))
        run("build_preview.py", folder)
        run("init_product_library.py", folder)
        self.assertEqual(check(folder, INDEX), (1, 1))
        report = json.loads(run("inventory.py", batch, ".", "--compare", folder))
        self.assertEqual(report["totals"]["duplicate_files"], 1)
        self.assertEqual(report["captures"][0]["files"][0]["library_matches"][0]["id"], "B01")
        old = sha256(ref)
        item["local_revision"] = {"replaced_sha256": [old]}
        index.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, "已停用"):
            check(folder, INDEX)
        run("prepare_reference.py", original, ref, "--replace", "--crop", "0", "0", "150", "150")
        item.update(sha256=sha256(ref), dimensions=[150, 150])
        index.write_text(json.dumps(data))
        run("build_preview.py", folder)
        self.assertEqual(check(folder, INDEX), (1, 1))

    def test_compress_only_independent_copies(self):
        folder = self.root / "来源素材"
        folder.mkdir()
        photo = folder / "独立.webp"
        Image.effect_noise((2150, 1400), 90).convert("RGB").save(photo, lossless=True)
        self.assertGreater(photo.stat().st_size, 2 * 1024**2)
        paired = folder / "实况.webp"
        shutil.copy(photo, paired)
        before = sha256(paired)
        (folder / "实况.MOV").write_bytes(b"motion")
        run("compress_product_intake.py", self.root, "来源素材/独立.webp", "来源素材/实况.webp")
        self.assertEqual(before, sha256(paired))
        with Image.open(photo) as result:
            self.assertEqual(result.width, 2048)

if __name__ == "__main__":
    unittest.main()
