import React, { useState } from "react";
import TextField from "@material-ui/core/TextField";
import MenuItem from "@material-ui/core/MenuItem";
import Autocomplete from "@material-ui/lab/Autocomplete";
import { useTranslation } from "react-i18next";
import { ALL_PATIENTS, ALL_TYPES, countActiveFilters } from "./filterRecords";

function RecordsFilters({ filters, patients, types, onChange, onClear }) {
  const { t } = useTranslation();
  const [patientOpen, setPatientOpen] = useState(false);
  const [patientQuery, setPatientQuery] = useState("");
  const handleClear = () => {
    setPatientQuery("");
    setPatientOpen(false);
    onClear();
  };
  const active = countActiveFilters(filters);
  const options = [{ key: ALL_PATIENTS, label: t("All patients") }, ...patients];
  const selectedPatient = options.find((item) => item.key === filters.patient) || options[0];

  return (
    <section className="records-repository-card">
      <div className="records-repository-card-head">
        <h2>{t("Filters")}</h2>
        {active > 0 ? (
          <span className="records-repository-badge hide">
            {t("{{total}} active", { total: active })}
          </span>
        ) : null}
      </div>
      <div className="records-repository-filter-grid">
        <label>
          <span>{t("Patient")}</span>
          <Autocomplete
            options={options}
            value={selectedPatient}
            open={patientOpen}
            onOpen={() => {
              setPatientOpen(true);
              setPatientQuery("");
            }}
            onClose={() => setPatientOpen(false)}
            inputValue={patientOpen ? patientQuery : selectedPatient.label}
            onInputChange={(event, value, reason) => {
              if (reason === "input") setPatientQuery(value);
            }}
            onChange={(event, option) => onChange("patient", option ? option.key : ALL_PATIENTS)}
            getOptionLabel={(option) => (option && option.label) || ""}
            getOptionSelected={(option, value) => Boolean(option && value && option.key === value.key)}
            style={{ width: "100%" }}
            renderInput={(params) => (
              <TextField
                {...params}
                variant="outlined"
                margin="none"
                placeholder={selectedPatient && selectedPatient.label ? "" : t("Search patient")}
              />
            )}
          />
        </label>
        <label>
          <span>{t("Record type")}</span>
          <TextField
            select
            variant="outlined"
            margin="none"
            value={filters.type}
            onChange={(event) => onChange("type", event.target.value)}
          >
            <MenuItem value={ALL_TYPES}>{t("All types")}</MenuItem>
            {types.map((type) => (
              <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>
            ))}
          </TextField>
        </label>
        <label>
          <span>{t("From")}</span>
          <TextField
            type="date"
            variant="outlined"
            margin="none"
            value={filters.from}
            onChange={(event) => onChange("from", event.target.value)}
            InputLabelProps={{ shrink: true }}
          />
        </label>
        <label>
          <span>{t("To")}</span>
          <TextField
            type="date"
            variant="outlined"
            margin="none"
            value={filters.to}
            onChange={(event) => onChange("to", event.target.value)}
            InputLabelProps={{ shrink: true }}
          />
        </label>
        <div className="records-repository-clear-wrap">
          <span aria-hidden="true">&nbsp;</span>
          <button type="button" className="records-repository-clear" onClick={handleClear}>
            {t("Clear filters")}
          </button>
        </div>
      </div>
    </section>
  );
}

export default RecordsFilters;
