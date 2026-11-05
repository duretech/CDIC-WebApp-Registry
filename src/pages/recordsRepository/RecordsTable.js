import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faDownload, faEye } from "@fortawesome/free-solid-svg-icons";
import { useTranslation } from "react-i18next";
import { labelForRecordType } from "../../services/recordsRepositoryService";

function rowKey(record, index) {
  return `${record.eventUid || ""}:${record.dataElementUid || ""}:${record.id}:${index}`;
}

function TruncatedText({ value }) {
  const ref = useRef(null);
  const [title, setTitle] = useState("");
  const text = value == null ? "" : String(value);
  const measure = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    const next = node.scrollWidth - node.clientWidth > 1 ? text : "";
    setTitle((current) => (current === next ? current : next));
  }, [text]);

  useLayoutEffect(() => {
    measure();
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <span ref={ref} className="records-repository-cell-text" title={title || undefined}>
      {text}
    </span>
  );
}

function RecordsTable({ records, documentTypes, listKey, emptyMessage, onView, onDownload, downloadingId }) {
  const { t } = useTranslation();

  return (
    <div className="records-repository-table-wrap">
      <table className="records-repository-table">
        <colgroup>
          <col className="records-repository-col-file" />
          <col className="records-repository-col-patient" />
          <col className="records-repository-col-uic" />
          <col className="records-repository-col-date" />
          <col className="records-repository-col-type" />
          <col className="records-repository-col-view" />
          <col className="records-repository-col-download" />
        </colgroup>
        <thead>
          <tr>
            <th>{t("File Name")}</th>
            <th>{t("Patient")}</th>
            <th>{t("UIC")}</th>
            <th>{t("Date")}</th>
            <th>{t("Type")}</th>
            <th className="records-repository-action">{t("View")}</th>
            <th className="records-repository-action">{t("Download")}</th>
          </tr>
        </thead>
        <tbody key={listKey || "records"}>
          {records.length === 0 ? (
            <tr key="empty">
              <td colSpan="7" className="records-repository-empty">{emptyMessage}</td>
            </tr>
          ) : records.map((record, index) => {
            const downloading = Boolean(downloadingId) && downloadingId === record.id;
            return (
            <tr key={rowKey(record, index)}>
              <td className="records-repository-cell"><TruncatedText value={record.fileName} /></td>
              <td className="records-repository-cell"><TruncatedText value={record.patientName} /></td>
              <td className="records-repository-cell"><TruncatedText value={record.uic} /></td>
              <td className="records-repository-cell"><TruncatedText value={record.dateLabel || t("—")} /></td>
              <td className="records-repository-cell"><TruncatedText value={labelForRecordType(record.typeLabel, documentTypes) || t("—")} /></td>
              <td className="records-repository-action">
                <button
                  type="button"
                  className="records-repository-icon-button"
                  title={t("View record")}
                  aria-label={t("View record")}
                  onClick={() => onView(record)}
                >
                  <FontAwesomeIcon icon={faEye} />
                </button>
              </td>
              <td className="records-repository-action">
                <button
                  type="button"
                  className="records-repository-icon-button"
                  title={downloading ? t("Downloading") : t("Download record")}
                  aria-label={downloading ? t("Downloading") : t("Download record")}
                  aria-busy={downloading}
                  disabled={downloading}
                  onClick={() => onDownload(record)}
                >
                  {downloading ? (
                    <span className="records-repository-row-loader" aria-hidden="true" />
                  ) : (
                    <FontAwesomeIcon icon={faDownload} />
                  )}
                </button>
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default RecordsTable;
