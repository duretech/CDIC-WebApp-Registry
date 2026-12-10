import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTimes } from "@fortawesome/free-solid-svg-icons";
import { useTranslation } from "react-i18next";
import swal from "sweetalert";
import { getRecordFile, labelForRecordType } from "../../services/recordsRepositoryService";
import { useGlobalSpinnerActionsContext } from "../../context/GlobalSpinnerContext";
import {
  downloadRecordFile,
  fetchRecordBytes,
  mimeTypeForFile,
  openDeviceEntry,
  openRecordOnDevice,
  readDeviceEntryAsDataURL,
} from "./openRecordFile";
import { renderPdfPages } from "./renderPdfPages";

function isMobileApp() {
  return Boolean(window.cordova);
}

function isImage(mimeType, fileName) {
  if (String(mimeType || "").toLowerCase().indexOf("image/") === 0) return true;
  return /\.(png|jpe?g|gif|webp|bmp)$/i.test(fileName || "");
}

function isPdf(mimeType, fileName) {
  if (String(mimeType || "").toLowerCase().indexOf("application/pdf") !== -1) return true;
  return /\.pdf\b/i.test(String(fileName || "").trim());
}

function RecordPreviewModal({ record, documentTypes, onClose }) {
  const { t } = useTranslation();
  const setGlobalSpinner = useGlobalSpinnerActionsContext();
  const pagesRef = useRef(null);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewKind, setPreviewKind] = useState("");
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [openedOnDevice, setOpenedOnDevice] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const deviceEntryRef = useRef(null);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setLoading(true);
    setRendering(false);
    setFile(null);
    setPreviewUrl("");
    setPreviewKind("");
    setUnavailable(false);
    setPdfBytes(null);
    setOpenedOnDevice(false);
    setPreviewError("");
    deviceEntryRef.current = null;
    if (isMobileApp()) {
      const displayName = record.fileName;
      const image = isImage("", displayName);
      const pdf = isPdf("", displayName);
      const mimeType = mimeTypeForFile(displayName, pdf ? "application/pdf" : "");
      const loaded = pdf
        ? fetchRecordBytes(record).then((bytes) => ({ kind: "pdf", bytes }))
        : downloadRecordFile(record).then((entry) => {
          deviceEntryRef.current = entry;
          if (image) return readDeviceEntryAsDataURL(entry).then((url) => ({ kind: "image", url }));
          return openDeviceEntry(entry, mimeType).then(() => ({ kind: "opened" }));
        });
      loaded
        .then((preview) => {
          if (!active || !preview) return;
          setFile({ blob: null, fileName: displayName, mimeType, entry: deviceEntryRef.current });
          if (preview.kind === "image") {
            setPreviewKind("image");
            setPreviewUrl(preview.url);
            return;
          }
          if (preview.kind === "pdf") {
            setPdfBytes(preview.bytes);
            setPreviewKind("pdf-mobile");
            return;
          }
          setOpenedOnDevice(true);
        })
        .catch((error) => {
          if (!active) return;
          setFile({ blob: null, fileName: displayName, mimeType, entry: null });
          setPreviewError((error && error.message) || "");
          setUnavailable(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }
    getRecordFile(record, record.fileName)
      .then((loaded) => {
        if (!active) return;
        setFile(loaded);
        const displayName = loaded.fileName || record.fileName;
        const image = isImage(loaded.mimeType, displayName);
        const pdf = isPdf(loaded.mimeType, displayName);
        if (image || pdf) {
          const source = pdf && String(loaded.blob && loaded.blob.type) !== "application/pdf"
            ? new Blob([loaded.blob], { type: "application/pdf" })
            : loaded.blob;
          objectUrl = URL.createObjectURL(source);
          setPreviewKind(pdf ? "pdf" : "image");
          setPreviewUrl(objectUrl);
        } else {
          setUnavailable(true);
        }
      })
      .catch(() => {
        if (active) setUnavailable(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [record]);

  useEffect(() => {
    if (previewKind !== "pdf-mobile" || !pdfBytes || !pagesRef.current) return undefined;
    const container = pagesRef.current;
    let cancelled = false;
    container.textContent = "";
    setRendering(true);
    renderPdfPages(pdfBytes, container, () => cancelled)
      .then((pdf) => {
        if (pdf && pdf.destroy) pdf.destroy();
        if (cancelled) return;
        if (!container.childNodes.length) {
          setPreviewError("");
          setUnavailable(true);
          setPreviewKind("");
        }
      })
      .catch((error) => {
        if (cancelled) return;
        container.textContent = "";
        setPreviewError((error && error.message) || "");
        setUnavailable(true);
        setPreviewKind("");
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [previewKind, pdfBytes]);

  const download = () => {
    if (!file || saving) return;
    if (!isMobileApp()) {
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      return;
    }
    setSaving(true);
    setGlobalSpinner(true);
    const reopen = deviceEntryRef.current
      ? openDeviceEntry(deviceEntryRef.current, (file && file.mimeType) || mimeTypeForFile(record.fileName, ""))
      : openRecordOnDevice(record);
    reopen
      .catch((error) => {
        swal({
          title: t("Error"),
          text: (error && error.message) || t("Unable to download this file."),
          icon: "error",
          button: t("Close"),
        });
      })
      .finally(() => {
        setSaving(false);
        setGlobalSpinner(false);
      });
  };

  const showNoPreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setUnavailable(true);
  };

  const details = [
    { key: "patient", label: t("Patient"), value: record.patientName, wrap: true },
    { key: "uic", label: t("UIC"), value: record.uic },
    { key: "date", label: t("Date"), value: record.dateLabel },
    { key: "type", label: t("Type"), value: labelForRecordType(record.typeLabel, documentTypes) },
    { key: "programme", label: t("Programme"), value: record.programme, wrap: true },
    { key: "uploadedBy", label: t("Uploaded by"), value: record.uploadedBy, wrap: true },
  ];

  return createPortal(
    <div className="records-repository-modal" role="dialog" aria-modal="true">
      <button type="button" className="records-repository-backdrop" aria-label={t("Close")} onClick={onClose} />
      <div className="records-repository-dialog">
        <div className="records-repository-modal-header">
          <h2>{file ? file.fileName : record.fileName}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")}>
            <FontAwesomeIcon icon={faTimes} />
          </button>
        </div>
        <div className="records-repository-modal-body">
          <div className={`records-repository-preview${previewKind === "pdf-mobile" ? " records-repository-preview-pdf" : ""}`}>
            {loading || rendering ? <p>{t("Loading file...")}</p> : null}
            {!loading && previewUrl && previewKind === "image" ? (
              <img src={previewUrl} alt={t("Record preview")} onError={showNoPreview} />
            ) : null}
            {!loading && previewUrl && previewKind === "pdf" ? (
              <iframe
                className="records-repository-pdf"
                src={`${previewUrl}#toolbar=0&navpanes=0`}
                title={t("Record preview")}
              />
            ) : null}
            {previewKind === "pdf-mobile" ? (
              <div ref={pagesRef} className="records-repository-pdf-pages" />
            ) : null}
            {!loading && !rendering && openedOnDevice ? <p>{t("The file was opened on this device.")}</p> : null}
            {!loading && !rendering && unavailable ? <p>{previewError || t("No preview available")}</p> : null}
          </div>
          <div className="records-repository-meta">
            {details.map((detail) => (
              <p key={detail.key} className={detail.wrap ? "records-repository-meta-wrap" : undefined}>
                <span>{detail.label}</span>
                <strong>{detail.value || t("—")}</strong>
              </p>
            ))}
            <button type="button" className="records-repository-download" onClick={download} disabled={!file || saving}>
              {saving ? t("Downloading") : t("Download")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default RecordPreviewModal;
