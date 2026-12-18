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

const hasNativeChooser = () =>
  typeof window !== "undefined" &&
  window.cordova &&
  window.chooser &&
  typeof window.chooser.getFile === "function";

async function fileFromChooser(picked) {
  if (!picked) return null;
  const type = picked.mediaType || picked.type || "";
  const name = picked.name || "upload";
  try {
    if (picked.dataURI) {
      const blob = await (await fetch(picked.dataURI)).blob();
      return new File([blob], name, { type: blob.type || type });
    }
    if (picked.data) {
      const bytes = picked.data instanceof Blob ? picked.data : new Uint8Array(picked.data);
      return new File([bytes], name, { type });
    }
  } catch (e) {
    return null;
  }
  return null;
}

function DropZoneInput({ input, meta, label, required }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const file = Array.isArray(input.value) ? input.value[0] : null;
  const showError = meta.error && (meta.touched || meta.submitFailed);

  const setFiles = (fileList) => {
    const files = fileList && fileList.length > 0
      ? Array.from(fileList).slice(0, 1).map(normalizeUploadFile)
      : [];
    input.onChange(files);
    input.onBlur();
  };

  const openBrowse = async () => {
    if (hasNativeChooser()) {
      try {
        const picked = await window.chooser.getFile({
          mimeTypes: ["image/jpeg", "image/png", "application/pdf"],
        });
        const nativeFile = await fileFromChooser(picked);
        if (nativeFile) setFiles([nativeFile]);
      } catch (e) {
        // The picker was cancelled.
      }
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
        onClick={!file && hasNativeChooser() ? openBrowse : undefined}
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
        {!file && !hasNativeChooser() && (
          <input
            ref={inputRef}
            className="upload-locker-file-input"
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            aria-label={label}
            onClick={(e) => e.stopPropagation()}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onChange={(e) => {
              setFiles(e.target.files);
              e.target.value = "";
            }}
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
