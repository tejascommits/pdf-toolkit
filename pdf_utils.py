"""Core PDF processing helpers for the PDF Toolkit web app."""

from __future__ import annotations

import io
import zipfile
from typing import Iterable

import pymupdf as fitz  # PyMuPDF
from PIL import Image
from pypdf import PdfReader, PdfWriter


def parse_page_ranges(range_str: str, total_pages: int) -> list[int]:
    """Parse a 1-based page range string like '1-3, 5, 8-10' into sorted 0-based indices."""
    if not range_str or not range_str.strip():
        raise ValueError("Please enter at least one page number or range (e.g. 1-3, 5).")

    indices: set[int] = set()
    parts = [p.strip() for p in range_str.split(",") if p.strip()]
    if not parts:
        raise ValueError("Invalid page range format.")

    for part in parts:
        if "-" in part:
            bounds = part.split("-", 1)
            if len(bounds) != 2 or not bounds[0].strip().isdigit() or not bounds[1].strip().isdigit():
                raise ValueError(f"Invalid range '{part}'. Use formats like '1-3' or '5'.")
            start = int(bounds[0].strip())
            end = int(bounds[1].strip())
            if start < 1 or end < 1 or start > end:
                raise ValueError(f"Invalid range '{part}'. Start must be >= 1 and <= end.")
            if end > total_pages:
                raise ValueError(f"Page {end} is out of range (PDF has {total_pages} pages).")
            for p in range(start, end + 1):
                indices.add(p - 1)
        else:
            if not part.isdigit():
                raise ValueError(f"Invalid page number '{part}'.")
            page_num = int(part)
            if page_num < 1 or page_num > total_pages:
                raise ValueError(f"Page {page_num} is out of range (PDF has {total_pages} pages).")
            indices.add(page_num - 1)

    return sorted(indices)


def get_pdf_info(pdf_bytes: bytes) -> dict:
    """Return basic metadata for a PDF file."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    encrypted = bool(reader.is_encrypted)
    pages = None if encrypted else len(reader.pages)
    return {
        "pages": pages,
        "encrypted": encrypted,
        "size_bytes": len(pdf_bytes),
    }


def merge_pdfs(files: Iterable[bytes]) -> bytes:
    """Merge multiple PDF byte blobs into a single PDF."""
    writer = PdfWriter()
    count = 0
    for data in files:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ValueError("One of the PDFs is password-protected. Unlock it first before merging.")
        for page in reader.pages:
            writer.add_page(page)
        count += 1

    if count < 2:
        raise ValueError("Please upload at least 2 PDF files to merge.")

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def split_pdf(pdf_bytes: bytes, mode: str, page_ranges: str = "") -> tuple[bytes, str, str]:
    """
    Split a PDF either by extracting selected pages into one PDF,
    or by splitting every page into individual PDFs zipped together.

    Returns (content_bytes, media_type, filename).
    """
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if reader.is_encrypted:
        raise ValueError("This PDF is password-protected. Unlock it first before splitting.")

    total = len(reader.pages)
    if mode == "all":
        zip_buf = io.BytesIO()
        with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for idx, page in enumerate(reader.pages, start=1):
                writer = PdfWriter()
                writer.add_page(page)
                page_buf = io.BytesIO()
                writer.write(page_buf)
                zf.writestr(f"page_{idx:03d}.pdf", page_buf.getvalue())
        return zip_buf.getvalue(), "application/zip", "split_pages.zip"

    # Extract specific pages into a single PDF
    selected = parse_page_ranges(page_ranges, total)
    writer = PdfWriter()
    for idx in selected:
        writer.add_page(reader.pages[idx])
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue(), "application/pdf", "extracted_pages.pdf"


def rotate_pdf(pdf_bytes: bytes, angle: int, page_ranges: str = "") -> bytes:
    """Rotate all pages or selected pages by 90, 180, or 270 degrees clockwise."""
    if angle not in (90, 180, 270):
        raise ValueError("Rotation angle must be 90, 180, or 270 degrees.")

    reader = PdfReader(io.BytesIO(pdf_bytes))
    if reader.is_encrypted:
        raise ValueError("This PDF is password-protected. Unlock it first before rotating.")

    total = len(reader.pages)
    target_indices = (
        set(parse_page_ranges(page_ranges, total))
        if page_ranges and page_ranges.strip()
        else set(range(total))
    )

    writer = PdfWriter()
    for idx, page in enumerate(reader.pages):
        if idx in target_indices:
            page.rotate(angle)
        writer.add_page(page)

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def images_to_pdf(image_blobs: Iterable[bytes]) -> bytes:
    """Convert one or more images (PNG, JPG, WebP, BMP, etc.) into a single PDF."""
    images: list[Image.Image] = []
    for raw in image_blobs:
        try:
            img = Image.open(io.BytesIO(raw))
        except Exception as exc:
            raise ValueError("One of the uploaded files is not a valid image.") from exc

        # Flatten transparency onto white background for clean PDF output
        if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
            rgba = img.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.split()[3])
            images.append(bg)
        else:
            images.append(img.convert("RGB"))

    if not images:
        raise ValueError("Please upload at least one image.")

    out = io.BytesIO()
    first, rest = images[0], images[1:]
    first.save(out, format="PDF", save_all=True, append_images=rest, resolution=150.0)
    return out.getvalue()


def extract_text_from_pdf(pdf_bytes: bytes) -> dict:
    """Extract text page by page from a PDF using PyMuPDF."""
    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise ValueError("Could not read the uploaded PDF file.") from exc

    if doc.is_encrypted:
        doc.close()
        raise ValueError("This PDF is password-protected. Unlock it first before extracting text.")

    pages_text: list[str] = []
    for idx, page in enumerate(doc, start=1):
        text = page.get_text("text").strip()
        pages_text.append(f"--- Page {idx} ---\n{text}")

    page_count = doc.page_count
    doc.close()

    full_text = "\n\n".join(pages_text).strip()
    word_count = len(full_text.split()) if full_text else 0
    return {
        "pages": page_count,
        "words": word_count,
        "characters": len(full_text),
        "text": full_text,
    }


def _compress_with_rewrite(
    pdf_bytes: bytes,
    dpi_threshold: int,
    dpi_target: int,
    jpeg_quality: int,
    lossless: bool = True,
) -> bytes:
    """Apply lossless stream optimization plus optional image recompression."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    try:
        if hasattr(doc, "rewrite_images"):
            try:
                doc.rewrite_images(
                    dpi_threshold=dpi_threshold,
                    dpi_target=dpi_target,
                    quality=jpeg_quality,
                    lossy=True,
                    lossless=lossless,
                    bitonal=False,
                    color=True,
                    gray=True,
                )
            except Exception:
                pass
        return doc.tobytes(
            garbage=4,
            deflate=True,
            clean=True,
            deflate_images=True,
            deflate_fonts=True,
        )
    finally:
        doc.close()


def _rasterize_compress(pdf_bytes: bytes, dpi: int, jpeg_quality: int) -> bytes:
    """Fallback compression: rasterize pages to compressed JPEGs inside a new PDF."""
    src = fitz.open(stream=pdf_bytes, filetype="pdf")
    dst = fitz.open()
    try:
        for page in src:
            rect = page.rect
            pix = page.get_pixmap(dpi=dpi, colorspace=fitz.csRGB, alpha=False)
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            img_buf = io.BytesIO()
            img.save(img_buf, format="JPEG", quality=jpeg_quality, optimize=True)
            out_page = dst.new_page(width=rect.width, height=rect.height)
            out_page.insert_image(rect, stream=img_buf.getvalue())
        return dst.tobytes(garbage=4, deflate=True, clean=True)
    finally:
        dst.close()
        src.close()


def compress_pdf(
    pdf_bytes: bytes,
    level: str = "medium",
    target_kb: int | None = None,
) -> tuple[bytes, dict]:
    """
    Compress a PDF either by preset level ('low', 'medium', 'high') or to try to
    fit under a user-specified maximum file size (target_kb) using PyMuPDF.
    """
    try:
        probe = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise ValueError("Could not read the uploaded PDF file.") from exc

    if probe.is_encrypted:
        probe.close()
        raise ValueError("This PDF is password-protected. Unlock it first before compressing.")
    probe.close()

    original_size = len(pdf_bytes)
    target_met: bool | None = None
    already_under_target = False

    if target_kb is not None:
        if target_kb <= 0:
            raise ValueError("Target size must be greater than 0.")
        target_bytes = target_kb * 1024

        if original_size <= target_bytes:
            result_bytes = pdf_bytes
            target_met = True
            already_under_target = True
        else:
            best_bytes = pdf_bytes
            best_size = original_size
            target_met = False

            # First try vector-preserving passes (text stays selectable)
            rewrite_ladder = [
                (180, 150, 82, False),
                (150, 120, 70, True),
                (120, 96, 55, True),
                (96, 72, 40, True),
                (72, 56, 28, True),
                (60, 44, 20, True),
            ]
            for dpi_threshold, dpi_target, quality, lossless in rewrite_ladder:
                candidate = _compress_with_rewrite(
                    pdf_bytes, dpi_threshold, dpi_target, quality, lossless=lossless
                )
                if len(candidate) < best_size:
                    best_bytes = candidate
                    best_size = len(candidate)
                if best_size <= target_bytes:
                    target_met = True
                    break

            # Fallback: rasterize pages only if vector passes couldn't hit the target
            if not target_met:
                raster_ladder = [
                    (110, 60),
                    (96, 48),
                    (80, 38),
                    (64, 30),
                    (52, 24),
                ]
                for dpi, quality in raster_ladder:
                    candidate = _rasterize_compress(pdf_bytes, dpi, quality)
                    if len(candidate) < best_size:
                        best_bytes = candidate
                        best_size = len(candidate)
                    if best_size <= target_bytes:
                        target_met = True
                        break

            result_bytes = best_bytes
    else:
        profiles = {
            "low": (160, 130, 82, False),
            "medium": (120, 96, 65, True),
            "high": (96, 72, 45, True),
        }
        dpi_threshold, dpi_target, jpeg_quality, lossless = profiles.get(level, profiles["medium"])
        compressed_bytes = _compress_with_rewrite(
            pdf_bytes, dpi_threshold, dpi_target, jpeg_quality, lossless=lossless
        )
        # Keep the original if the compressed output happens to be larger
        result_bytes = pdf_bytes if len(compressed_bytes) >= original_size else compressed_bytes

    new_size = len(result_bytes)
    saved_bytes = max(0, original_size - new_size)
    saved_pct = round((saved_bytes / original_size) * 100, 1) if original_size else 0.0

    stats = {
        "original_size": original_size,
        "compressed_size": new_size,
        "saved_bytes": saved_bytes,
        "saved_percent": saved_pct,
        "target_kb": target_kb,
        "target_met": target_met,
        "already_under_target": already_under_target,
    }
    return result_bytes, stats


def protect_pdf(pdf_bytes: bytes, password: str) -> bytes:
    """Encrypt a PDF with a user password using AES-256."""
    if not password:
        raise ValueError("Please enter a password to protect the PDF.")

    reader = PdfReader(io.BytesIO(pdf_bytes))
    if reader.is_encrypted:
        raise ValueError("This PDF is already password-protected.")

    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    writer.encrypt(user_password=password, algorithm="AES-256")

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def unlock_pdf(pdf_bytes: bytes, password: str) -> bytes:
    """Remove password protection from a PDF given the correct password."""
    if not password:
        raise ValueError("Please enter the current password to unlock the PDF.")

    reader = PdfReader(io.BytesIO(pdf_bytes))
    if not reader.is_encrypted:
        raise ValueError("This PDF is not password-protected.")

    status = reader.decrypt(password)
    if status == 0:
        raise ValueError("Incorrect password. Could not unlock the PDF.")

    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()
