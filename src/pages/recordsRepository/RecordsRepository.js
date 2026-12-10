import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import TextField from "@material-ui/core/TextField";
import InputAdornment from "@material-ui/core/InputAdornment";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSearch } from "@fortawesome/free-solid-svg-icons";
import { useTranslation } from "react-i18next";
import swal from "sweetalert";
import FooterMenu from "../../component/layout/FooterMenu";
import "../../assets/css/customstyles.css";
import { useGlobalSpinnerActionsContext } from "../../context/GlobalSpinnerContext";
import { documentTypeOptionsFromMetadata, getRecordFile, getRecords } from "../../services/recordsRepositoryService";
import OfflineDb from "../../db";
import RecordsFilters from "./RecordsFilters";
import RecordsPagination from "./RecordsPagination";
import RecordsTable from "./RecordsTable";
import RecordPreviewModal from "./RecordPreviewModal";
import { openRecordOnDevice } from "./openRecordFile";
import {
  defaultFilters,
  filterRecords,
  isInvertedRange,
  patientOptions,
} from "./filterRecords";

function RecordsRepository() {
  const { t, i18n } = useTranslation();
  const translate = useRef(t);
  translate.current = t;
  const setGlobalSpinner = useGlobalSpinnerActionsContext();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(defaultFilters);
  const [typeMetadata, setTypeMetadata] = useState(null);
  const [preview, setPreview] = useState(null);
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [patientMenuOpen, setPatientMenuOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState("");
  const downloadingRef = useRef("");
  const mounted = useRef(true);
  const onPatientMenuChange = useCallback((open) => {
    setPatientMenuOpen(Boolean(open));
  }, []);

  useEffect(() => {
    let active = true;
    const offlineAlert = () => {
      swal({
        title: "Error",
        text: translate.current("Records Repository could not be shown in offline mode."),
        icon: "error",
        button: translate.current("Close"),
      });
    };
    if (!navigator.onLine) {
      setLoading(false);
      setGlobalSpinner(false);
      offlineAlert();
      return () => {
        active = false;
      };
    }
    setGlobalSpinner(true);
    getRecords()
      .then((rows) => {
        if (active) setRecords(rows);
      })
      .catch((error) => {
        if (!active) return;
        if (!navigator.onLine) {
          offlineAlert();
          return;
        }
        setLoadError(error.message || translate.current("Unable to load records."));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setGlobalSpinner(false);
      });
    return () => {
      active = false;
      setGlobalSpinner(false);
    };
  }, [setGlobalSpinner]);

  useEffect(() => {
    let active = true;
    OfflineDb.getDataFromPouchDB("metaData")
      .then((metadata) => {
        if (active) setTypeMetadata(metadata || null);
      })
      .catch(() => {
        if (active) setTypeMetadata(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const documentTypes = useMemo(
    () => documentTypeOptionsFromMetadata(typeMetadata, i18n.language),
    [typeMetadata, i18n.language]
  );

  const patients = useMemo(() => patientOptions(records), [records]);
  const visible = useMemo(
    () => filterRecords(records, filters, search, documentTypes),
    [records, filters, search, documentTypes]
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / rowsPerPage));
  const currentPage = Math.min(page, pageCount);
  const pageRows = visible.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);

  const updateFilter = (key, value) => {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const clearFilters = () => {
    setPage(1);
    setFilters(defaultFilters);
    setSearch("");
  };

  const changeRowsPerPage = (size) => {
    setPage(1);
    setRowsPerPage(size);
  };

  const showError = (message) => {
    swal({ title: t("Error"), text: message, icon: "error", button: t("Close") });
  };

  useEffect(() => () => {
    mounted.current = false;
    if (downloadingRef.current) setGlobalSpinner(false);
  }, [setGlobalSpinner]);

  const downloadRecord = (record) => {
    if (downloadingRef.current) return;
    const id = record.id;
    downloadingRef.current = id;
    setDownloadingId(id);
    setGlobalSpinner(true);
    const save = window.cordova
      ? openRecordOnDevice(record)
      : getRecordFile(record, record.fileName).then((file) => {
        const url = URL.createObjectURL(file.blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      });
    save
      .catch((error) => showError(error.message || t("Unable to download this file.")))
      .finally(() => {
        downloadingRef.current = "";
        setGlobalSpinner(false);
        if (mounted.current) setDownloadingId("");
      });
  };

  let emptyMessage = "";
  if (!loading && loadError) emptyMessage = loadError;
  else if (!loading && isInvertedRange(filters)) emptyMessage = t("The from date is after the to date.");
  else if (!loading) emptyMessage = t("No records match the current search or filters.");

  return (
    <section
      className={`searchcustombg searchtabmaindiv records-repository-page${patientMenuOpen ? " records-repository-scroll-lock" : ""}`}
      style={{ flexGrow: 1, padding: 0 }}
    >
      <FooterMenu />
      <div className="searchformcontainer records-repository-content">
      <div className="records-repository-heading">
        <p className="searchformheading">
          <span>{t("Records Repository")}</span>
        </p>
        <p className="records-repository-subtitle">{t("Line list of every image, result and clinician note added to a patient under national screening programmes.")}</p>
      </div>
      <div className="records-repository-search">
        <TextField
          fullWidth
          variant="outlined"
          placeholder={t("Search by patient, UIC or file name")}
          value={search}
          onChange={(event) => {
            setPage(1);
            setSearch(event.target.value);
          }}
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
        search={search}
        onChange={updateFilter}
        onClear={clearFilters}
        onPatientMenuChange={onPatientMenuChange}
      />
      <div className="records-repository-results">
      <div className="records-repository-table-block">
      <RecordsTable
        records={loading || loadError ? [] : pageRows}
        documentTypes={documentTypes}
        listKey={[filters.patient, filters.type, filters.from, filters.to, search, currentPage, rowsPerPage].join("|")}
        emptyMessage={emptyMessage}
        onView={setPreview}
        onDownload={downloadRecord}
        downloadingId={downloadingId}
      />
      </div>
      {visible.length > 0 && !loading && !loadError ? (
        <RecordsPagination
          page={currentPage}
          rowsPerPage={rowsPerPage}
          total={visible.length}
          onPageChange={setPage}
          onRowsPerPageChange={changeRowsPerPage}
        />
      ) : null}
      </div>
      {preview ? (
        <RecordPreviewModal
          record={preview}
          documentTypes={documentTypes}
          onClose={() => setPreview(null)}
        />
      ) : null}
      </div>
    </section>
  );
}

export default RecordsRepository;

