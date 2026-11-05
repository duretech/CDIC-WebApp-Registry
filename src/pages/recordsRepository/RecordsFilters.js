import React, { useEffect, useRef, useState } from "react";
import TextField from "@material-ui/core/TextField";
import MenuItem from "@material-ui/core/MenuItem";
import Autocomplete from "@material-ui/lab/Autocomplete";
import { Accordion, AccordionDetails, AccordionSummary, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useTranslation } from "react-i18next";
import { ALL_PATIENTS, ALL_TYPES, canClearRecordsFilters, countActiveFilters } from "./filterRecords";

function translatedText(t, i18n, keys, options) {
  const key = keys.find((item) => i18n.exists(item)) || keys[0];
  return t(key, options);
}

function activeLabel(t, i18n, total) {
  if (i18n.exists("{{total}} active")) return t("{{total}} active", { total });
  if (i18n.exists("{{count}} active")) return t("{{count}} active", { count: total });
  if (i18n.exists("Active")) return `${total} ${t("Active")}`;
  if (i18n.exists("active")) return `${total} ${t("active")}`;
  return t("{{total}} active", { total });
}

function DateFilterField({ value, min, tip, onChange }) {
  const inputRef = useRef(null);
  const openPicker = (event) => {
    event.preventDefault();
    const node = inputRef.current;
    if (!node) return;
    if (typeof node.showPicker === "function") {
      try {
        node.showPicker();
        return;
      } catch (error) {
        node.focus();
        return;
      }
    }
    node.focus();
  };
  return (
    <div className="records-repository-date-field">
      <TextField
        type="date"
        variant="outlined"
        margin="none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputRef={inputRef}
        inputProps={min ? { min } : undefined}
        InputLabelProps={{ shrink: true }}
      />
      <button
        type="button"
        className="records-repository-date-tooltip"
        title={tip}
        aria-label={tip}
        onClick={openPicker}
      />
    </div>
  );
}

function RecordsFilters({ filters, patients, types, search, onChange, onClear, onPatientMenuChange }) {
  const { t, i18n } = useTranslation();
  const [patientOpen, setPatientOpen] = useState(false);
  const [patientQuery, setPatientQuery] = useState("");
  const active = countActiveFilters(filters);
  const clearEnabled = canClearRecordsFilters(filters, search);
  const handleClear = () => {
    if (!clearEnabled) return;
    setPatientQuery("");
    setPatientOpen(false);
    onClear();
  };
  useEffect(() => {
    if (onPatientMenuChange) onPatientMenuChange(patientOpen);
  }, [patientOpen, onPatientMenuChange]);

  const options = [{ key: ALL_PATIENTS, label: t("All patients") }, ...patients];
  const selectedPatient = options.find((item) => item.key === filters.patient) || options[0];

  return (
    <Accordion className="records-repository-filter-accordion" defaultExpanded={false}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography variant="subtitle1">{t("Filters")}</Typography>
        {active > 0 ? (
          <span className="records-repository-badge">{activeLabel(t, i18n, active)}</span>
        ) : null}
      </AccordionSummary>
      <AccordionDetails>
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
            <MenuItem value={ALL_TYPES}>{translatedText(t, i18n, ["All types", "All Types"])}</MenuItem>
            {types.map((type) => (
              <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>
            ))}
          </TextField>
        </label>
        <label>
          <span>{t("From")}</span>
          <DateFilterField
            value={filters.from}
            tip={t("Show date picker")}
            onChange={(value) => onChange("from", value)}
          />
        </label>
        <label>
          <span>{t("To")}</span>
          <DateFilterField
            value={filters.to}
            min={filters.from}
            tip={t("Show date picker")}
            onChange={(value) => onChange("to", value)}
          />
        </label>
        <div className="records-repository-clear-wrap">
          <span aria-hidden="true">&nbsp;</span>
          <button
            type="button"
            className="records-repository-clear"
            onClick={handleClear}
            disabled={!clearEnabled}
          >
            {t("Clear filters")}
          </button>
        </div>
      </div>
      </AccordionDetails>
    </Accordion>
  );
}

export default RecordsFilters;
