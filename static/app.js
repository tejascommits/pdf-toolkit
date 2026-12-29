(() => {
  const TOOLS = {
    merge: {
      title: "Merge PDFs",
      desc: "Upload two or more PDF files, arrange their order, and download a single combined PDF.",
      accept: ".pdf,application/pdf",
      multiple: true,
      dropLabel: "Drop PDF files here",
      dropHint: "Upload 2 or more PDFs • Max 25 MB per file",
      button: "Merge & Download PDF",
      optionsId: null,
    },
    split: {
      title: "Split / Extract Pages",
      desc: "Extract specific page ranges into a new PDF or split every page into a ZIP archive.",
      accept: ".pdf,application/pdf",
      multiple: false,
      dropLabel: "Drop a PDF file here",
      dropHint: "Single PDF • Max 25 MB",
      button: "Split & Download",
      optionsId: "options-split",
    },
    rotate: {
      title: "Rotate Pages",
      desc: "Rotate all pages or only selected pages by 90°, 180°, or 270° clockwise.",
      accept: ".pdf,application/pdf",
      multiple: false,
      dropLabel: "Drop a PDF file here",
      dropHint: "Single PDF • Max 25 MB",
      button: "Rotate & Download PDF",
      optionsId: "options-rotate",
    },
    images: {
      title: "Images to PDF",
      desc: "Combine PNG, JPG, WebP, or BMP images into a single clean PDF document.",
      accept: "image/*",
      multiple: true,
      dropLabel: "Drop image files here",
      dropHint: "Supports JPG, PNG, WebP, BMP • Max 25 MB per file",
      button: "Convert & Download PDF",
      optionsId: null,
    },
    extract: {
      title: "Extract Text from PDF",
      desc: "Pull readable text page by page so you can preview, copy, or download it as a .txt file.",
      accept: ".pdf,application/pdf",
      multiple: false,
      dropLabel: "Drop a PDF file here",
      dropHint: "Single PDF • Max 25 MB",
      button: "Extract Text",
      optionsId: null,
    },
    compress: {
      title: "Compress PDF",
      desc: "Reduce file size by cleaning streams and optimizing embedded images.",
      accept: ".pdf,application/pdf",
      multiple: false,
      dropLabel: "Drop a PDF file here",
      dropHint: "Single PDF • Max 25 MB",
      button: "Compress & Download PDF",
      optionsId: "options-compress",
    },
    security: {
      title: "Protect / Unlock PDF",
      desc: "Lock a PDF with AES-256 password encryption or remove an existing password.",
      accept: ".pdf,application/pdf",
      multiple: false,
      dropLabel: "Drop a PDF file here",
      dropHint: "Single PDF • Max 25 MB",
      button: "Apply & Download PDF",
      optionsId: "options-security",
    },
  };

  let activeTool = "merge";
  let selectedFiles = []; // Array of { file: File, pages?: number, encrypted?: boolean }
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
      if (entry.encrypted) {
        subParts.push("Password-protected");
      }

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
    const fd = new FormData();
    fd.append("file", entry.file);
    try {
      const res = await fetch("/api/info", { method: "POST", body: fd });
      if (!res.ok) return;
      const info = await res.json();
      entry.pages = info.pages;
      entry.encrypted = info.encrypted;
      renderFiles();
    } catch {
      // Non-blocking metadata helper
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

  function extractFilenameFromHeader(disposition, fallback) {
    if (!disposition) return fallback;
    const match = disposition.match(/filename="([^"]+)"/i);
    return match ? match[1] : fallback;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    clearStatus();
    textResult.hidden = true;

    if (!selectedFiles.length) {
      showStatus("Please select a file first.", "error");
      return;
    }

    const formData = new FormData();
    let endpoint = "";
    let fallbackFilename = "output.pdf";

    switch (activeTool) {
      case "merge":
        if (selectedFiles.length < 2) {
          showStatus("Please upload at least 2 PDF files to merge.", "error");
          return;
        }
        selectedFiles.forEach((e) => formData.append("files", e.file));
        endpoint = "/api/merge";
        fallbackFilename = "merged.pdf";
        break;

      case "split": {
        const mode = document.querySelector('input[name="splitMode"]:checked').value;
        const pages = document.getElementById("split-pages").value.trim();
        formData.append("file", selectedFiles[0].file);
        formData.append("mode", mode);
        formData.append("pages", pages);
        endpoint = "/api/split";
        fallbackFilename = mode === "all" ? "split_pages.zip" : "extracted_pages.pdf";
        break;
      }

      case "rotate": {
        const angle = document.querySelector('input[name="rotateAngle"]:checked').value;
        const pages = document.getElementById("rotate-pages").value.trim();
        formData.append("file", selectedFiles[0].file);
        formData.append("angle", angle);
        formData.append("pages", pages);
        endpoint = "/api/rotate";
        fallbackFilename = "rotated.pdf";
        break;
      }

      case "images":
        selectedFiles.forEach((e) => formData.append("files", e.file));
        endpoint = "/api/images-to-pdf";
        fallbackFilename = "images.pdf";
        break;

      case "extract":
        formData.append("file", selectedFiles[0].file);
        endpoint = "/api/extract-text";
        break;

      case "compress": {
        const mode = document.querySelector('input[name="compressMode"]:checked').value;
        const level = document.querySelector('input[name="compressLevel"]:checked').value;
        formData.append("file", selectedFiles[0].file);
        formData.append("level", level);
        if (mode === "target") {
          const val = compressTargetSize.value.trim();
          const num = Number(val);
          if (!val || !Number.isFinite(num) || num <= 0) {
            showStatus("Please enter a valid target file size greater than 0.", "error");
            return;
          }
          formData.append("target_size", val);
          formData.append("target_unit", compressTargetUnit.value);
        }
        endpoint = "/api/compress";
        fallbackFilename = "compressed.pdf";
        break;
      }

      case "security": {
        const mode = document.querySelector('input[name="securityMode"]:checked').value;
        const pwd = passwordInput.value;
        if (!pwd) {
          showStatus("Please enter a password.", "error");
          return;
        }
        formData.append("file", selectedFiles[0].file);
        formData.append("password", pwd);
        endpoint = mode === "protect" ? "/api/protect" : "/api/unlock";
        fallbackFilename = mode === "protect" ? "protected.pdf" : "unlocked.pdf";
        break;
      }
    }

    submitBtn.disabled = true;
    const prevLabel = submitLabel.textContent;
    submitLabel.textContent = "Processing...";

    try {
      const response = await fetch(endpoint, { method: "POST", body: formData });
      if (!response.ok) {
        let message = "Something went wrong while processing your file.";
        try {
          const err = await response.json();
          if (err.detail) message = err.detail;
        } catch {
          // ignore JSON parse failure
        }
        throw new Error(message);
      }

      if (activeTool === "extract") {
        const data = await response.json();
        lastExtractedText = data.text || "";
        extractedTextarea.value = lastExtractedText || "(No selectable text found in this PDF.)";
        textStats.textContent = `${data.pages} pages • ${data.words} words • ${data.characters} characters`;
        textResult.hidden = false;
        showStatus("Text extracted successfully.", "success");
      } else {
        const blob = await response.blob();
        const filename = extractFilenameFromHeader(
          response.headers.get("Content-Disposition"),
          fallbackFilename
        );
        triggerDownload(blob, filename);

        if (activeTool === "compress") {
          const orig = Number(response.headers.get("X-Original-Size") || 0);
          const comp = Number(response.headers.get("X-Compressed-Size") || 0);
          const pct = response.headers.get("X-Saved-Percent") || "0";
          const targetKbHeader = response.headers.get("X-Target-KB");
          const targetMet = response.headers.get("X-Target-Met") === "true";
          const alreadyUnder = response.headers.get("X-Already-Under-Target") === "true";

          if (targetKbHeader) {
            const targetBytes = Number(targetKbHeader) * 1024;
            if (alreadyUnder) {
              showStatus(
                `Done! Your PDF (${formatBytes(orig)}) is already under your ${formatBytes(targetBytes)} target — downloaded as ${filename}.`,
                "success"
              );
            } else if (targetMet) {
              showStatus(
                `Done! Downloaded ${filename} — ${formatBytes(orig)} → ${formatBytes(comp)} (saved ${pct}%, fits under ${formatBytes(targetBytes)} target).`,
                "success"
              );
            } else {
              showStatus(
                `Downloaded ${filename} — ${formatBytes(orig)} → ${formatBytes(comp)} (saved ${pct}%). This is the smallest possible size; could not reach ${formatBytes(targetBytes)}.`,
                "success"
              );
            }
          } else {
            showStatus(
              `Done! Downloaded ${filename} — ${formatBytes(orig)} → ${formatBytes(comp)} (saved ${pct}%).`,
              "success"
            );
          }
        } else {
          showStatus(`Done! Downloaded ${filename}.`, "success");
        }
      }
    } catch (err) {
      showStatus(err.message, "error");
    } finally {
      submitBtn.disabled = false;
      submitLabel.textContent = prevLabel;
    }
  }

  // Event wiring
  toolButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchTool(btn.dataset.tool));
  });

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

  dropzone.addEventListener("drop", (e) => {
    addFiles(e.dataTransfer.files);
  });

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
})();
