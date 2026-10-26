import React, { useRef, useState } from "react";
import { ReactFinalForm } from "@dhis2/ui";
import { useTranslation } from "react-i18next";
import CloseIcon from "@material-ui/icons/Close";
import InsertDriveFileOutlinedIcon from "@material-ui/icons/InsertDriveFileOutlined";
import {
  ACCEPT_ATTRIBUTE,
  MAX_FILE_SIZE_MB,
  getDataElementLabel,
  validateUploadFile,
} from "./uploadEventUtils";

const { Field } = ReactFinalForm;

function DropZoneInput({ input, meta, label, required }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const file = Array.isArray(input.value) ? input.value[0] : null;
  const showError = meta.error && (meta.touched || meta.submitFailed);

  const setFiles = (fileList) => {
    input.onChange(fileList && fileList.length > 0 ? Array.from(fileList) : []);
    input.onBlur();
  };

  const openBrowse = () => inputRef.current && inputRef.current.click();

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
        onClick={file ? undefined : openBrowse}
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
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          style={{ display: "none" }}
          onChange={(e) => {
            setFiles(e.target.files);
            e.target.value = "";
          }}
        />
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
