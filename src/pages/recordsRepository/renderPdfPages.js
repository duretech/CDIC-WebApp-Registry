let pdfJsPromise = null;

export function pdfAssetUrls(fileName) {
  const origin = window.location.origin;
  if (!origin || origin === "null") return [`pdfjs/${fileName}`];
  return [`${origin}/pdfjs/${fileName}`];
}

function configurePdfJs(lib) {
  const workerSrc = pdfAssetUrls("pdf.worker.min.js")[0];
  if (lib.GlobalWorkerOptions) lib.GlobalWorkerOptions.workerSrc = workerSrc;
  if (lib.PDFWorkerUtil) {
    lib.PDFWorkerUtil.isWorkerDisabled = true;
    lib.PDFWorkerUtil.fallbackWorkerSrc = workerSrc;
  }
  window.pdfjsLib = lib;
  return lib;
}

function libraryOnWindow() {
  const lib = window.pdfjsLib || window["pdfjs-dist/build/pdf"];
  return lib && lib.getDocument ? lib : null;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => {
      const lib = libraryOnWindow();
      if (lib) resolve(lib);
      else reject(new Error("missing export"));
    };
    script.onerror = () => reject(new Error("missing file"));
    document.head.appendChild(script);
  });
}

function loadPdfJs() {
  const ready = libraryOnWindow();
  if (ready) return Promise.resolve(configurePdfJs(ready));
  if (pdfJsPromise) return pdfJsPromise;
  if (typeof window.globalThis === "undefined") window.globalThis = window;
  const urls = pdfAssetUrls("pdf.min.js");
  let attempt = Promise.resolve(null);
  urls.forEach((url) => {
    attempt = attempt.then((lib) => lib || loadScript(url).catch(() => null));
  });
  pdfJsPromise = attempt.then((lib) => {
    if (!lib) {
      pdfJsPromise = null;
      throw new Error("PDF preview could not be loaded.");
    }
    return configurePdfJs(lib);
  });
  return pdfJsPromise;
}

function bytesFromBase64(value) {
  const payload = String(value).indexOf(",") === -1 ? String(value) : String(value).split(",").pop();
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function toUint8Array(source) {
  if (source instanceof Uint8Array) return Promise.resolve(source);
  if (source instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(source));
  if (typeof source === "string") return Promise.resolve(bytesFromBase64(source));
  if (source && source.arrayBuffer) {
    return source.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(source);
  });
}

export async function renderPdfPages(blob, container, isCancelled) {
  const pdfjsLib = await loadPdfJs();
  if (isCancelled()) return null;
  const data = await toUint8Array(blob);
  const task = pdfjsLib.getDocument({ data: data.slice(), isEvalSupported: true, disableWorker: true });
  const pdf = await task.promise;
  try {
    const availableWidth = container.clientWidth || (container.parentElement && container.parentElement.clientWidth) || 320;
    const width = Math.max(availableWidth - 8, 240);
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      if (isCancelled()) return pdf;
      const page = await pdf.getPage(pageNumber);
      const unscaled = page.getViewport({ scale: 1 });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: (width / unscaled.width) * ratio });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = "100%";
      canvas.style.height = "auto";
      canvas.setAttribute("aria-label", `Page ${pageNumber}`);
      const context = canvas.getContext("2d");
      await page.render({ canvasContext: context, viewport }).promise;
      if (isCancelled()) return pdf;
      container.appendChild(canvas);
      if (page.cleanup) page.cleanup();
    }
    return pdf;
  } catch (error) {
    if (pdf && pdf.destroy) pdf.destroy();
    throw error;
  }
}
