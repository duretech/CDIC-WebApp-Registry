import React from "react";
import FirstPageIcon from "@material-ui/icons/FirstPage";
import LastPageIcon from "@material-ui/icons/LastPage";
import KeyboardArrowLeft from "@material-ui/icons/KeyboardArrowLeft";
import KeyboardArrowRight from "@material-ui/icons/KeyboardArrowRight";
import { useTranslation } from "react-i18next";

export const RECORD_PAGE_SIZES = [10, 15, 20, 25, 30];

function RecordsPagination({ page, rowsPerPage, total, onPageChange, onRowsPerPageChange }) {
  const { t } = useTranslation();
  const pageCount = Math.max(1, Math.ceil(total / rowsPerPage));
  const from = total === 0 ? 0 : (page - 1) * rowsPerPage + 1;
  const to = Math.min(total, page * rowsPerPage);

  return (
    <div className="records-repository-pagination">
      <span>{t("Rows per page")}</span>
      <select
        aria-label={t("Rows per page")}
        value={rowsPerPage}
        onChange={(event) => onRowsPerPageChange(Number(event.target.value))}
      >
        {RECORD_PAGE_SIZES.map((size) => (
          <option key={size} value={size}>{size}</option>
        ))}
      </select>
      <span className="records-repository-pagination-range">
        {from}-{to} {t("of")} {total}
      </span>
      <button type="button" aria-label={t("First page")} disabled={page <= 1} onClick={() => onPageChange(1)}>
        <FirstPageIcon />
      </button>
      <button type="button" aria-label={t("Previous page")} disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        <KeyboardArrowLeft />
      </button>
      <button type="button" aria-label={t("Next page")} disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
        <KeyboardArrowRight />
      </button>
      <button type="button" aria-label={t("Last page")} disabled={page >= pageCount} onClick={() => onPageChange(pageCount)}>
        <LastPageIcon />
      </button>
    </div>
  );
}

export default RecordsPagination;
