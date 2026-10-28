import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faDownload, faEye } from "@fortawesome/free-solid-svg-icons";
import { useTranslation } from "react-i18next";

function rowKey(record, index) {
  return `${record.eventUid || ""}:${record.dataElementUid || ""}:${record.id}:${index}`;
}

function RecordsTable({ records, listKey, emptyMessage, onView, onDownload }) {
  const { t } = useTranslation();

  return (
    <div className="records-repository-table-wrap">
      <table className="records-repository-table">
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
          ) : records.map((record, index) => (
            <tr key={rowKey(record, index)}>
              <td>{record.fileName}</td>
              <td>{record.patientName}</td>
              <td>{record.uic}</td>
              <td>{record.dateLabel || t("—")}</td>
              <td>{record.typeLabel || t("—")}</td>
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
                  title={t("Download record")}
                  aria-label={t("Download record")}
                  onClick={() => onDownload(record)}
                >
                  <FontAwesomeIcon icon={faDownload} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default RecordsTable;
