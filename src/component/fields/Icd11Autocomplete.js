import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { decryptData } from "../../imon/encryption/AesEnc";
import "./Icd11Autocomplete.css";

/**
 * ICD-11 search entity returned by GET /api/dure/icd11/search
 * @typedef {Object} Icd11Entity
 * @property {string} id Foundation URI (stable identifier)
 * @property {string|null} theCode e.g. "5A11"; null if not a leaf/codable entity
 * @property {string} title Display name, plain text
 * @property {string} [stemId]
 * @property {Array} [matchingPVs]
 * @property {boolean} [isLeaf]
 */

/**
 * Structured selection persisted alongside the joined field string
 * @typedef {Object} Icd11SelectedEntity
 * @property {string} id
 * @property {string|null} theCode
 * @property {string} title
 */

/**
 * @typedef {Object} Icd11AutocompleteProps
 * @property {string} [id]
 * @property {string} [label]
 * @property {string} [placeholder]
 * @property {string} [value] Delimiter-joined field string
 * @property {(nextValue: string) => void} [onChange]
 * @property {(selected: Icd11SelectedEntity[]) => void} [onSelectionChange]
 * @property {Icd11SelectedEntity[]} [initialSelected]
 * @property {string} [delimiter]
 * @property {boolean} [disabled]
 * @property {boolean} [required]
 * @property {string} [className]
 * @property {(event: FocusEvent) => void} [onBlur]
 * @property {(event: FocusEvent) => void} [onFocus]
 */

export function formatIcd11Entry(entity) {
  if (!entity) {
    return "";
  }
  if (entity.theCode) {
    return `${entity.theCode} - ${entity.title}`;
  }
  return entity.title || "";
}

function toSelectedEntity(entity) {
  return {
    id: entity.id,
    theCode: entity.theCode,
    title: entity.title,
  };
}

function getSearchHeaders() {
  const headers = {
    "Cache-Control": "no-cache",
  };
  try {
    const basicAuth = localStorage.getItem("basicAuth");
    if (basicAuth) {
      headers.Authorization = decryptData(basicAuth);
    }
  } catch (e) {
    // Use the existing session cookie if header decryption fails
  }
  return headers;
}

async function searchIcd11(query, signal) {
  const runtime = window.RUNTIME_CONFIG || {};
  const apiServiceKey =
    runtime.apiServiceKey ||
    "https://stagingcdic.imonitorplus.com/service/api/";
  const url = `${apiServiceKey}icd11/search?q=${encodeURIComponent(
    query
  )}`;

  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: getSearchHeaders(),
    signal,
  });

  if (!response.ok) {
    throw new Error(`ICD-11 search failed (${response.status})`);
  }

  return response.json();
}

const ICD_ENTRY_SPLIT = /,\s+(?=[A-Z0-9][A-Z0-9.]*\s+-\s+)/;

function splitFieldValue(value, delimiter) {
  if (!value) {
    return [];
  }
  const parts =
    delimiter === ", "
      ? value.split(ICD_ENTRY_SPLIT)
      : value.split(delimiter);
  return parts.map((part) => part.trim()).filter(Boolean);
}

function removeFormattedFromValue(value, formatted, delimiter) {
  if (!value) {
    return "";
  }
  return splitFieldValue(value, delimiter)
    .filter((part) => part !== formatted)
    .join(delimiter);
}

function parseStoredEntry(part) {
  const trimmed = (part || "").trim();
  if (!trimmed) {
    return null;
  }
  const separator = " - ";
  const sepIndex = trimmed.indexOf(separator);
  if (sepIndex > 0) {
    return {
      id: `stored:${trimmed}`,
      theCode: trimmed.slice(0, sepIndex),
      title: trimmed.slice(sepIndex + separator.length),
    };
  }
  return {
    id: `stored:${trimmed}`,
    theCode: null,
    title: trimmed,
  };
}

function parseValueToEntities(value, delimiter) {
  return splitFieldValue(value, delimiter).map(parseStoredEntry).filter(Boolean);
}

/**
 * Multi-select ICD-11 typeahead. Appends "{theCode} - {title}" into a single string field.
 * @param {Icd11AutocompleteProps} props
 */
function Icd11Autocomplete(props) {
  const {
    id,
    label,
    placeholder = "Search ICD-11 diagnosis",
    value = "",
    onChange,
    onSelectionChange,
    initialSelected = [],
    delimiter = ", ",
    disabled = false,
    required = false,
    className = "",
    onBlur,
    onFocus,
  } = props;

  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() =>
    Array.isArray(initialSelected) ? initialSelected : []
  );
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [focused, setFocused] = useState(false);

  const selectedIds = useMemo(
    () => new Set(selected.map((item) => item.id)),
    [selected]
  );
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const selectedLabels = useMemo(() => {
    const fromChips = selected.map((item) => formatIcd11Entry(item));
    const fromValue = splitFieldValue(value, delimiter);
    return new Set([...fromChips, ...fromValue]);
  }, [delimiter, selected, value]);
  const leftoverValue = useMemo(() => {
    if (!value) {
      return "";
    }
    const chipLabels = new Set(selected.map((item) => formatIcd11Entry(item)));
    return splitFieldValue(value, delimiter)
      .filter((part) => !chipLabels.has(part))
      .join(delimiter);
  }, [delimiter, selected, value]);

  const emitChange = useCallback(
    (nextValue, nextSelected) => {
      if (typeof onChange === "function") {
        onChange(nextValue);
      }
      if (typeof onSelectionChange === "function") {
        onSelectionChange(nextSelected);
      }
    },
    [onChange, onSelectionChange]
  );

  useEffect(() => {
    if (Array.isArray(initialSelected) && initialSelected.length > 0) {
      setSelected(initialSelected);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!leftoverValue) {
      return;
    }
    const parsed = parseValueToEntities(leftoverValue, delimiter);
    if (!parsed.length) {
      return;
    }
    setSelected((prev) => {
      const existingLabels = new Set(prev.map((item) => formatIcd11Entry(item)));
      const additions = parsed.filter(
        (item) =>
          item.theCode && !existingLabels.has(formatIcd11Entry(item))
      );
      return additions.length ? [...prev, ...additions] : prev;
    });
  }, [delimiter, leftoverValue]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      setError(null);
      setOpen(false);
      setHighlightIndex(-1);
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await searchIcd11(trimmed, controller.signal);
        if (data && data.error) {
          setError(data.errorMessage || "Unable to search ICD-11 codes");
          setResults([]);
          setOpen(true);
          setHighlightIndex(-1);
          return;
        }
        const entities = Array.isArray(data && data.destinationEntities)
          ? data.destinationEntities
          : [];
        setResults(entities);
        setOpen(true);
        const firstSelectable = entities.findIndex(
          (entity) =>
            entity.theCode != null && !selectedIdsRef.current.has(entity.id)
        );
        setHighlightIndex(firstSelectable);
      } catch (err) {
        if (err && err.name === "AbortError") {
          return;
        }
        setError("Unable to search ICD-11 codes");
        setResults([]);
        setOpen(true);
        setHighlightIndex(-1);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    function handlePointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  const isSelectable = useCallback(
    (entity) =>
      !!(
        entity &&
        entity.theCode != null &&
        entity.id &&
        !selectedIds.has(entity.id) &&
        !selectedLabels.has(formatIcd11Entry(entity))
      ),
    [selectedIds, selectedLabels]
  );

  const moveHighlight = useCallback(
    (direction) => {
      if (!results.length) {
        return;
      }
      let index = highlightIndex;
      for (let step = 0; step < results.length; step += 1) {
        index = (index + direction + results.length) % results.length;
        if (isSelectable(results[index])) {
          setHighlightIndex(index);
          return;
        }
      }
    },
    [highlightIndex, isSelectable, results]
  );

  const selectEntity = useCallback(
    (entity) => {
      if (!isSelectable(entity)) {
        return;
      }
      const nextSelected = [...selected, toSelectedEntity(entity)];
      const formatted = formatIcd11Entry(entity);
      const nextValue = value ? `${value}${delimiter}${formatted}` : formatted;
      setSelected(nextSelected);
      setQuery("");
      setResults([]);
      setOpen(false);
      setHighlightIndex(-1);
      emitChange(nextValue, nextSelected);
      if (inputRef.current) {
        inputRef.current.focus();
      }
    },
    [delimiter, emitChange, isSelectable, selected, value]
  );

  const removeEntity = useCallback(
    (entityId) => {
      const entity = selected.find((item) => item.id === entityId);
      if (!entity) {
        return;
      }
      const nextSelected = selected.filter((item) => item.id !== entityId);
      const nextValue = removeFormattedFromValue(
        value,
        formatIcd11Entry(entity),
        delimiter
      );
      setSelected(nextSelected);
      emitChange(nextValue, nextSelected);
    },
    [delimiter, emitChange, selected, value]
  );

  const handleKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open && results.length) {
        setOpen(true);
      }
      moveHighlight(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      moveHighlight(-1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (open && highlightIndex >= 0 && results[highlightIndex]) {
        selectEntity(results[highlightIndex]);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key === "Backspace" && query === "" && selected.length > 0) {
      event.preventDefault();
      removeEntity(selected[selected.length - 1].id);
    }
  };

  const activeOptionId =
    open && highlightIndex >= 0 && results[highlightIndex]
      ? `${id || "icd11"}-option-${highlightIndex}`
      : undefined;

  return (
    <div
      className={`icd11-autocomplete ${className}`.trim()}
      ref={rootRef}
    >
      {label ? (
        <label
          className={`icd11-autocomplete-label${required ? " is-required" : ""}`}
          htmlFor={id}
        >
          {label}
        </label>
      ) : null}
      <div
        className={`icd11-autocomplete-control${open ? " is-open" : ""}${
          focused ? " is-focused" : ""
        }${disabled ? " is-disabled" : ""}`}
        onClick={() => {
          if (!disabled && inputRef.current) {
            inputRef.current.focus();
          }
        }}
      >
        {selected.map((entity) => (
          <span className="icd11-chip" key={entity.id}>
            <span className="icd11-chip-label">{formatIcd11Entry(entity)}</span>
            <button
              type="button"
              className="icd11-chip-remove"
              aria-label={`Remove ${formatIcd11Entry(entity)}`}
              disabled={disabled}
              onClick={(event) => {
                event.stopPropagation();
                removeEntity(entity.id);
              }}
            >
              ×
            </button>
          </span>
        ))}
        <div className="icd11-input-row">
          <input
            id={id}
            ref={inputRef}
            className="icd11-search-input"
            type="text"
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={`${id || "icd11"}-listbox`}
            aria-activedescendant={activeOptionId}
            aria-required={required}
            disabled={disabled}
            placeholder={selected.length ? "" : placeholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={(event) => {
              setFocused(true);
              if (results.length) {
                setOpen(true);
              }
              if (typeof onFocus === "function") {
                onFocus(event);
              }
            }}
            onBlur={(event) => {
              setFocused(false);
              if (typeof onBlur === "function") {
                onBlur(event);
              }
            }}
            onKeyDown={handleKeyDown}
          />
          {loading ? <span className="icd11-spinner" aria-hidden="true" /> : null}
        </div>
      </div>
      {open ? (
        <ul
          className="icd11-dropdown"
          id={`${id || "icd11"}-listbox`}
          role="listbox"
        >
          {loading && results.length === 0 ? (
            <li className="icd11-dropdown-status">Searching…</li>
          ) : null}
          {error ? (
            <li className="icd11-dropdown-status is-error">{error}</li>
          ) : null}
          {!loading && !error && results.length === 0 ? (
            <li className="icd11-dropdown-status">No matches found</li>
          ) : null}
          {!error
            ? results.map((entity, index) => {
                const alreadySelected =
                  selectedIds.has(entity.id) ||
                  selectedLabels.has(formatIcd11Entry(entity));
                const uncodable = entity.theCode == null;
                const selectable = isSelectable(entity);
                return (
                  <li
                    key={entity.id || `${entity.title}-${index}`}
                    id={`${id || "icd11"}-option-${index}`}
                    role="option"
                    aria-selected={highlightIndex === index}
                    aria-disabled={!selectable}
                    className={`icd11-option${
                      highlightIndex === index ? " is-active" : ""
                    }${alreadySelected ? " is-disabled" : ""}${
                      uncodable ? " is-uncodable" : ""
                    }`}
                    onMouseEnter={() => {
                      if (selectable) {
                        setHighlightIndex(index);
                      }
                    }}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      selectEntity(entity);
                    }}
                  >
                    {entity.theCode ? (
                      <span className="icd11-option-code">{entity.theCode}</span>
                    ) : null}
                    <span>{entity.title}</span>
                    {uncodable ? (
                      <span className="icd11-option-hint">(not codable)</span>
                    ) : null}
                    {alreadySelected ? (
                      <span className="icd11-option-hint">(selected)</span>
                    ) : null}
                  </li>
                );
              })
            : null}
        </ul>
      ) : null}
    </div>
  );
}

export default Icd11Autocomplete;
