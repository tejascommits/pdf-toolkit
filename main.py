"""FastAPI backend for the PDF Toolkit web application."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

import pdf_utils

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
TEMPLATES_DIR = BASE_DIR / "templates"

MAX_FILE_SIZE_MB = 25
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024

app = FastAPI(title="PDF Toolkit", version="1.0.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


async def _read_upload(upload: UploadFile, expect_pdf: bool = True) -> bytes:
    """Read and validate an uploaded file."""
    data = await upload.read()
    if not data:
        raise HTTPException(status_code=400, detail=f"Uploaded file '{upload.filename}' is empty.")
    if len(data) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File '{upload.filename}' exceeds the {MAX_FILE_SIZE_MB} MB limit.",
        )
    if expect_pdf and not data.startswith(b"%PDF"):
        raise HTTPException(
            status_code=400,
            detail=f"'{upload.filename}' does not look like a valid PDF file.",
        )
    return data


def _download_response(content: bytes, media_type: str, filename: str, extra_headers: dict[str, str] | None = None) -> Response:
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
    if extra_headers:
        headers.update(extra_headers)
    return Response(content=content, media_type=media_type, headers=headers)


@app.get("/", include_in_schema=False)
async def index() -> FileResponse:
    return FileResponse(TEMPLATES_DIR / "index.html")


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/info")
async def api_pdf_info(file: Annotated[UploadFile, File(...)]) -> JSONResponse:
    data = await _read_upload(file, expect_pdf=True)
    try:
        info = pdf_utils.get_pdf_info(data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return JSONResponse(info)


@app.post("/api/merge")
async def api_merge(files: Annotated[list[UploadFile], File(...)]) -> Response:
    blobs = [await _read_upload(f, expect_pdf=True) for f in files]
    try:
        merged = pdf_utils.merge_pdfs(blobs)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _download_response(merged, "application/pdf", "merged.pdf")


@app.post("/api/split")
async def api_split(
    file: Annotated[UploadFile, File(...)],
    mode: Annotated[str, Form()] = "range",
    pages: Annotated[str, Form()] = "",
) -> Response:
    data = await _read_upload(file, expect_pdf=True)
    try:
        content, media_type, filename = pdf_utils.split_pdf(data, mode=mode, page_ranges=pages)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _download_response(content, media_type, filename)


@app.post("/api/rotate")
async def api_rotate(
    file: Annotated[UploadFile, File(...)],
    angle: Annotated[int, Form()] = 90,
    pages: Annotated[str, Form()] = "",
) -> Response:
    data = await _read_upload(file, expect_pdf=True)
    try:
        rotated = pdf_utils.rotate_pdf(data, angle=angle, page_ranges=pages)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _download_response(rotated, "application/pdf", "rotated.pdf")


@app.post("/api/images-to-pdf")
async def api_images_to_pdf(files: Annotated[list[UploadFile], File(...)]) -> Response:
    blobs = [await _read_upload(f, expect_pdf=False) for f in files]
    try:
        pdf_bytes = pdf_utils.images_to_pdf(blobs)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _download_response(pdf_bytes, "application/pdf", "images.pdf")


@app.post("/api/extract-text")
async def api_extract_text(file: Annotated[UploadFile, File(...)]) -> JSONResponse:
    data = await _read_upload(file, expect_pdf=True)
    try:
        result = pdf_utils.extract_text_from_pdf(data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return JSONResponse(result)


@app.post("/api/compress")
async def api_compress(
    file: Annotated[UploadFile, File(...)],
    level: Annotated[str, Form()] = "medium",
    target_size: Annotated[str, Form()] = "",
    target_unit: Annotated[str, Form()] = "KB",
) -> Response:
    data = await _read_upload(file, expect_pdf=True)

    target_kb: int | None = None
    raw_target = target_size.strip()
    if raw_target:
        try:
            numeric_value = float(raw_target)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Target size must be a valid number.") from exc
        if not math.isfinite(numeric_value) or numeric_value <= 0:
            raise HTTPException(status_code=400, detail="Target size must be greater than 0.")
        unit = target_unit.strip().upper()
        if unit == "MB":
            target_kb = max(1, int(round(numeric_value * 1024)))
        elif unit == "KB":
            target_kb = max(1, int(round(numeric_value)))
        else:
            raise HTTPException(status_code=400, detail="Target unit must be KB or MB.")

    try:
        compressed, stats = pdf_utils.compress_pdf(data, level=level, target_kb=target_kb)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    expose_headers = ["X-Original-Size", "X-Compressed-Size", "X-Saved-Percent"]
    headers = {
        "X-Original-Size": str(stats["original_size"]),
        "X-Compressed-Size": str(stats["compressed_size"]),
        "X-Saved-Percent": str(stats["saved_percent"]),
    }
    if stats["target_kb"] is not None:
        headers["X-Target-KB"] = str(stats["target_kb"])
        headers["X-Target-Met"] = "true" if stats["target_met"] else "false"
        headers["X-Already-Under-Target"] = "true" if stats["already_under_target"] else "false"
        expose_headers.extend(["X-Target-KB", "X-Target-Met", "X-Already-Under-Target"])

    headers["Access-Control-Expose-Headers"] = ", ".join(expose_headers)
    return _download_response(compressed, "application/pdf", "compressed.pdf", extra_headers=headers)


@app.post("/api/protect")
async def api_protect(
    file: Annotated[UploadFile, File(...)],
    password: Annotated[str, Form()],
) -> Response:
    data = await _read_upload(file, expect_pdf=True)
    try:
        protected = pdf_utils.protect_pdf(data, password=password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _download_response(protected, "application/pdf", "protected.pdf")


@app.post("/api/unlock")
async def api_unlock(
    file: Annotated[UploadFile, File(...)],
    password: Annotated[str, Form()],
) -> Response:
    data = await _read_upload(file, expect_pdf=True)
    try:
        unlocked = pdf_utils.unlock_pdf(data, password=password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _download_response(unlocked, "application/pdf", "unlocked.pdf")
