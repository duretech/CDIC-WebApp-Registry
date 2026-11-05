import moment from "moment";
import { apiServices } from "./apiServices";
import OfflineDb from "../db";

const FILE_NAME_KEYS = ["File_name", "fileName", "filename", "file_name", "name", "displayName"];
const FIRST_NAME_KEYS = ["First name", "First Name", "firstName", "firstname"];
const LAST_NAME_KEYS = ["Last Name", "Last name", "lastName", "lastname", "Surname"];
const PATIENT_KEYS = ["patientName", "patientname", "patient_name", "patient"];
const UIC_KEYS = ["uics", "uic", "UIC", "uniqueId", "uniqueid"];
const DATE_KEYS = ["Report date", "reportDate", "date", "recordDate", "recorddate", "created", "createdDate", "eventDate", "uploadDate"];
const UPLOAD_TIME_KEYS = [
  "uploadDate",
  "uploadedDate",
  "uploadedAt",
  "Uploaded on",
  "Upload date",
  "created",
  "createdDate",
  "createdAt",
  "lastUpdated",
  "eventDate",
];
const TYPE_KEYS = ["Document Type", "documentType", "document type", "type", "typeLabel", "recordType", "recordtype"];
const PROGRAMME_KEYS = ["Programme", "programme", "program", "programName", "programname", "programmeName"];
const UPLOADER_KEYS = ["Uploaded by", "Uploaded By", "uploadedBy", "uploadedby", "uploader", "createdBy", "createdby", "Stored By", "storedBy"];
const EVENT_KEYS = ["EventUid","eventUid", "eventuid", "event_uid", "eventId", "eventid", "event", "Event"];
const ELEMENT_KEYS = [
  "Dataelemntuid",
  "dataElementUid",
  "dataElementUId",
  "dataelementuid",
  "data_element_uid",
  "dataelement_uid",
  "dataElementId",
  "dataelementid",
  "dataElement",
  "dataelement",
];
const FILE_ID_KEYS = [
  "imageValue",
  "imagevalue",
  "Image",
  "image",
  "File",
  "Attachment",
  "fileResourceId",
  "fileresourceid",
  "fileResource",
  "File resource",
  "value",
];

function pick(row, keys) {
  if (!row || typeof row !== "object") return "";
  for (let i = 0; i < keys.length; i++) {
    const value = row[keys[i]];
    if (value != null && value !== "") return value;
  }
  const lower = {};
  Object.keys(row).forEach((key) => {
    lower[key.toLowerCase()] = row[key];
  });
  for (let i = 0; i < keys.length; i++) {
    const value = lower[keys[i].toLowerCase()];
    if (value != null && value !== "") return value;
  }
  return "";
}

function asText(value) {
  if (value == null || value === "") return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "object") {
    return asText(value.displayName || value.name || value.label || value.value || "");
  }
  return "";
}

function fileId(value) {
  if (value == null || value === "") return "";
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    if (!text || text.length > 80 || /\s/.test(text)) return "";
    return text;
  }
  if (typeof value === "object") return fileId(value.id || value.uid || value.value || "");
  return "";
}

function findFileResourceId(row) {
  const fileName = asText(pick(row, FILE_NAME_KEYS));
  const direct = fileId(pick(row, FILE_ID_KEYS));
  if (direct && direct !== fileName) return direct;
  const skip = {
    file_name: true,
    filename: true,
    "first name": true,
    "last name": true,
    uics: true,
    uic: true,
    "report date": true,
    "document type": true,
    notes: true,
    note: true,
  };
  const keys = Object.keys(row || {});
  for (let i = 0; i < keys.length; i++) {
    const lower = keys[i].toLowerCase();
    if (skip[lower] || !/file|image|resource|attach|upload/.test(lower)) continue;
    const id = fileId(row[keys[i]]);
    if (id && id !== fileName) return id;
  }
  return "";
}

function extractRows(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  const named = ["data", "records", "list", "recordRepository", "recordList", "rows", "items"];
  for (let i = 0; i < named.length; i++) {
    if (Array.isArray(payload[named[i]])) return payload[named[i]];
  }
  if (payload.data && typeof payload.data === "object") {
    return extractRows(payload.data);
  }
  const arrays = Object.keys(payload)
    .map((key) => payload[key])
    .filter(Array.isArray);
  return arrays.length === 1 ? arrays[0] : [];
}

function toIsoDate(value) {
  if (value == null || value === "") return "";
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const dayFirst = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (dayFirst) return `${dayFirst[3]}-${dayFirst[2]}-${dayFirst[1]}`;
  const parsed = moment(text);
  return parsed.isValid() ? parsed.format("YYYY-MM-DD") : "";
}

function comparableStamp(value) {
  if (value == null || value === "") return "";
  const text = String(value).trim();
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?))?/);
  if (iso) return iso[2] ? `${iso[1]}T${iso[2]}` : iso[1];
  const dayFirst = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?/);
  if (dayFirst) {
    const date = `${dayFirst[3]}-${dayFirst[2]}-${dayFirst[1]}`;
    return dayFirst[4] ? `${date}T${dayFirst[4]}` : date;
  }
  const parsed = moment(text);
  if (!parsed.isValid()) return "";
  return /[T ]\d{2}:\d{2}/.test(text) ? parsed.format("YYYY-MM-DDTHH:mm:ss") : parsed.format("YYYY-MM-DD");
}

function idsFromFileObject(row) {
  const value = pick(row, FILE_ID_KEYS);
  if (!value || typeof value !== "object") return { eventUid: "", dataElementUid: "" };
  return {
    eventUid: fileId(value.eventUid || value.eventId || value.event),
    dataElementUid: fileId(value.dataElementUid || value.dataElementId || value.dataElement),
  };
}

export function normalizeRecord(row, index) {
  const date = toIsoDate(asText(pick(row, DATE_KEYS)));
  const fileResourceId = findFileResourceId(row);
  const nested = idsFromFileObject(row);
  const patientName = [asText(pick(row, FIRST_NAME_KEYS)), asText(pick(row, LAST_NAME_KEYS))]
    .filter(Boolean)
    .join(" ") || asText(pick(row, PATIENT_KEYS));
  const normalized = {
    id: `${asText(row.id || row.uid) || fileResourceId || "row"}-${index}`,
    fileName: asText(pick(row, FILE_NAME_KEYS)),
    patientName,
    uic: asText(pick(row, UIC_KEYS)),
    date,
    dateLabel: date ? moment(date, "YYYY-MM-DD").format("DD-MM-YYYY") : "",
    typeLabel: asText(pick(row, TYPE_KEYS)),
    programme: asText(pick(row, PROGRAMME_KEYS)),
    uploadedBy: asText(pick(row, UPLOADER_KEYS)),
    fileResourceId,
    eventUid: fileId(pick(row, EVENT_KEYS)) || nested.eventUid,
    dataElementUid: fileId(pick(row, ELEMENT_KEYS)) || nested.dataElementUid,
  };
  return normalized;
}

export function normalizeRecords(payload) {
  return extractRows(payload)
    .map((row, index) => {
      const record = normalizeRecord(row, index);
      const uploaded = comparableStamp(asText(pick(row, UPLOAD_TIME_KEYS)));
      return { record, index, sortKey: uploaded || record.date || "" };
    })
    .sort((left, right) => {
      if (left.sortKey !== right.sortKey) return right.sortKey < left.sortKey ? -1 : 1;
      return right.index - left.index;
    })
    .map((item) => item.record);
}

async function resolveIds() {
  const programDetails = await OfflineDb.getDataFromPouchDB("programBoDetails");
  const loginDetails = await OfflineDb.getDataFromPouchDB("loginDetails");
  const program = programDetails && programDetails.data ? programDetails.data : {};
  const user = loginDetails && loginDetails.data ? loginDetails.data : {};
  const programuid = fileId(program.programuid) || fileId(user.programs && user.programs[0]);
  const orgUnit = user.organisationUnits && user.organisationUnits[0];
  const orguid = fileId(orgUnit); //fileId(program.orguid) || 
  return { programuid, orguid };
}

export function programNameFromMetadata(metadata, programuid) {
  const stored = metadata && metadata.data ? metadata.data : metadata;
  const programs = stored && Array.isArray(stored.programs) ? stored.programs : [];
  const current = programs.find((item) => item && item.id === programuid) || programs[0];
  if (!current) return "";
  return asText(current.displayName || current.name || current.displayFormName);
}

function metadataPrograms(metadata) {
  const stored = metadata && metadata.data ? metadata.data : metadata;
  return stored && Array.isArray(stored.programs) ? stored.programs : [];
}

function metadataTranslation(option, property, locale) {
  const translations = option && Array.isArray(option.translations) ? option.translations : [];
  return translations.find(
    (item) => item && item.property === property && item.locale === locale && item.value
  );
}

function documentTypeLabel(option, locale) {
  if (locale == null) {
    locale = typeof localStorage !== "undefined" && localStorage.getItem
      ? localStorage.getItem("locale")
      : "";
  }
  const nameTranslation = metadataTranslation(option, "NAME", locale);
  if (nameTranslation) return asText(nameTranslation.value);
  const formTranslation = metadataTranslation(option, "FORM_NAME", locale);
  if (formTranslation) return asText(formTranslation.value);
  return asText(option.formName || option.name || option.displayName || option.code);
}

function isOtherOption(option) {
  const names = [option && option.code, option && option.displayName, option && option.name, option && option.formName];
  const english = metadataTranslation(option, "NAME", "en");
  if (english) names.push(english.value);
  return names.some((value) => asText(value).trim().toLowerCase() === "other");
}

function pushAlias(aliases, value) {
  const text = asText(value);
  if (text && aliases.indexOf(text) === -1) aliases.push(text);
}

export function documentTypeOptionsFromMetadata(metadata, locale) {
  let field = null;
  metadataPrograms(metadata).some((program) =>
    (program.programStages || []).some((stage) => {
      const stageName = asText(stage.description || stage.displayName).trim().toLowerCase();
      if (stageName !== "patient dashboard") return false;
      field = (stage.programStageDataElements || []).find((item) => {
        const element = item && item.dataElement;
        const name = asText(element && (element.description || element.formName || element.displayName))
          .trim()
          .toLowerCase();
        return name === "document type" && element.optionSet && Array.isArray(element.optionSet.options);
      });
      return Boolean(field);
    })
  );
  const options = field && field.dataElement.optionSet.options;
  if (!options) return [];
  return options
    .map((option) => {
      const label = documentTypeLabel(option, locale);
      const aliases = [];
      [option.code, option.displayName, option.name, option.formName, label].forEach((value) => pushAlias(aliases, value));
      (Array.isArray(option.translations) ? option.translations : []).forEach((item) => pushAlias(aliases, item && item.value));
      return {
        value: asText(option.code || option.displayName || option.name),
        label,
        aliases,
        other: isOtherOption(option),
        sortOrder: Number(option.sortOrder) || 0,
      };
    })
    .filter((option) => option.value)
    .sort((left, right) => {
      if (left.other !== right.other) return left.other ? 1 : -1;
      return left.sortOrder - right.sortOrder || left.label.localeCompare(right.label);
    });
}

export function labelForRecordType(typeLabel, documentTypes) {
  const text = asText(typeLabel);
  if (!text) return "";
  const match = (documentTypes || []).find((option) => {
    if (!option) return false;
    if (option.label === text || option.value === text) return true;
    return Array.isArray(option.aliases) && option.aliases.indexOf(text) !== -1;
  });
  return match && match.label ? match.label : text;
}

export async function getDocumentTypeOptions() {
  const metadata = await OfflineDb.getDataFromPouchDB("metaData");
  return documentTypeOptionsFromMetadata(metadata);
}

export async function getRecords() {
  const { programuid, orguid } = await resolveIds();
  if (!programuid || !orguid) {
    throw new Error("Program or organisation unit is missing.");
  }
  const response = await apiServices.getAPI(
    `recordRepository/list?programuid=${encodeURIComponent(programuid)}&orguid=${encodeURIComponent(orguid)}`
  );
  const rows = normalizeRecords(response && response.data);
  const metadata = await OfflineDb.getDataFromPouchDB("metaData");
  const programme = programNameFromMetadata(metadata, programuid);
  if (!programme) return rows;
  return rows.map((row) => ({ ...row, programme }));
}

export function safeFileName(name) {
  const cleaned = String(name || "download").replace(/[\\/:*?"<>|]+/g, "_").trim();
  return cleaned || "download";
}

function fileNameFromHeader(headers, fallback) {
  const disposition = headers && (headers["content-disposition"] || headers["Content-Disposition"]);
  if (disposition && disposition.indexOf("filename") !== -1) {
    const match = disposition.match(/filename="?([^"]+)"?/);
    if (match && match[1]) {
      return safeFileName(match[1].split(";")[0].trim());
    }
  }
  return safeFileName(fallback || "download");
}

async function readBlob(subURL, fallbackName) {
  const response = await apiServices.getBlobAPI(subURL);
  const blob = response && response.data;
  const headers = response && response.headers;
  const headerType = headers && (headers["content-type"] || headers["Content-Type"]);
  const mimeType = headerType || (blob && blob.type) || "";
  if (!blob || String(mimeType).indexOf("text/html") === 0 || String(mimeType).indexOf("application/json") === 0) {
    throw new Error("File could not be loaded.");
  }
  return {
    blob,
    fileName: fileNameFromHeader(headers, fallbackName),
    mimeType,
  };
}

export async function getRecordFile(record, fallbackName) {
  const source = record && typeof record === "object" ? record : {};
  const eventUid = source.eventUid;
  const dataElementUid = source.dataElementUid;
  const name = fallbackName || source.fileName || "download";
  if (!eventUid || !dataElementUid) {
    throw new Error("Event UID and data element UID are required to retrieve this file.");
  }
  return readBlob(
    `events/files?eventUid=${encodeURIComponent(eventUid)}&dataElementUid=${encodeURIComponent(dataElementUid)}`,
    name
  );
}

