import React, { useEffect, useMemo, useState } from "react";
import TextField from "@material-ui/core/TextField";
import InputAdornment from "@material-ui/core/InputAdornment";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSearch } from "@fortawesome/free-solid-svg-icons";
import { useTranslation } from "react-i18next";
import swal from "sweetalert";
import FooterMenu from "../../component/layout/FooterMenu";
import "../../assets/css/customstyles.css";
import { getDocumentTypeOptions, getRecordFile, getRecords } from "../../services/recordsRepositoryService";
import RecordsFilters from "./RecordsFilters";
import RecordsTable from "./RecordsTable";
import RecordPreviewModal from "./RecordPreviewModal";
import {
  defaultFilters,
  filterRecords,
  isInvertedRange,
  patientOptions,
} from "./filterRecords";

function RecordsRepository() {
  const { t } = useTranslation();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(defaultFilters);
  const [documentTypes, setDocumentTypes] = useState([]);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    let active = true;
    getRecords()
      .then((rows) => {
        if (active) setRecords(rows);
      })
      .catch((error) => {
        if (active) setLoadError(error.message || t("Unable to load records."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [t]);

  useEffect(() => {
    let active = true;
    getDocumentTypeOptions()
      .then((options) => {
        if (active) setDocumentTypes(options);
      })
      .catch(() => {
        if (active) setDocumentTypes([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const patients = useMemo(() => patientOptions(records), [records]);
  const visible = useMemo(
    () => filterRecords(records, filters, search, documentTypes),
    [records, filters, search, documentTypes]
  );

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const clearFilters = () => {
    setFilters(defaultFilters);
    setSearch("");
  };

  const showError = (message) => {
    swal({ title: t("Error"), text: message, icon: "error", button: t("Close") });
  };

  const downloadRecord = (record) => {
    getRecordFile(record, record.fileName)
      .then((file) => {
        const url = URL.createObjectURL(file.blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      })
      .catch((error) => showError(error.message || t("Unable to download this file.")));
  };

  let emptyMessage = t("No records match the current search or filters.");
  if (loading) emptyMessage = t("Loading records...");
  else if (loadError) emptyMessage = loadError;
  else if (isInvertedRange(filters)) emptyMessage = t("The from date is after the to date.");

  return (
    <section className="searchcustombg searchtabmaindiv records-repository-page" style={{ flexGrow: 1, padding: 0 }}>
      <FooterMenu />
      <div className="searchformcontainer records-repository-content">
      <div className="records-repository-heading">
        <p className="searchformheading">
          <span>{t("Records Repository")}</span>
        </p>
        <p className="records-repository-subtitle">{t("National screening line list of uploaded patient records.")}</p>
      </div>
      <div className="records-repository-search">
        <TextField
          fullWidth
          variant="outlined"
          placeholder={t("Search by patient, UIC or file name")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <FontAwesomeIcon icon={faSearch} />
              </InputAdornment>
            ),
          }}
        />
      </div>
      <RecordsFilters
        filters={filters}
        patients={patients}
        types={documentTypes}
        onChange={updateFilter}
        onClear={clearFilters}
      />
      <RecordsTable
        records={loading || loadError ? [] : visible}
        emptyMessage={emptyMessage}
        onView={setPreview}
        onDownload={downloadRecord}
      />
      {preview ? (
        <RecordPreviewModal
          record={preview}
          onClose={() => setPreview(null)}
        />
      ) : null}
      </div>
    </section>
  );
}

export default RecordsRepository;

