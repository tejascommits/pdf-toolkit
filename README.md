---
title: PDF Toolkit
emoji: 📄
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
short_description: Merge, split, rotate, extract, compress, and lock PDFs
---

# PDF Toolkit — Python Web Application

A clean, local, offline-ready **PDF Toolkit** website built with **FastAPI**, **PyPDF**, **PyMuPDF**, **Pillow**, and vanilla HTML/CSS/JS.

All files are processed in memory and are never stored on disk.

## Features (7 Tools)

1. **Merge PDFs** — Upload multiple PDFs, reorder them, and combine into a single PDF.
2. **Split / Extract Pages** — Extract custom page ranges (e.g. `1-3, 5`) or split every page into individual PDFs inside a ZIP archive.
3. **Rotate Pages** — Rotate all or selected pages by 90°, 180°, or 270° clockwise.
4. **Images to PDF** — Convert JPG, PNG, WebP, or BMP images into one PDF with custom ordering.
5. **Extract Text** — Extract selectable text page by page with word/character counts, Copy, and Download `.txt`.
6. **Compress PDF** — Optimize PDF streams and embedded images with Low / Medium / High presets or a custom target max file size (KB/MB), showing before/after size stats.
7. **Protect / Unlock PDF** — Encrypt PDFs with AES-256 password protection or unlock encrypted PDFs.

## Tech Stack

- **Backend:** Python 3.13, FastAPI, Uvicorn
- **PDF Libraries:** `pypdf`, `pymupdf` (`fitz`), `Pillow`
- **Frontend:** Responsive HTML5, CSS3, Vanilla JavaScript (no external CDN dependencies)

## Project Structure

```text
pdf-toolkit/
├── main.py              # FastAPI app and REST endpoints
├── pdf_utils.py         # Core PDF automation helpers
├── requirements.txt     # Python dependencies
├── templates/
│   └── index.html       # Single-page web UI
└── static/
    ├── styles.css       # Modern responsive styling
    └── app.js           # Client-side state, drag-and-drop, and downloads
```

## How to Run

1. Open a terminal inside the project folder:
   ```powershell
   cd c:\Users\Tejas-PC\Projects\pdf-toolkit
   ```
2. Activate the virtual environment:
   ```powershell
   .\.venv\Scripts\Activate.ps1
   ```
   *(If setting up from scratch, run `python -m venv .venv` and `pip install -r requirements.txt`.)*
3. Start the server:
   ```powershell
   uvicorn main:app --reload
   ```
4. Open **http://127.0.0.1:8000** in your browser.
   - Interactive API docs (Swagger UI): **http://127.0.0.1:8000/docs**

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `POST` | `/api/info` | Returns page count, size, and encryption status |
| `POST` | `/api/merge` | Merge 2+ uploaded PDFs |
| `POST` | `/api/split` | Extract page ranges or split all pages into ZIP |
| `POST` | `/api/rotate` | Rotate all or selected pages |
| `POST` | `/api/images-to-pdf` | Convert images into a single PDF |
| `POST` | `/api/extract-text` | Extract text and stats as JSON |
| `POST` | `/api/compress` | Compress PDF and return size headers |
| `POST` | `/api/protect` | Encrypt PDF with AES-256 password |
| `POST` | `/api/unlock` | Decrypt PDF using provided password |
