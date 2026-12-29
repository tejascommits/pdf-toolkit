import * as pdfjsLib from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

const { PDFDocument, degrees } = window.PDFLib;

const TOOLS = {
  merge: {
    title: "Merge PDFs",
    desc: "Upload two or more PDF files, arrange their order, and download a single combined PDF.",
    accept: ".pdf,application/pdf",
    multiple: true,
    dropLabel: "Drop PDF files here",
    dropHint: "Upload 2 or more PDFs • Processed privately in your browser",
    button: "Merge & Download PDF",
    optionsId: null,
  },
  split: {
    title: "Split / Extract Pages",
    desc: "Extract specific page ranges into a new PDF or split every page into a ZIP archive.",
    accept: ".pdf,application/pdf",
    multiple: false,
    dropLabel: "Drop a PDF file here",
    dropHint: "Single PDF • Processed privately in your browser",
    button: "Split & Download",
    optionsId: "options-split",
  },
  rotate: {
    title: "Rotate Pages",
    desc: "Rotate all pages or only selected pages by 90°, 180°, or 270° clockwise.",
    accept: ".pdf,application/pdf",
    multiple: false,
    dropLabel: "Drop a PDF file here",
    dropHint: "Single PDF • Processed privately in your browser",
    button: "Rotate & Download PDF",
    optionsId: "options-rotate",
  },
  images: {
    title: "Images to PDF",
    desc: "Combine PNG, JPG, WebP, or BMP images into a single clean PDF document.",
    accept: "image/*",
    multiple: true,
    dropLabel: "Drop image files here",
    dropHint: "Supports JPG, PNG, WebP, BMP • Processed privately in your browser",
    button: "Convert & Download PDF",
    optionsId: null,
  },
  extract: {
    title: "Extract Text from PDF",
    desc: "Pull readable text page by page so you can preview, copy, or download it as a .txt file.",
    accept: ".pdf,application/pdf",
    multiple: false,
    dropLabel: "Drop a PDF file here",
    dropHint: "Single PDF • Processed privately in your browser",
    button: "Extract Text",
    optionsId: null,
  },
  compress: {
    title: "Compress PDF",
    desc: "Reduce file size using preset quality levels or a custom target max size.",
    accept: ".pdf,application/pdf",
    multiple: false,
    dropLabel: "Drop a PDF file here",
    dropHint: "Single PDF • Processed privately in your browser",
    button: "Compress & Download PDF",
    optionsId: "options-compress",
  },
  security: {
    title: "Protect / Unlock PDF",
    desc: "Lock a PDF with AES-256 password encryption or remove an existing password.",
    accept: ".pdf,application/pdf",
    multiple: false,
    dropLabel: "Drop a PDF file here",
    dropHint: "Single PDF • Processed privately in your browser",
    button: "Apply & Download PDF",
    optionsId: "options-security",
  },
};

let activeTool = "merge";
let selectedFiles = [];
let lastExtractedText = "";

const toolButtons = document.querySelectorAll(".tool-card");
const panelTitle = document.getElementById("panel-title");
const panelDesc = document.getElementById("panel-desc");
const clearBtn = document.getElementById("clear-btn");
const dropzone = document.getElementById("dropzone");
const dropzoneLabel = document.getElementById("dropzone-label");
const dropzoneHint = document.getElementById("dropzone-hint");
const fileInput = document.getElementById("file-input");
const fileList = document.getElementById("file-list");
const form = document.getElementById("tool-form");
const submitBtn = document.getElementById("submit-btn");
const submitLabel = document.getElementById("submit-label");
const statusBanner = document.getElementById("status-banner");
const textResult = document.getElementById("text-result");
const textStats = document.getElementById("text-stats");
const extractedTextarea = document.getElementById("extracted-textarea");
const copyTextBtn = document.getElementById("copy-text-btn");
const downloadTextBtn = document.getElementById("download-text-btn");
const splitRangeWrap = document.getElementById("split-range-wrap");
const compressPresetWrap = document.getElementById("compress-preset-wrap");
const compressTargetWrap = document.getElementById("compress-target-wrap");
const compressTargetSize = document.getElementById("compress-target-size");
const compressTargetUnit = document.getElementById("compress-target-unit");
const togglePasswordBtn = document.getElementById("toggle-password");
const passwordInput = document.getElementById("pdf-password");

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function showStatus(message, type = "success") {
  statusBanner.textContent = message;
  statusBanner.className = `status-banner ${type}`;
  statusBanner.hidden = false;
}

function clearStatus() {
  statusBanner.hidden = true;
  statusBanner.textContent = "";
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parsePageRanges(rangeStr, totalPages) {
  if (!rangeStr || !rangeStr.trim()) {
    throw new Error("Please enter at least one page number or range (e.g. 1-3, 5).");
  }
  const indices = new Set();
  const parts = rangeStr.split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) throw new Error("Invalid page range format.");

  for (const part of parts) {
    if (part.includes("-")) {
      const bounds = part.split("-");
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0].trim()) || !/^\d+$/.test(bounds[1].trim())) {
        throw new Error(`Invalid range '${part}'. Use formats like '1-3' or '5'.`);
      }
      const start = Number(bounds[0].trim());
      const end = Number(bounds[1].trim());
      if (start < 1 || end < 1 || start > end) {
        throw new Error(`Invalid range '${part}'. Start must be >= 1 and <= end.`);
      }
      if (end > totalPages) {
        throw new Error(`Page ${end} is out of range (PDF has ${totalPages} pages).`);
      }
      for (let p = start; p <= end; p++) indices.add(p - 1);
    } else {
      if (!/^\d+$/.test(part)) throw new Error(`Invalid page number '${part}'.`);
      const pageNum = Number(part);
      if (pageNum < 1 || pageNum > totalPages) {
        throw new Error(`Page ${pageNum} is out of range (PDF has ${totalPages} pages).`);
      }
      indices.add(pageNum - 1);
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

async function readPdfBytes(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isPdf = bytes.length >= 4 &&
    bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
  if (!isPdf) {
    throw new Error(`'${file.name}' does not look like a valid PDF file.`);
  }
  return bytes;
}

async function loadUnencryptedPdf(bytes, actionLabel) {
  try {
    return await PDFDocument.load(bytes);
  } catch (err) {
    if (err && /encrypt/i.test(String(err.message || err))) {
      throw new Error(`This PDF is password-protected. Unlock it first before ${actionLabel}.`);
    }
    throw new Error("Could not read the uploaded PDF file.");
  }
}

function isEncryptedError(err) {
  return Boolean(err && /encrypt/i.test(String(err.message || err)));
}

// --- Client-side PDF operations ---

async function opMerge(files) {
  if (files.length < 2) throw new Error("Please upload at least 2 PDF files to merge.");
  const merged = await PDFDocument.create();
  for (const f of files) {
    const bytes = await readPdfBytes(f);
    const src = await loadUnencryptedPdf(bytes, "merging");
    const pages = await merged.copyPages(src, src.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
  }
  const out = await merged.save();
  return { blob: new Blob([out], { type: "application/pdf" }), filename: "merged.pdf" };
}

async function opSplit(file, mode, rangeStr) {
  const bytes = await readPdfBytes(file);
  const src = await loadUnencryptedPdf(bytes, "splitting");
  const total = src.getPageCount();

  if (mode === "all") {
    const zip = new window.JSZip();
    for (let i = 0; i < total; i++) {
      const single = await PDFDocument.create();
      const [page] = await single.copyPages(src, [i]);
      single.addPage(page);
      const out = await single.save();
      zip.file(`page_${String(i + 1).padStart(3, "0")}.pdf`, out);
    }
    const blob = await zip.generateAsync({ type: "blob" });
    return { blob, filename: "split_pages.zip" };
  }

  const indices = parsePageRanges(rangeStr, total);
  const outDoc = await PDFDocument.create();
  const pages = await outDoc.copyPages(src, indices);
  pages.forEach((p) => outDoc.addPage(p));
  const out = await outDoc.save();
  return { blob: new Blob([out], { type: "application/pdf" }), filename: "extracted_pages.pdf" };
}

async function opRotate(file, angle, rangeStr) {
  const bytes = await readPdfBytes(file);
  const doc = await loadUnencryptedPdf(bytes, "rotating");
  const total = doc.getPageCount();
  const targetSet = rangeStr.trim()
    ? new Set(parsePageRanges(rangeStr, total))
    : new Set(doc.getPageIndices());

  doc.getPages().forEach((page, idx) => {
    if (targetSet.has(idx)) {
      const current = page.getRotation().angle || 0;
      page.setRotation(degrees((current + angle) % 360));
    }
  });
  const out = await doc.save();
  return { blob: new Blob([out], { type: "application/pdf" }), filename: "rotated.pdf" };
}

async function fileToImageEmbeddable(file) {
  const type = file.type;
  const buf = await file.arrayBuffer();
  if (type === "image/jpeg" || type === "image/jpg") {
    return { kind: "jpg", bytes: new Uint8Array(buf) };
  }
  if (type === "image/png") {
    return { kind: "png", bytes: new Uint8Array(buf) };
  }
  // Convert WebP / BMP / GIF etc. onto white canvas -> JPEG/PNG
  const bitmap = await createImageBitmap(new Blob([buf], { type: type || "image/png" }));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return { kind: "png", bytes: new Uint8Array(await pngBlob.arrayBuffer()) };
}

async function opImagesToPdf(files) {
  if (!files.length) throw new Error("Please upload at least one image.");
  const doc = await PDFDocument.create();
  for (const f of files) {
    let embedded;
    try {
      const item = await fileToImageEmbeddable(f);
      embedded = item.kind === "jpg"
        ? await doc.embedJpg(item.bytes)
        : await doc.embedPng(item.bytes);
    } catch {
      throw new Error(`'${f.name}' is not a valid supported image.`);
    }
    // Scale to 150 DPI page dimensions (72 pt = 1 inch)
    const ptW = (embedded.width / 150) * 72;
    const ptH = (embedded.height / 150) * 72;
    const page = doc.addPage([ptW, ptH]);
    page.drawImage(embedded, { x: 0, y: 0, width: ptW, height: ptH });
  }
  const out = await doc.save();
  return { blob: new Blob([out], { type: "application/pdf" }), filename: "images.pdf" };
}

async function opExtractText(file) {
  const bytes = await readPdfBytes(file);
  let pdf;
  try {
    pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  } catch (err) {
    if (err && err.name === "PasswordException") {
      throw new Error("This PDF is password-protected. Unlock it first before extracting text.");
    }
    throw new Error("Could not read the uploaded PDF file.");
  }

  const chunks = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const lines = content.items.map((item) => item.str + (item.hasEOL ? "\n" : " ")).join("").trim();
    chunks.push(`--- Page ${i} ---\n${lines}`);
  }
  const text = chunks.join("\n\n").trim();
  const words = text ? text.split(/\s+/).length : 0;
  return {
    pages: pdf.numPages,
    words,
    characters: text.length,
    text,
  };
}

async function renderPdfToCompressedBytes(pdfJsDoc, scale, jpegQuality) {
  const outDoc = await PDFDocument.create();
  for (let i = 1; i <= pdfJsDoc.numPages; i++) {
    const page = await pdfJsDoc.getPage(i);
    const origViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const jpgBlob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", jpegQuality)
    );
    const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
    const img = await outDoc.embedJpg(jpgBytes);
    const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
    outPage.drawImage(img, {
      x: 0,
      y: 0,
      width: origViewport.width,
      height: origViewport.height,
    });
  }
  return outDoc.save({ useObjectStreams: true });
}

async function opCompress(file, mode, level, targetVal, targetUnit) {
  const bytes = await readPdfBytes(file);
  const originalSize = bytes.byteLength;

  let targetBytes = null;
  if (mode === "target") {
    const num = Number(targetVal);
    if (!targetVal || !Number.isFinite(num) || num <= 0) {
      throw new Error("Please enter a valid target file size greater than 0.");
    }
    targetBytes = Math.max(1024, Math.round((targetUnit === "MB" ? num * 1024 : num) * 1024));
    if (originalSize <= targetBytes) {
      return {
        blob: new Blob([bytes], { type: "application/pdf" }),
        filename: "compressed.pdf",
        originalSize,
        compressedSize: originalSize,
        savedPct: "0.0",
        targetBytes,
        targetMet: true,
        alreadyUnder: true,
      };
    }
  }

  let pdfJsDoc;
  try {
    pdfJsDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  } catch (err) {
    if (err && err.name === "PasswordException") {
      throw new Error("This PDF is password-protected. Unlock it first before compressing.");
    }
    throw new Error("Could not read the uploaded PDF file.");
  }

  let bestBytes = bytes;
  let targetMet = null;

  if (targetBytes !== null) {
    targetMet = false;
    const ladder = [
      [1.7, 0.82],
      [1.4, 0.70],
      [1.15, 0.56],
      [0.95, 0.44],
      [0.78, 0.34],
      [0.62, 0.25],
      [0.48, 0.18],
    ];
    for (const [scale, quality] of ladder) {
      const candidate = await renderPdfToCompressedBytes(pdfJsDoc, scale, quality);
      if (candidate.byteLength < bestBytes.byteLength) {
        bestBytes = candidate;
      }
      if (bestBytes.byteLength <= targetBytes) {
        targetMet = true;
        break;
      }
    }
  } else {
    const profiles = {
      low: [1.6, 0.80],
      medium: [1.25, 0.62],
      high: [0.95, 0.42],
    };
    const [scale, quality] = profiles[level] || profiles.medium;
    const candidate = await renderPdfToCompressedBytes(pdfJsDoc, scale, quality);
    if (candidate.byteLength < originalSize) {
      bestBytes = candidate;
    }
  }

  const compressedSize = bestBytes.byteLength;
  const savedBytes = Math.max(0, originalSize - compressedSize);
  const savedPct = originalSize ? ((savedBytes / originalSize) * 100).toFixed(1) : "0.0";

  return {
    blob: new Blob([bestBytes], { type: "application/pdf" }),
    filename: "compressed.pdf",
    originalSize,
    compressedSize,
    savedPct,
    targetBytes,
    targetMet,
    alreadyUnder: false,
  };
}

async function opProtect(file, password) {
  if (!password) throw new Error("Please enter a password to protect the PDF.");
  const bytes = await readPdfBytes(file);
  const doc = await loadUnencryptedPdf(bytes, "protecting");
  const normalized = await doc.save();

  if (!window.PDFEncrypt || typeof window.PDFEncrypt.encryptPDF !== "function") {
    throw new Error("Encryption library failed to load. Please refresh and try again.");
  }
  const encryptedBytes = await window.PDFEncrypt.encryptPDF(
    new Uint8Array(normalized),
    password,
    { ownerPassword: password }
  );
  return { blob: new Blob([encryptedBytes], { type: "application/pdf" }), filename: "protected.pdf" };
}

async function opUnlock(file, password) {
  if (!password) throw new Error("Please enter the current password to unlock the PDF.");
  const bytes = await readPdfBytes(file);

  // Confirm it's actually encrypted
  let wasEncrypted = false;
  try {
    await PDFDocument.load(bytes);
  } catch (err) {
    if (isEncryptedError(err)) wasEncrypted = true;
    else throw new Error("Could not read the uploaded PDF file.");
  }
  if (!wasEncrypted) throw new Error("This PDF is not password-protected.");

  let pdfJsDoc;
  try {
    pdfJsDoc = await pdfjsLib.getDocument({ data: bytes.slice(), password }).promise;
  } catch (err) {
    if (err && err.name === "PasswordException") {
      throw new Error("Incorrect password. Could not unlock the PDF.");
    }
    throw new Error("Could not decrypt the uploaded PDF file.");
  }

  const unlockedBytes = await renderPdfToCompressedBytes(pdfJsDoc, 2.0, 0.92);
  return { blob: new Blob([unlockedBytes], { type: "application/pdf" }), filename: "unlocked.pdf" };
}

// --- UI wiring ---

function switchTool(toolKey) {
  activeTool = toolKey;
  const cfg = TOOLS[toolKey];

  toolButtons.forEach((btn) => {
    const isActive = btn.dataset.tool === toolKey;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-pressed", String(isActive));
  });

  panelTitle.textContent = cfg.title;
  panelDesc.textContent = cfg.desc;
  dropzoneLabel.textContent = cfg.dropLabel;
  dropzoneHint.textContent = cfg.dropHint;
  submitLabel.textContent = cfg.button;

  fileInput.accept = cfg.accept;
  fileInput.multiple = cfg.multiple;
  fileInput.value = "";

  document.querySelectorAll(".options-block").forEach((el) => {
    el.hidden = el.id !== cfg.optionsId;
  });

  selectedFiles = [];
  textResult.hidden = true;
  clearStatus();
  renderFiles();
}

function renderFiles() {
  fileList.innerHTML = "";
  clearBtn.hidden = selectedFiles.length === 0;
  const canReorder = activeTool === "merge" || activeTool === "images";

  selectedFiles.forEach((entry, index) => {
    const li = document.createElement("li");
    li.className = "file-item";

    const meta = document.createElement("div");
    meta.className = "file-meta";

    const name = document.createElement("span");
    name.className = "file-name";
    name.textContent = entry.file.name;

    const subParts = [formatBytes(entry.file.size)];
    if (typeof entry.pages === "number") {
      subParts.push(`${entry.pages} page${entry.pages === 1 ? "" : "s"}`);
    }
    if (entry.encrypted) subParts.push("Password-protected");

    const sub = document.createElement("span");
    sub.className = "file-sub";
    sub.textContent = subParts.join(" • ");

    meta.append(name, sub);

    const controls = document.createElement("div");
    controls.className = "file-controls";

    if (canReorder && selectedFiles.length > 1) {
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "icon-btn";
      upBtn.title = "Move up";
      upBtn.setAttribute("aria-label", `Move ${entry.file.name} up`);
      upBtn.textContent = "↑";
      upBtn.disabled = index === 0;
      upBtn.addEventListener("click", () => {
        [selectedFiles[index - 1], selectedFiles[index]] = [selectedFiles[index], selectedFiles[index - 1]];
        renderFiles();
      });

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "icon-btn";
      downBtn.title = "Move down";
      downBtn.setAttribute("aria-label", `Move ${entry.file.name} down`);
      downBtn.textContent = "↓";
      downBtn.disabled = index === selectedFiles.length - 1;
      downBtn.addEventListener("click", () => {
        [selectedFiles[index + 1], selectedFiles[index]] = [selectedFiles[index], selectedFiles[index + 1]];
        renderFiles();
      });
      controls.append(upBtn, downBtn);
    }

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "icon-btn danger";
    removeBtn.title = "Remove file";
    removeBtn.setAttribute("aria-label", `Remove ${entry.file.name}`);
    removeBtn.textContent = "✕";
    removeBtn.addEventListener("click", () => {
      selectedFiles.splice(index, 1);
      renderFiles();
    });

    controls.append(removeBtn);
    li.append(meta, controls);
    fileList.append(li);
  });
}

async function inspectPdfEntry(entry) {
  if (activeTool === "images") return;
  try {
    const bytes = new Uint8Array(await entry.file.arrayBuffer());
    try {
      const doc = await PDFDocument.load(bytes);
      entry.pages = doc.getPageCount();
      entry.encrypted = false;
    } catch (err) {
      if (isEncryptedError(err)) {
        entry.pages = null;
        entry.encrypted = true;
      }
    }
    renderFiles();
  } catch {
    // Non-blocking helper
  }
}

function addFiles(files) {
  const cfg = TOOLS[activeTool];
  const incoming = Array.from(files || []);
  if (!incoming.length) return;
  clearStatus();
  if (!cfg.multiple) {
    selectedFiles = [{ file: incoming[0] }];
    inspectPdfEntry(selectedFiles[0]);
  } else {
    for (const f of incoming) {
      const entry = { file: f };
      selectedFiles.push(entry);
      inspectPdfEntry(entry);
    }
  }
  renderFiles();
}

async function handleSubmit(event) {
  event.preventDefault();
  clearStatus();
  textResult.hidden = true;

  if (!selectedFiles.length) {
    showStatus("Please select a file first.", "error");
    return;
  }

  submitBtn.disabled = true;
  const prevLabel = submitLabel.textContent;
  submitLabel.textContent = "Processing...";

  try {
    switch (activeTool) {
      case "merge": {
        const res = await opMerge(selectedFiles.map((e) => e.file));
        triggerDownload(res.blob, res.filename);
        showStatus(`Done! Downloaded ${res.filename}.`, "success");
        break;
      }
      case "split": {
        const mode = document.querySelector('input[name="splitMode"]:checked').value;
        const pages = document.getElementById("split-pages").value.trim();
        const res = await opSplit(selectedFiles[0].file, mode, pages);
        triggerDownload(res.blob, res.filename);
        showStatus(`Done! Downloaded ${res.filename}.`, "success");
        break;
      }
      case "rotate": {
        const angle = Number(document.querySelector('input[name="rotateAngle"]:checked').value);
        const pages = document.getElementById("rotate-pages").value.trim();
        const res = await opRotate(selectedFiles[0].file, angle, pages);
        triggerDownload(res.blob, res.filename);
        showStatus(`Done! Downloaded ${res.filename}.`, "success");
        break;
      }
      case "images": {
        const res = await opImagesToPdf(selectedFiles.map((e) => e.file));
        triggerDownload(res.blob, res.filename);
        showStatus(`Done! Downloaded ${res.filename}.`, "success");
        break;
      }
      case "extract": {
        const data = await opExtractText(selectedFiles[0].file);
        lastExtractedText = data.text || "";
        extractedTextarea.value = lastExtractedText || "(No selectable text found in this PDF.)";
        textStats.textContent = `${data.pages} pages • ${data.words} words • ${data.characters} characters`;
        textResult.hidden = false;
        showStatus("Text extracted successfully.", "success");
        break;
      }
      case "compress": {
        const mode = document.querySelector('input[name="compressMode"]:checked').value;
        const level = document.querySelector('input[name="compressLevel"]:checked').value;
        const val = compressTargetSize.value.trim();
        const unit = compressTargetUnit.value;
        const res = await opCompress(selectedFiles[0].file, mode, level, val, unit);
        triggerDownload(res.blob, res.filename);
        if (res.targetBytes !== null) {
          if (res.alreadyUnder) {
            showStatus(
              `Done! Your PDF (${formatBytes(res.originalSize)}) is already under your ${formatBytes(res.targetBytes)} target — downloaded as ${res.filename}.`,
              "success"
            );
          } else if (res.targetMet) {
            showStatus(
              `Done! Downloaded ${res.filename} — ${formatBytes(res.originalSize)} → ${formatBytes(res.compressedSize)} (saved ${res.savedPct}%, fits under ${formatBytes(res.targetBytes)} target).`,
              "success"
            );
          } else {
            showStatus(
              `Downloaded ${res.filename} — ${formatBytes(res.originalSize)} → ${formatBytes(res.compressedSize)} (saved ${res.savedPct}%). Smallest possible size; could not reach ${formatBytes(res.targetBytes)}.`,
              "success"
            );
          }
        } else {
          showStatus(
            `Done! Downloaded ${res.filename} — ${formatBytes(res.originalSize)} → ${formatBytes(res.compressedSize)} (saved ${res.savedPct}%).`,
            "success"
          );
        }
        break;
      }
      case "security": {
        const mode = document.querySelector('input[name="securityMode"]:checked').value;
        const pwd = passwordInput.value;
        const res = mode === "protect"
          ? await opProtect(selectedFiles[0].file, pwd)
          : await opUnlock(selectedFiles[0].file, pwd);
        triggerDownload(res.blob, res.filename);
        showStatus(`Done! Downloaded ${res.filename}.`, "success");
        break;
      }
    }
  } catch (err) {
    showStatus(err?.message || "Something went wrong while processing your file.", "error");
  } finally {
    submitBtn.disabled = false;
    submitLabel.textContent = prevLabel;
  }
}

toolButtons.forEach((btn) => btn.addEventListener("click", () => switchTool(btn.dataset.tool)));

clearBtn.addEventListener("click", () => {
  selectedFiles = [];
  fileInput.value = "";
  textResult.hidden = true;
  clearStatus();
  renderFiles();
});

dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener("change", () => addFiles(fileInput.files));

["dragenter", "dragover"].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add("drag-over");
  });
});

["dragleave", "drop"].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove("drag-over");
  });
});

dropzone.addEventListener("drop", (e) => addFiles(e.dataTransfer.files));

document.querySelectorAll('input[name="splitMode"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    splitRangeWrap.hidden = radio.value === "all" && radio.checked;
  });
});

document.querySelectorAll('input[name="compressMode"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    if (!radio.checked) return;
    const isTarget = radio.value === "target";
    compressPresetWrap.hidden = isTarget;
    compressTargetWrap.hidden = !isTarget;
  });
});

togglePasswordBtn.addEventListener("click", () => {
  const isHidden = passwordInput.type === "password";
  passwordInput.type = isHidden ? "text" : "password";
  togglePasswordBtn.textContent = isHidden ? "Hide" : "Show";
});

copyTextBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(lastExtractedText);
    const prev = copyTextBtn.textContent;
    copyTextBtn.textContent = "Copied!";
    setTimeout(() => { copyTextBtn.textContent = prev; }, 1400);
  } catch {
    extractedTextarea.select();
  }
});

downloadTextBtn.addEventListener("click", () => {
  const blob = new Blob([lastExtractedText], { type: "text/plain;charset=utf-8" });
  triggerDownload(blob, "extracted_text.txt");
});

form.addEventListener("submit", handleSubmit);
