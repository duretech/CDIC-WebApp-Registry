export const ALL_PATIENTS = "all";
export const ALL_TYPES = "all";

export const defaultFilters = {
  patient: ALL_PATIENTS,
  type: ALL_TYPES,
  from: "",
  to: "",
};

export function patientKey(record) {
  return record.uic || record.patientName || "";
}

export function patientLabel(record) {
  const name = record.patientName || "";
  if (name && record.uic) return `${name} - ${record.uic}`;
  return name || record.uic || "";
}

export function countActiveFilters(filters) {
  let count = 0;
  if (filters.patient !== ALL_PATIENTS) count += 1;
  if (filters.type !== ALL_TYPES) count += 1;
  if (filters.from) count += 1;
  if (filters.to) count += 1;
  return count;
}

export function canClearRecordsFilters(filters, search) {
  return countActiveFilters(filters) > 0 || Boolean(String(search || "").trim());
}

export function isInvertedRange(filters) {
  return Boolean(filters.from && filters.to && filters.from > filters.to);
}

export function patientOptions(records) {
  const seen = new Map();
  records.forEach((record) => {
    const key = patientKey(record);
    if (!key || seen.has(key)) return;
    seen.set(key, { key, label: patientLabel(record) });
  });
  return Array.from(seen.values()).sort((left, right) => left.label.localeCompare(right.label));
}

export function typeOptions(records) {
  const types = new Set();
  records.forEach((record) => {
    if (record.typeLabel) types.add(record.typeLabel);
  });
  return Array.from(types).sort((left, right) => left.localeCompare(right));
}

export function filterRecords(records, filters, search, typeOptions) {
  if (isInvertedRange(filters)) return [];
  const query = (search || "").trim().toLowerCase();
  const selectedType = (typeOptions || []).find((option) => option.value === filters.type);
  const typeAliases = selectedType && selectedType.aliases && selectedType.aliases.length
    ? selectedType.aliases
    : [filters.type];
  return records.filter((record) => {
    if (filters.patient !== ALL_PATIENTS && patientKey(record) !== filters.patient) return false;
    if (filters.type !== ALL_TYPES && typeAliases.indexOf(record.typeLabel) === -1) return false;
    if (filters.from && record.date && record.date < filters.from) return false;
    if (filters.to && record.date && record.date > filters.to) return false;
    if (filters.from && !record.date) return false;
    if (filters.to && !record.date) return false;
    if (!query) return true;
    const haystack = [record.patientName, record.uic, record.fileName].join(" ").toLowerCase();
    return haystack.indexOf(query) !== -1;
  });
}
