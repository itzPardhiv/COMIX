import os
import shutil
import subprocess
import tarfile
import zipfile
from PIL import Image, ImageDraw, ImageFont

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FIXTURES_DIR = os.path.join(BASE_DIR, "fixtures")
PAGES_SRC_DIR = os.path.join(FIXTURES_DIR, "_raw_pages")
RAR_EXE = r"C:\Program Files\WinRAR\Rar.exe"
# 7-Zip 24.09 (WebAssembly build) from the project's own dependencies
SEVEN_Z_CMD = ["node", os.path.join(os.path.dirname(BASE_DIR), "node_modules", "7z-wasm", "cli.js")]

PALETTE = [
    ((18, 24, 38), (245, 158, 11), "NIGHT WATCH"),
    ((28, 18, 36), (236, 72, 153), "NEON ALLEY"),
    ((16, 34, 28), (52, 211, 153), "SECTOR SEVEN"),
    ((38, 20, 18), (248, 113, 113), "SOLAR FLARE"),
    ((20, 26, 40), (96, 165, 250), "ORBITAL"),
    ((30, 26, 18), (251, 191, 36), "EPILOGUE"),
]


def draw_comic_page(page_num: int, total: int, width=900, height=1320) -> Image.Image:
    bg, accent, label = PALETTE[(page_num - 1) % len(PALETTE)]
    img = Image.new("RGB", (width, height), (14, 14, 18))
    draw = ImageDraw.Draw(img)

    # Outer white comic page border
    draw.rectangle([28, 28, width - 28, height - 28], fill=(242, 240, 234))

    # Top wide cinematic panel
    draw.rectangle([54, 54, width - 54, 480], fill=bg, outline=(18, 18, 22), width=6)
    draw.ellipse([120, 120, 340, 340], fill=accent)
    draw.polygon([(460, 420), (650, 140), (800, 420)], fill=(255, 255, 255))

    # Middle split panels
    draw.rectangle([54, 504, 438, 880], fill=(32, 34, 44), outline=(18, 18, 22), width=6)
    draw.rectangle([462, 504, width - 54, 880], fill=(22, 28, 36), outline=(18, 18, 22), width=6)
    draw.rectangle([90, 545, 400, 835], outline=accent, width=5)
    draw.line([(490, 535), (width - 85, 845)], fill=accent, width=8)
    draw.line([(width - 85, 535), (490, 845)], fill=accent, width=8)

    # Bottom splash panel with clear page index marker
    draw.rectangle([54, 904, width - 54, height - 64], fill=bg, outline=(18, 18, 22), width=6)
    draw.rectangle([92, 944, 430, 1020], fill=accent)
    try:
        font_lg = ImageFont.truetype("arialbd.ttf", 52)
        font_sm = ImageFont.truetype("arial.ttf", 28)
    except Exception:
        font_lg = ImageFont.load_default()
        font_sm = ImageFont.load_default()

    draw.text((112, 954), f"PAGE {page_num:02d} / {total:02d}", fill=(12, 12, 16), font=font_lg)
    draw.text((96, 1060), f"COMIX TEST ISSUE · {label}", fill=(240, 240, 245), font=font_sm)

    # Unique color bar signature per page for deterministic visual/pixel verification
    for i in range(page_num):
        x0 = 96 + i * 54
        draw.rectangle([x0, 1140, x0 + 38, 1190], fill=accent)

    return img


def main():
    if os.path.exists(FIXTURES_DIR):
        shutil.rmtree(FIXTURES_DIR)
    os.makedirs(PAGES_SRC_DIR, exist_ok=True)

    # Create 10 pages with natural-sort-challenging names + nested chapters + junk metadata
    # Names intentionally include 1..10 without zero-padding on purpose to test natural numeric sort!
    page_files = []
    # Mix JPG, PNG, WEBP inside archives to verify multi-codec image decoding
    specs = [
        (1, "ch1/page1.jpg", "JPEG"),
        (2, "ch1/page2.png", "PNG"),
        (3, "ch1/page10.webp", "WEBP"),
        (4, "ch2/page1.jpg", "JPEG"),
        (5, "ch2/page2.png", "PNG"),
        (6, "ch2/page10.jpg", "JPEG"),
    ]
    total = len(specs)

    pil_pages_for_pdf = []
    for idx, rel_path, fmt in specs:
        img = draw_comic_page(idx, total)
        pil_pages_for_pdf.append(img.copy())
        abs_path = os.path.join(PAGES_SRC_DIR, rel_path)
        os.makedirs(os.path.dirname(abs_path), exist_ok=True)
        img.save(abs_path, fmt, quality=88)
        page_files.append((idx, rel_path, abs_path))

    # Add junk/metadata files that should be ignored by comic providers
    macosx_dir = os.path.join(PAGES_SRC_DIR, "__MACOSX", "ch1")
    os.makedirs(macosx_dir, exist_ok=True)
    with open(os.path.join(macosx_dir, "._page1.jpg"), "wb") as f:
        f.write(b"appledouble-junk")
    with open(os.path.join(PAGES_SRC_DIR, "ch1", "._page2.png"), "wb") as f:
        f.write(b"appledouble-junk")
    with open(os.path.join(PAGES_SRC_DIR, "ComicInfo.xml"), "w", encoding="utf-8") as f:
        f.write("<ComicInfo><Title>Test</Title></ComicInfo>")
    with open(os.path.join(PAGES_SRC_DIR, "Thumbs.db"), "wb") as f:
        f.write(b"thumbs")

    # Standalone JPG, PNG, WEBP files
    pil_pages_for_pdf[0].save(os.path.join(FIXTURES_DIR, "sample_01.jpg"), "JPEG", quality=90)
    pil_pages_for_pdf[1].save(os.path.join(FIXTURES_DIR, "sample_02.png"), "PNG")
    pil_pages_for_pdf[2].save(os.path.join(FIXTURES_DIR, "sample_03.webp"), "WEBP", quality=90)

    # Genuine multi-page PDF
    pdf_path = os.path.join(FIXTURES_DIR, "sample_comic.pdf")
    pil_pages_for_pdf[0].save(
        pdf_path,
        "PDF",
        resolution=150.0,
        save_all=True,
        append_images=pil_pages_for_pdf[1:],
    )

    # Genuine CBZ (ZIP) with deliberately shuffled entry insertion order
    cbz_path = os.path.join(FIXTURES_DIR, "sample_comic.cbz")
    with zipfile.ZipFile(cbz_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for _, rel_path, abs_path in reversed(page_files):
            zf.write(abs_path, rel_path)
        zf.write(os.path.join(PAGES_SRC_DIR, "ComicInfo.xml"), "ComicInfo.xml")
        zf.write(os.path.join(PAGES_SRC_DIR, "Thumbs.db"), "Thumbs.db")
        zf.write(os.path.join(macosx_dir, "._page1.jpg"), "__MACOSX/ch1/._page1.jpg")
        zf.write(os.path.join(PAGES_SRC_DIR, "ch1", "._page2.png"), "ch1/._page2.png")

    # Genuine CBT (plain TAR and gzipped TAR)
    cbt_plain_path = os.path.join(FIXTURES_DIR, "sample_plain.cbt")
    with tarfile.open(cbt_plain_path, "w") as tf:
        for _, rel_path, abs_path in reversed(page_files):
            tf.add(abs_path, arcname=rel_path)
        tf.add(os.path.join(PAGES_SRC_DIR, "ComicInfo.xml"), arcname="ComicInfo.xml")

    cbt_gz_path = os.path.join(FIXTURES_DIR, "sample_gzip.cbt")
    with tarfile.open(cbt_gz_path, "w:gz") as tf:
        for _, rel_path, abs_path in reversed(page_files):
            tf.add(abs_path, arcname=rel_path)

    # Genuine CB7 (7z solid LZMA2 via the 7z-wasm engine COMIX ships)
    cb7_path = os.path.join(FIXTURES_DIR, "sample_comic.cb7")
    subprocess.run(
        SEVEN_Z_CMD + ["a", "-t7z", "-ms=on", cb7_path, "."],
        cwd=PAGES_SRC_DIR,
        check=True,
        stdout=subprocess.DEVNULL,
    )

    # Genuine CBR (RAR5 non-solid and RAR5 solid via WinRAR Rar.exe)
    cbr_nonsolid_path = os.path.join(FIXTURES_DIR, "sample_nonsolid.cbr")
    cbr_solid_path = os.path.join(FIXTURES_DIR, "sample_solid.cbr")
    subprocess.run(
        [RAR_EXE, "a", "-r", "-s-", "-inul", cbr_nonsolid_path, "."],
        cwd=PAGES_SRC_DIR,
        check=True,
    )
    subprocess.run(
        [RAR_EXE, "a", "-r", "-s", "-inul", cbr_solid_path, "."],
        cwd=PAGES_SRC_DIR,
        check=True,
    )

    # Password-protected CBRs (data-only and encrypted headers) and a truncated CBR
    for name, flag in (("sample_encrypted_data.cbr", "-psecret"), ("sample_encrypted_headers.cbr", "-hpsecret")):
        subprocess.run(
            [RAR_EXE, "a", "-inul", flag, os.path.join(FIXTURES_DIR, name), "ch1/page1.jpg", "ch1/page2.png"],
            cwd=PAGES_SRC_DIR,
            check=True,
        )
    with open(cbr_nonsolid_path, "rb") as src:
        data = src.read()
    with open(os.path.join(FIXTURES_DIR, "sample_truncated.cbr"), "wb") as dst:
        dst.write(data[: int(len(data) * 0.6)])

    # Loose image folder fixture
    loose_dir = os.path.join(FIXTURES_DIR, "loose_chapter")
    os.makedirs(loose_dir, exist_ok=True)
    for idx, _, abs_path in page_files:
        ext = os.path.splitext(abs_path)[1]
        shutil.copy2(abs_path, os.path.join(loose_dir, f"page{idx}{ext}"))

    print("All genuine fixtures created in:", FIXTURES_DIR)


if __name__ == "__main__":
    main()
