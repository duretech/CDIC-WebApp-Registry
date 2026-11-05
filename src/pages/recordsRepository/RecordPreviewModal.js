import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTimes } from "@fortawesome/free-solid-svg-icons";
import { useTranslation } from "react-i18next";
import { getRecordFile, labelForRecordType } from "../../services/recordsRepositoryService";

function isImage(mimeType, fileName) {
  if (String(mimeType || "").toLowerCase().indexOf("image/") === 0) return true;
  return /\.(png|jpe?g|gif|webp|bmp)$/i.test(fileName || "");
}

function isPdf(mimeType, fileName) {
  if (String(mimeType || "").toLowerCase().indexOf("application/pdf") !== -1) return true;
  return /\.pdf$/i.test(fileName || "");
}

function RecordPreviewModal({ record, documentTypes, onClose }) {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewKind, setPreviewKind] = useState("");
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setLoading(true);
    setFile(null);
    setPreviewUrl("");
    setPreviewKind("");
    setUnavailable(false);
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

  const download = () => {
    if (!file) return;
    const url = URL.createObjectURL(file.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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
          <div className="records-repository-preview">
            {loading ? <p>{t("Loading file...")}</p> : null}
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
            {!loading && unavailable ? <p>{t("No preview available")}</p> : null}
          </div>
          <div className="records-repository-meta">
            {details.map((detail) => (
              <p key={detail.key} className={detail.wrap ? "records-repository-meta-wrap" : undefined}>
                <span>{detail.label}</span>
                <strong>{detail.value || t("—")}</strong>
              </p>
            ))}
            <button type="button" className="records-repository-download" onClick={download} disabled={!file}>
              {t("Download")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default RecordPreviewModal;
