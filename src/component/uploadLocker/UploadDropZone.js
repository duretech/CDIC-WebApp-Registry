import React, { useRef, useState } from "react";
import { ReactFinalForm } from "@dhis2/ui";
import { useTranslation } from "react-i18next";
import CloseIcon from "@material-ui/icons/Close";
import InsertDriveFileOutlinedIcon from "@material-ui/icons/InsertDriveFileOutlined";
import {
  ACCEPT_ATTRIBUTE,
  MAX_FILE_SIZE_MB,
  getDataElementLabel,
  normalizeUploadFile,
  validateUploadFile,
} from "./uploadEventUtils";

const { Field } = ReactFinalForm;

const MOBILE_CHOOSER_ACCEPT = "image/jpeg,image/png,image/jpg,application/pdf";

const hasNativeChooser = () =>
  typeof window !== "undefined" &&
  window.cordova &&
  window.chooser &&
  typeof window.chooser.getFile === "function";

const isMobileUpload = () =>
  typeof window !== "undefined" &&
  (Boolean(window.cordova) || window.document.body.clientWidth < 800);

function bytesFromBase64(base64) {
  const cleaned = String(base64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  if (!cleaned) return null;
  const binary = window.atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesLookBlank(bytes) {
  if (!bytes || !bytes.length) return true;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== 0) return false;
  }
  return true;
}

function fileFromBytes(bytes, name, type) {
  if (bytesLookBlank(bytes)) return null;
  const fileName = name || "upload";
  const mime = type || "application/octet-stream";
  try {
    const file = new File([bytes], fileName, { type: mime });
    if (file && file.size) return file;
  } catch (e) {
    // Older Android WebViews can throw or create a 0-byte File.
  }
  const blob = new Blob([bytes], { type: mime });
  if (!blob.size) return null;
  blob.name = fileName;
  blob.lastModified = Date.now();
  return blob;
}

function bytesFromChooserData(data) {
  if (!data) return null;
  if (data instanceof Uint8Array) return data.byteLength ? data : null;
  if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView && ArrayBuffer.isView(data)) {
    const view = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    return view.byteLength ? view : null;
  }
  if (data instanceof ArrayBuffer) return data.byteLength ? new Uint8Array(data) : null;
  if (typeof Blob !== "undefined" && data instanceof Blob) return null;
  if (typeof data === "string") {
    const comma = data.indexOf(",");
    return bytesFromBase64(comma >= 0 ? data.slice(comma + 1) : data);
  }
  if (Array.isArray(data)) return data.length ? new Uint8Array(data) : null;
  // Cordova can serialize typed arrays as objects with numeric keys.
  if (typeof data === "object" && typeof data.length === "number" && data.length > 0) {
    const bytes = new Uint8Array(data.length);
    let sawValue = false;
    for (let i = 0; i < data.length; i++) {
      if (typeof data[i] === "number") {
        bytes[i] = data[i];
        sawValue = true;
      }
    }
    return sawValue ? bytes : null;
  }
  return null;
}

function readBlobBytes(blob) {
  if (blob && typeof blob.arrayBuffer === "function") return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

async function rebuildFileWithContent(file) {
  if (!file) return null;
  if (file.size) return file;
  try {
    const bytes = new Uint8Array(await readBlobBytes(file));
    return fileFromBytes(bytes, file.name, file.type) || file;
  } catch (e) {
    return file;
  }
}

function readUriAsFile(uri, name, type) {
  return new Promise((resolve) => {
    if (!uri || typeof window.resolveLocalFileSystemURL !== "function") {
      resolve(null);
      return;
    }
    window.resolveLocalFileSystemURL(
      uri,
      (entry) => {
        entry.file(
          (nativeFile) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              try {
                resolve(
                  fileFromBytes(
                    new Uint8Array(reader.result),
                    name || nativeFile.name,
                    type || nativeFile.type
                  )
                );
              } catch (e) {
                resolve(null);
              }
            };
            reader.onerror = () => resolve(null);
            reader.readAsArrayBuffer(nativeFile);
          },
          () => resolve(null)
        );
      },
      () => resolve(null)
    );
  });
}

async function fileFromChooser(picked) {
  if (!picked) return null;
  const type = picked.mediaType || picked.type || "";
  const name = picked.name || "upload";

  // Cordova already returns the image bytes. Prefer those over fetch(dataURI),
  // which the app CSP connect-src blocks on Android and iOS.
  try {
    if (typeof Blob !== "undefined" && picked.data instanceof Blob && picked.data.size) {
      const blobFile = fileFromBytes(
        new Uint8Array(await readBlobBytes(picked.data)),
        name,
        type || picked.data.type
      );
      if (blobFile && blobFile.size) return blobFile;
    }
    const fromData = bytesFromChooserData(picked.data);
    const dataFile = fileFromBytes(fromData, name, type);
    if (dataFile && dataFile.size) return dataFile;
  } catch (e) {
    // Fall through to the data URI / URI readers.
  }

  try {
    if (picked.dataURI && typeof picked.dataURI === "string") {
      const comma = picked.dataURI.indexOf(",");
      const base64 = comma >= 0 ? picked.dataURI.slice(comma + 1) : picked.dataURI;
      const dataUriFile = fileFromBytes(bytesFromBase64(base64), name, type);
      if (dataUriFile && dataUriFile.size) return dataUriFile;
    }
  } catch (e) {
    // Fall through to the native URI reader.
  }

  if (picked.uri) {
    const uriFile = await readUriAsFile(picked.uri, name, type);
    if (uriFile && uriFile.size) return uriFile;
  }
  return null;
}

function selectedUploadFile(value) {
  if (Array.isArray(value)) return value[0] || null;
  if (value && typeof value === "object" && value.size) return value;
  return null;
}

function DropZoneInput({ input, meta, label, required }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const file = selectedUploadFile(input.value);
  const showError = meta.error && (meta.touched || meta.submitFailed);
  const nativeChooser = hasNativeChooser();
  const mobileUpload = isMobileUpload();

  const setFiles = async (fileList) => {
    const selected = fileList && fileList.length > 0
      ? Array.from(fileList).slice(0, 1)
      : [];
    const files = [];
    for (let i = 0; i < selected.length; i++) {
      const withContent = mobileUpload
        ? await rebuildFileWithContent(selected[i])
        : selected[i];
      files.push(normalizeUploadFile(withContent));
    }
    input.onChange(files);
    input.onBlur();
  };

  const openBrowse = async () => {
    if (nativeChooser) {
      try {
        const picked = await window.chooser.getFile(MOBILE_CHOOSER_ACCEPT);
        if (!picked) return;
        const nativeFile = await fileFromChooser(picked);
        if (nativeFile && nativeFile.size) {
          await setFiles([nativeFile]);
          return;
        }
      } catch (e) {
        // The picker was cancelled, or native conversion failed.
      }
      if (inputRef.current) inputRef.current.click();
      return;
    }
    if (inputRef.current) inputRef.current.click();
  };

  const onDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    setFiles(e.dataTransfer.files);
  };

  const onDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragActive) setDragActive(true);
  };

  return (
    <div className="upload-locker-dropzone-wrapper">
      <span className="upload-locker-sr-only">
        {label}
        {required ? " *" : ""}
      </span>
      <div
        className={`upload-locker-dropzone${dragActive ? " drag-active" : ""}${showError ? " has-error" : ""}`}
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        onClick={!file && (nativeChooser || mobileUpload) ? openBrowse : undefined}
        onKeyDown={(e) => {
          if (!file && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            openBrowse();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label={label}
      >
        {!file && (
          <input
            ref={inputRef}
            className="upload-locker-file-input"
            type="file"
            accept={mobileUpload ? "image/*,.jpg,.jpeg,.png,.pdf,application/pdf" : ACCEPT_ATTRIBUTE}
            aria-label={label}
            onClick={(e) => {
              e.stopPropagation();
              if (nativeChooser) e.preventDefault();
            }}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onChange={(e) => {
              setFiles(e.target.files);
              e.target.value = "";
            }}
            style={nativeChooser ? { display: "none" } : undefined}
          />
        )}
        {file ? (
          <div className="upload-locker-file">
            <InsertDriveFileOutlinedIcon fontSize="small" />
            <span className="upload-locker-file-name" title={file.name}>
              {file.name}
            </span>
            <button
              type="button"
              className="upload-locker-file-remove"
              title={t("Remove")}
              aria-label={t("Remove")}
              onClick={(e) => {
                e.stopPropagation();
                setFiles([]);
              }}
            >
              <CloseIcon fontSize="small" />
            </button>
          </div>
        ) : (
          <>
            <div className="upload-locker-dropzone-text">
              {t("Drag a scan or photo here, or")}{" "}
              <span className="upload-locker-browse">{t("browse")}</span>
            </div>
            <div className="upload-locker-dropzone-hint">
              {t("JPG, PNG or PDF")} ({t("max")} {MAX_FILE_SIZE_MB} MB)
            </div>
          </>
        )}
      </div>
      {showError && (
        <div className="upload-locker-error" role="alert">
          {meta.error}
        </div>
      )}
    </div>
  );
}

function UploadDropZone({ fieldData }) {
  const { t } = useTranslation();
  const dataElement = fieldData.dataElement;
  return (
    <Field
      name={dataElement.id}
      label={getDataElementLabel(dataElement)}
      required
      validate={(value) => validateUploadFile(value, t)}
      component={DropZoneInput}
    />
  );
}

export default UploadDropZone;
