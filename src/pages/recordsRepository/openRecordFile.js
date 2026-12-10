import { getRecordFile, safeFileName } from "../../services/recordsRepositoryService";

const EXTENSION_MIME = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  heic: "image/heic",
  txt: "text/plain",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function mimeTypeForFile(fileName, reported) {
  const type = String(reported || "").split(";")[0].trim().toLowerCase();
  if (type && type !== "application/octet-stream") return type;
  const extension = String(fileName || "").split(".").pop().toLowerCase();
  return EXTENSION_MIME[extension] || type || "application/octet-stream";
}

function toError(error, fallback) {
  if (error instanceof Error && error.message) return error;
  if (typeof error === "string" && error) return new Error(error);
  if (error && (error.message || error.error)) return new Error(String(error.message || error.error));
  return new Error(fallback);
}

function uniqueUrls(urls) {
  return urls.filter((url, index) => url && urls.indexOf(url) === index);
}

function storagePaths() {
  const file = window.cordova.file || {};
  const ios = window.cordova.platformId === "ios";
  const paths = ios
    ? [file.documentsDirectory, file.dataDirectory, file.cacheDirectory, file.tempDirectory]
    : [file.externalDataDirectory, file.dataDirectory, file.cacheDirectory, file.tempDirectory];
  return paths.filter(Boolean);
}

function processIOSFileUrl(fileUrl) {
  let next = fileUrl || "";
  if (next.indexOf("http://localhost") !== -1 || next.indexOf("http:/localhost") !== -1) {
    const pathMatch = next.match(/\/Users\/.*$/) || next.match(/\/var\/.*$/);
    if (pathMatch) next = `file://${pathMatch[0]}`;
  }
  try {
    return encodeURI(next);
  } catch (error) {
    return next;
  }
}

function processAndroidFileUrl(fileUrl) {
  const next = fileUrl || "";
  if (next.indexOf("content://") === 0) return next;
  if (next.indexOf("file://") !== 0 && next.indexOf("content://") !== 0) {
    return `file://${next}`;
  }
  return next;
}

function openUrls(fileEntry) {
  const file = window.cordova.file || {};
  const nativeUrl = fileEntry.nativeURL || "";
  const ios = window.cordova.platformId === "ios";
  if (ios) {
    return uniqueUrls([
      processIOSFileUrl(nativeUrl),
      file.documentsDirectory ? file.documentsDirectory + fileEntry.name : "",
      fileEntry.fullPath ? `file://${fileEntry.fullPath}` : "",
      nativeUrl,
    ]);
  }
  return uniqueUrls([
    processAndroidFileUrl(nativeUrl),
    file.externalDataDirectory ? file.externalDataDirectory + fileEntry.name : "",
    fileEntry.fullPath ? `file://${fileEntry.fullPath}` : "",
    nativeUrl.replace("file://", "content://"),
  ]);
}

function writeFile(directoryUrl, fileName, blob) {
  return new Promise((resolve, reject) => {
    const fail = (error) => reject(toError(error, "Unable to save this file on the device."));
    window.resolveLocalFileSystemURL(directoryUrl, (directory) => {
      directory.getFile(fileName, { create: true, exclusive: false }, (fileEntry) => {
        fileEntry.createWriter((writer) => {
          writer.onwriteend = () => resolve(fileEntry);
          writer.onerror = () => fail(writer.error);
          writer.write(blob);
        }, fail);
      }, fail);
    }, fail);
  });
}

function openWithFileOpener(fileEntry, mimeType) {
  const opener = window.cordova.plugins && window.cordova.plugins.fileOpener2;
  if (!opener) {
    return Promise.reject(new Error("No app is available to open this file."));
  }
  const urls = openUrls(fileEntry);
  const tryOpen = (index) => new Promise((resolve, reject) => {
    if (index >= urls.length) {
      reject(new Error("No app is available to open this file."));
      return;
    }
    opener.open(urls[index], mimeType, {
      success: () => resolve(),
      error: () => {
        tryOpen(index + 1).then(resolve, reject);
      },
    });
  });
  return tryOpen(0);
}

async function saveAndOpen(blob, fileName, mimeType) {
  const paths = storagePaths();
  if (!paths.length) {
    throw new Error("Unable to save this file on the device.");
  }
  let lastError = null;
  for (let index = 0; index < paths.length; index += 1) {
    try {
      const entry = await writeFile(paths[index], fileName, blob);
      try {
        await openWithFileOpener(entry, mimeType);
        return;
      } catch (openError) {
        const error = toError(openError, "No app is available to open this file.");
        error.saved = true;
        throw error;
      }
    } catch (error) {
      if (error && error.saved) throw error;
      lastError = error;
    }
  }
  throw toError(lastError, "Unable to save this file on the device.");
}

function recordFileUrl(record) {
  const runtime = window.RUNTIME_CONFIG || {};
  const api = runtime.apiServiceKey || "https://stagingcdic.imonitorplus.com/service/api/";
  if (!record || !record.eventUid || !record.dataElementUid) {
    throw new Error("Event UID and data element UID are required to retrieve this file.");
  }
  return `${api}events/files?eventUid=${encodeURIComponent(record.eventUid)}&dataElementUid=${encodeURIComponent(record.dataElementUid)}`;
}

function deviceDirectory() {
  const file = (window.cordova && window.cordova.file) || {};
  if (window.cordova.platformId === "ios") {
    return file.documentsDirectory || file.dataDirectory || file.cacheDirectory;
  }
  return file.externalDataDirectory || file.dataDirectory || file.cacheDirectory;
}

export function deviceFileName(name) {
  const source = safeFileName(name || "record");
  const match = source.match(/\.([A-Za-z0-9]+)$/);
  const extension = match ? match[1].toLowerCase() : "";
  const base = (match ? source.slice(0, match.index) : source)
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const safeBase = (base || "record").slice(0, 60);
  return extension ? `${safeBase}.${extension}` : safeBase;
}

export function fetchRecordBytes(record) {
  const http = window.cordova && window.cordova.plugin && window.cordova.plugin.http;
  if (!http || !http.sendRequest) {
    return Promise.reject(new Error("Unable to load this file."));
  }
  const runtime = window.RUNTIME_CONFIG || {};
  const headers = {};
  if (runtime.basicAuth) headers.Authorization = runtime.basicAuth;
  return new Promise((resolve, reject) => {
    http.sendRequest(
      recordFileUrl(record),
      { method: "get", responseType: "arraybuffer", headers },
      (response) => {
        const data = response && response.data !== undefined ? response.data : response;
        if (!data) {
          reject(new Error("File could not be loaded."));
          return;
        }
        resolve(data);
      },
      (error) => reject(toError(error, "File could not be loaded."))
    );
  });
}

export function downloadRecordFile(record) {
  const http = window.cordova && window.cordova.plugin && window.cordova.plugin.http;
  if (!http || !http.downloadFile) {
    return Promise.reject(new Error("Unable to download this file."));
  }
  const fileName = deviceFileName(record.fileName);
  const directory = deviceDirectory();
  if (!directory) {
    return Promise.reject(new Error("Unable to save this file on the device."));
  }
  const runtime = window.RUNTIME_CONFIG || {};
  const headers = {};
  if (runtime.basicAuth) headers.Authorization = runtime.basicAuth;
  return new Promise((resolve, reject) => {
    http.downloadFile(
      recordFileUrl(record),
      {},
      headers,
      directory + fileName,
      (entry) => resolve(entry || { nativeURL: directory + fileName, name: fileName }),
      (error) => reject(toError(error, "Unable to download this file."))
    );
  });
}

export function openDeviceEntry(entry, mimeType) {
  const opener = window.cordova && window.cordova.plugins && window.cordova.plugins.fileOpener2;
  const url = entry && (entry.nativeURL || (entry.toURL && entry.toURL()));
  if (!opener || !url) {
    return Promise.reject(new Error("No app is available to open this file."));
  }
  return new Promise((resolve, reject) => {
    opener.open(url, mimeType, {
      success: () => resolve(entry),
      error: (error) => reject(toError(error, "No app is available to open this file.")),
    });
  });
}

function readDeviceFile(entry, method) {
  return new Promise((resolve, reject) => {
    const fail = (error) => reject(toError(error, "File could not be loaded."));
    const read = (fileEntry) => {
      fileEntry.file((file) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = () => fail(reader.error);
        reader[method](file);
      }, fail);
    };
    if (entry && entry.file) {
      read(entry);
      return;
    }
    const url = entry && (entry.nativeURL || (entry.toURL && entry.toURL()));
    if (!url || !window.resolveLocalFileSystemURL) {
      fail();
      return;
    }
    window.resolveLocalFileSystemURL(url, read, fail);
  });
}

export function readDeviceEntryAsDataURL(entry) {
  return readDeviceFile(entry, "readAsDataURL");
}

export function readDeviceEntryAsArrayBuffer(entry) {
  return readDeviceFile(entry, "readAsArrayBuffer");
}

export function openRecordOnDevice(record) {
  const fileName = safeFileName(record && record.fileName);
  const mimeType = mimeTypeForFile(fileName, "");
  const http = window.cordova && window.cordova.plugin && window.cordova.plugin.http;
  if (http && http.downloadFile) {
    return downloadRecordFile(record).then((entry) => openDeviceEntry(entry, mimeType));
  }
  return getRecordFile(record, fileName).then((file) => downloadOrOpenRecord(file));
}

function browserDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadOrOpenRecord(file) {
  if (!file || !file.blob) {
    return Promise.reject(new Error("Unable to download this file."));
  }
  const fileName = safeFileName(file.fileName);
  const mimeType = mimeTypeForFile(fileName, file.mimeType || file.blob.type);
  const blob = file.blob.type === mimeType ? file.blob : new Blob([file.blob], { type: mimeType });
  if (window.cordova && window.cordova.file && window.resolveLocalFileSystemURL) {
    return saveAndOpen(blob, deviceFileName(file.fileName), mimeType);
  }
  browserDownload(blob, fileName);
  return Promise.resolve();
}
