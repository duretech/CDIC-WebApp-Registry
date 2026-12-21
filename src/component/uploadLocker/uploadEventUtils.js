import moment from "moment";
import DOMPurify from "dompurify";
import { apiServices } from "../../services/apiServices";
import { decryptData, encryptData } from "../../imon/encryption/AesEnc";

export const FILE_VALUE_TYPES = ["FILE_RESOURCE", "IMAGE"];
export const ALLOWED_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];
export const ALLOWED_MIME_TYPES = {
  pdf: ["application/pdf"],
  jpg: ["image/jpeg", "image/jpg"],
  jpeg: ["image/jpeg", "image/jpg"],
  png: ["image/png"],
};
export const ACCEPT_ATTRIBUTE = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
export const MAX_FILE_SIZE_MB = 5;
export const TITLE_MAX_LENGTH = 50;
export const TITLE_LENGTH_MESSAGE = "Title cannot exceed 50 characters.";
export const TITLE_PLACEHOLDER = "e.g., Lipid Profile";
export const REPORT_DATE_PLACEHOLDER = "DD/MM/YYYY";
export const DAMAGED_FILE_MESSAGE = "This file is damaged or is not a valid JPG, PNG, or PDF.";

// Temporary payload debugging; never enabled in production builds.
export const UPLOAD_DEBUG = process.env.NODE_ENV !== "production";

export const isFileField = (psde) =>
  FILE_VALUE_TYPES.includes(psde?.dataElement?.valueType);

export const getStageName = (stage) =>
  ((stage?.description ? stage.description : stage?.displayName) || "").trim();

export const findStageByName = (programData, name) =>
  programData?.programs?.[0]?.programStages?.find(
    (stage) => getStageName(stage) === name
  ) || null;

export const getDataElementLabel = (dataElement) => {
  if (!dataElement) return "";
  const locale = localStorage.getItem("locale");
  const translated = (dataElement.translations || []).find(
    (tr) => tr.property === "NAME" && tr.locale === locale
  );
  if (translated) return translated.value;
  return dataElement.formName || dataElement.displayName || dataElement.description || "";
};

export function isUploadTitleField(psde) {
  const element = psde && psde.dataElement;
  if (!element || element.valueType !== "TEXT" || element.optionSet) return false;
  const names = [element.formName, element.displayName, element.description, getDataElementLabel(element)];
  return names.some((name) => String(name || "").trim().toLowerCase() === "title");
}

/** A title of 50 characters is allowed. The 51st character is rejected. */
export function uploadTitleLengthError(value, t = (s) => s) {
  if (typeof value !== "string" || value.length <= TITLE_MAX_LENGTH) return undefined;
  return t(TITLE_LENGTH_MESSAGE);
}

export function uploadReportDatePlaceholder(pageType, yearOnly) {
  if (pageType === "UploadLocker" && !yearOnly) return REPORT_DATE_PLACEHOLDER;
  return undefined;
}

export function isUploadTextField(psde) {
  const element = psde && psde.dataElement;
  return Boolean(element && element.valueType === "TEXT" && !element.optionSet);
}

/**
 * Upload fields are anchored on FILE_RESOURCE/IMAGE data elements. Companion fields are the
 * other data elements of the section(s) holding a file field, or the rest of the stage when it
 * has no sections.
 */
export function resolveUploadFields(stage) {
  const psdes = stage?.programStageDataElements || [];
  const fileFields = psdes.filter(isFileField);
  if (fileFields.length === 0) {
    return { fileFields: [], companionFields: [] };
  }

  const fileIds = fileFields.map((f) => f.dataElement.id);
  const psdeById = new Map(psdes.map((psde) => [psde.dataElement.id, psde]));
  const sections = stage.programStageSections || [];
  let companionFields = [];

  const uploadSections = sections.filter((section) =>
    (section.dataElements || []).some((de) => fileIds.includes(de.id))
  );

  if (uploadSections.length > 0) {
    const seen = new Set();
    uploadSections.forEach((section) => {
      (section.dataElements || []).forEach((de) => {
        const psde = psdeById.get(de.id);
        if (psde && !isFileField(psde) && !seen.has(de.id)) {
          seen.add(de.id);
          companionFields.push(psde);
        }
      });
    });
  } else {
    companionFields = psdes.filter((psde) => !isFileField(psde));
  }

  return { fileFields, companionFields };
}

/**
 * Mobile pickers often omit the extension or send an empty / generic MIME type.
 * Prefer a known extension, then the MIME type.
 */
export function resolveUploadExtension(file) {
  const name = String(file?.name || "");
  if (name.includes(".")) {
    const fromName = name.split(".").pop().toLowerCase();
    if (ALLOWED_EXTENSIONS.includes(fromName)) return fromName;
  }
  const type = String(file?.type || "").toLowerCase();
  if (type === "image/jpeg" || type === "image/jpg") return "jpg";
  if (type === "image/png") return "png";
  if (type === "application/pdf" || type === "application/x-pdf") return "pdf";
  return "";
}

const mimeForExtension = (extension) =>
  extension === "png" ? "image/png" : extension === "pdf" ? "application/pdf" : "image/jpeg";

/**
 * Some Android WebViews create a File with size 0 when copying another File/Blob.
 * Keep the original bytes whenever the copy loses content.
 */
export function copyUploadFile(source, name, type) {
  if (!source) return source;
  const fileName = name || source.name || "upload";
  const mime = type || source.type || "application/octet-stream";
  const lastModified = source.lastModified || Date.now();
  try {
    const copied = new File([source], fileName, { type: mime, lastModified });
    if (copied && copied.size) return copied;
  } catch (e) {
    // Fall through to a Blob copy, which keeps size on older WebViews.
  }
  try {
    const blob =
      typeof source.slice === "function"
        ? source.slice(0, source.size, mime)
        : new Blob([source], { type: mime });
    if (blob && blob.size) {
      blob.name = fileName;
      blob.lastModified = lastModified;
      return blob;
    }
  } catch (e) {
    // Keep the original file if both copies fail.
  }
  return source;
}

/** Gives a mobile-picked file a name and MIME type the upload checks can read. */
export function normalizeUploadFile(file) {
  if (!file) return file;
  const extension = resolveUploadExtension(file);
  if (!extension) return file;
  const allowedMimes = ALLOWED_MIME_TYPES[extension] || [];
  const typeOk = Boolean(file.type && allowedMimes.includes(file.type));
  const currentExt = String(file.name || "").includes(".")
    ? String(file.name).split(".").pop().toLowerCase()
    : "";
  const nameOk = ALLOWED_EXTENSIONS.includes(currentExt);
  if (nameOk && typeOk) return file;
  const name = nameOk ? file.name : `upload.${extension === "jpeg" ? "jpg" : extension}`;
  return copyUploadFile(file, name, typeOk ? file.type : mimeForExtension(extension));
}

/** Returns a translated error message, or undefined when the file is acceptable. */
export function validateUploadFile(files, t = (s) => s) {
  const list = Array.isArray(files) ? files : files ? [files] : [];
  if (list.length === 0) return t("Please select a file to upload");
  if (list.length > 1) return t("Please upload only one file");

  const file = list[0];
  if (!file || !file.size) return t("The selected file is empty");
  const extension = resolveUploadExtension(file);
  const type = String(file.type || "").toLowerCase();
  const typeOk =
    !type ||
    type === "application/octet-stream" ||
    (ALLOWED_MIME_TYPES[extension] || []).includes(type);
  if (!extension || !typeOk) {
    return t("Only JPG, PNG, and PDF files are allowed");
  }
  if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
    return `${t("File size must not exceed")} ${MAX_FILE_SIZE_MB} MB`;
  }
  return undefined;
}

const BLANK_FILE_BYTES = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);

function readFileBytes(file) {
  if (typeof file.arrayBuffer === "function") return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

export async function blankFileContentError(file, t = (s) => s) {
  if (!file || !file.size) return t("The selected file is empty");
  const bytes = new Uint8Array(await readFileBytes(file));
  for (let i = 0; i < bytes.length; i++) {
    if (!BLANK_FILE_BYTES.has(bytes[i])) return undefined;
  }
  return t("The selected file is empty");
}

function latin1(bytes, start, length) {
  let text = "";
  const end = Math.min(bytes.length, start + length);
  for (let i = start; i < end; i++) text += String.fromCharCode(bytes[i]);
  return text;
}

function asciiAt(bytes, index, text) {
  if (index < 0 || index + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[index + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function indexOfAscii(bytes, text, from = 0) {
  const limit = bytes.length - text.length;
  for (let i = Math.max(0, from); i <= limit; i++) {
    if (asciiAt(bytes, i, text)) return i;
  }
  return -1;
}

function lastIndexOfAscii(bytes, text) {
  for (let i = bytes.length - text.length; i >= 0; i--) {
    if (asciiAt(bytes, i, text)) return i;
  }
  return -1;
}

function skipLineBreak(bytes, index) {
  if (bytes[index] === 0x0d) {
    index += 1;
    if (bytes[index] === 0x0a) index += 1;
    return index;
  }
  if (bytes[index] === 0x0a) return index + 1;
  return -1;
}

function readLine(bytes, index) {
  let text = "";
  let i = index;
  while (i < bytes.length && bytes[i] !== 0x0a && bytes[i] !== 0x0d) {
    text += String.fromCharCode(bytes[i]);
    i += 1;
    if (text.length > 80) return null;
  }
  const next = skipLineBreak(bytes, i);
  if (next < 0) return null;
  return { line: text.trim(), next };
}

function readXrefEntry(bytes, index) {
  if (index + 18 >= bytes.length) return null;
  if (bytes[index + 10] !== 0x20 || bytes[index + 16] !== 0x20) return null;
  const offsetField = latin1(bytes, index, 10);
  const generation = latin1(bytes, index + 11, 5);
  if (!/^\d{10}$/.test(offsetField) || !/^\d{5}$/.test(generation)) return null;
  const flag = bytes[index + 17];
  if (flag !== 0x6e && flag !== 0x66) return null;
  const end = bytes[index + 18];
  if (end === 0x0a) {
    return { offset: Number(offsetField), inUse: flag === 0x6e, next: index + 19 };
  }
  if (index + 19 >= bytes.length) return null;
  const end2 = bytes[index + 19];
  if ((end === 0x20 || end === 0x0d) && end2 === 0x0a) {
    return { offset: Number(offsetField), inUse: flag === 0x6e, next: index + 20 };
  }
  return null;
}

function objectsAreReadable(bytes, offsets, limit) {
  const sorted = offsets.slice().sort((left, right) => left - right);
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    const end = i + 1 < sorted.length ? sorted[i + 1] : limit;
    if (start < 0 || end <= start || end > bytes.length) return false;
    if (!/^\d+\s+\d+\s+obj/.test(latin1(bytes, start, Math.min(32, end - start)))) return false;
    const endobj = indexOfAscii(bytes, "endobj", start);
    if (endobj < 0 || endobj >= end) return false;
  }
  return sorted.length > 0;
}

/** A classic xref table whose entries or objects are unreadable is damaged. */
function classicXrefDamaged(bytes, xrefAt) {
  let index = skipLineBreak(bytes, xrefAt + 4);
  if (index < 0) return true;
  const inUse = [];
  while (index < bytes.length && !asciiAt(bytes, index, "trailer")) {
    const header = readLine(bytes, index);
    const subsection = header && header.line.match(/^(\d+)\s+(\d+)$/);
    if (!subsection) return true;
    index = header.next;
    const count = Number(subsection[2]);
    for (let entry = 0; entry < count; entry++) {
      const row = readXrefEntry(bytes, index);
      if (!row) return true;
      if (row.inUse) inUse.push(row.offset);
      index = row.next;
    }
  }
  if (!asciiAt(bytes, index, "trailer")) return true;
  const trailerEnd = indexOfAscii(bytes, "startxref", index);
  if (trailerEnd < 0) return true;
  const trailer = latin1(bytes, index, Math.min(1024, trailerEnd - index));
  if (!trailer.includes("/Root")) return true;
  return !objectsAreReadable(bytes, inUse, xrefAt);
}

/** PDF 1.5+ stores the cross-reference in an object at the startxref offset. */
function xrefStreamDamaged(bytes, offset) {
  if (!/^\d+\s+\d+\s+obj/.test(latin1(bytes, offset, 32))) return true;
  const endobj = indexOfAscii(bytes, "endobj", offset);
  if (endobj < 0) return true;
  const preview = latin1(bytes, offset, Math.min(4096, endobj - offset));
  return !(preview.includes("/Root") || preview.includes("/XRef"));
}

function pdfIsDamaged(bytes) {
  if (!asciiAt(bytes, 0, "%PDF-")) return true;
  const eof = lastIndexOfAscii(bytes, "%%EOF");
  if (eof < 0) return true;
  const startxref = lastIndexOfAscii(bytes, "startxref");
  if (startxref < 0 || startxref > eof) return true;
  let index = startxref + "startxref".length;
  while (index < bytes.length && (bytes[index] === 0x0d || bytes[index] === 0x0a || bytes[index] === 0x20)) {
    index += 1;
  }
  let offsetText = "";
  while (index < bytes.length && bytes[index] >= 0x30 && bytes[index] <= 0x39) {
    offsetText += String.fromCharCode(bytes[index]);
    index += 1;
  }
  if (!offsetText) return true;
  const offset = Number(offsetText);
  if (!Number.isFinite(offset) || offset < 0 || offset >= bytes.length) return true;
  if (asciiAt(bytes, offset, "xref")) return classicXrefDamaged(bytes, offset);
  return xrefStreamDamaged(bytes, offset);
}

function jpegIsDamaged(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return true;
  let index = 2;
  const markerLengthDamaged = () => {
    if (index + 1 >= bytes.length) return true;
    const length = (bytes[index] << 8) | bytes[index + 1];
    if (length < 2 || index + length > bytes.length) return true;
    index += length;
    return false;
  };
  while (index < bytes.length) {
    if (bytes[index] !== 0xff) return true;
    while (index < bytes.length && bytes[index] === 0xff) index += 1;
    if (index >= bytes.length) return true;
    const marker = bytes[index];
    index += 1;
    if (marker === 0xd9) return false;
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (marker === 0xda) {
      if (markerLengthDamaged()) return true;
      while (index < bytes.length) {
        if (bytes[index] !== 0xff) {
          index += 1;
          continue;
        }
        let next = index + 1;
        while (next < bytes.length && bytes[next] === 0xff) next += 1;
        if (next >= bytes.length) return true;
        if (bytes[next] === 0x00 || (bytes[next] >= 0xd0 && bytes[next] <= 0xd7)) {
          index = next + 1;
          continue;
        }
        return bytes[next] !== 0xd9;
      }
      return true;
    }
    if (markerLengthDamaged()) return true;
  }
  return true;
}

function pngIsDamaged(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < signature.length) return true;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[i] !== signature[i]) return true;
  }
  let index = 8;
  let sawIhdr = false;
  let sawIend = false;
  while (index + 12 <= bytes.length) {
    const length = ((bytes[index] << 24) | (bytes[index + 1] << 16) | (bytes[index + 2] << 8) | bytes[index + 3]) >>> 0;
    const type = latin1(bytes, index + 4, 4);
    if (!/^[A-Za-z]{4}$/.test(type)) return true;
    const next = index + 12 + length;
    if (next > bytes.length) return true;
    if (type === "IHDR") sawIhdr = true;
    index = next;
    if (type === "IEND") {
      sawIend = true;
      break;
    }
  }
  return !(sawIhdr && sawIend);
}

async function imageDecodeError(file, t) {
  if (typeof createImageBitmap !== "function") return undefined;
  try {
    const bitmap = await createImageBitmap(file);
    const readable = Boolean(bitmap && bitmap.width > 0 && bitmap.height > 0);
    if (bitmap && bitmap.close) bitmap.close();
    return readable ? undefined : t(DAMAGED_FILE_MESSAGE);
  } catch (e) {
    return t(DAMAGED_FILE_MESSAGE);
  }
}

/** Returns a translated error when the file is not a readable JPG, PNG, or PDF. */
export function damagedFileBytesError(bytes, extension, t = (s) => s) {
  const type = String(extension || "").toLowerCase();
  const damaged = type === "pdf"
    ? pdfIsDamaged(bytes)
    : type === "png"
      ? pngIsDamaged(bytes)
      : type === "jpg" || type === "jpeg"
        ? jpegIsDamaged(bytes)
        : true;
  return damaged ? t(DAMAGED_FILE_MESSAGE) : undefined;
}

export async function damagedFileContentError(file, t = (s) => s) {
  if (!file || !file.size) return t(DAMAGED_FILE_MESSAGE);
  let bytes;
  try {
    bytes = new Uint8Array(await readFileBytes(file));
  } catch (e) {
    return t(DAMAGED_FILE_MESSAGE);
  }
  const extension = resolveUploadExtension(file);
  const structureError = damagedFileBytesError(bytes, extension, t);
  if (structureError) return structureError;
  if (extension === "jpg" || extension === "jpeg" || extension === "png") {
    return imageDecodeError(file, t);
  }
  return undefined;
}

export const stripTags = (value) =>
  DOMPurify.sanitize(String(value), { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });

export const hasUnsafeMarkup = (value) =>
  typeof value === "string" && stripTags(value) !== value;

export function normalizeValue(psde, value) {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.toString();
  if (psde?.dataElement?.valueType === "DATE") {
    const date = moment(value);
    return date.isValid() ? date.format("YYYY-MM-DD") : "";
  }
  if (typeof value === "string") return stripTags(value.trim());
  return value;
}

export async function uploadFileResource(file) {
  const formData = new FormData();
  formData.append("file", file, file.name || "upload");
  const res = await apiServices.postAPI("fileResources", formData);
  const id = res?.data?.response?.fileResource?.id;
  if (!id) {
    throw new Error("File upload failed");
  }
  return id;
}

export async function getActiveEnrollmentId(teiId, programId) {
  const url = `trackedEntityInstances/${teiId}.json?program=${programId}&fields=enrollments[enrollment,program,status]`;
  const encryptedData = encryptData({ type: "GET", url, data: null });
  const res = await apiServices.postAPI("commonencryption/getDecrypt", {
    data: encryptedData,
  });
  const enrollments = (decryptData(res.data)?.enrollments || []).filter(
    (en) => !en.program || en.program === programId
  );
  const active = enrollments.find((en) => en.status === "ACTIVE");
  return (active || enrollments[0])?.enrollment || "";
}

export function buildUploadEvent({
  teiId,
  programId,
  stageId,
  enrollment,
  orgUnit,
  fileFieldId,
  fileResourceId,
  companionFields,
  values,
}) {
  const dataValues = [{ dataElement: fileFieldId, value: fileResourceId }];
  companionFields.forEach((psde) => {
    const value = normalizeValue(psde, values[psde.dataElement.id]);
    if (value !== "") {
      dataValues.push({ dataElement: psde.dataElement.id, value });
    }
  });

  return {
    events: [
      {
        trackedEntityInstance: teiId,
        program: programId,
        programStage: stageId,
        enrollment: enrollment || "",
        orgUnit,
        notes: [],
        dataValues,
        status: "COMPLETED",
        eventDate: moment().format("YYYY-MM-DD"),
      },
    ],
  };
}

function getImportError(result) {
  if (!result) return null;
  const summaries = result.response?.importSummaries || result.importSummaries || [];
  const failed = summaries.find((s) => s.status === "ERROR" || (s.conflicts || []).length > 0);
  if (failed) {
    return failed.conflicts?.[0]?.value || failed.description || "Event could not be saved";
  }
  if (result.status === "ERROR") {
    return result.message || result.response?.description || "Event could not be saved";
  }
  return null;
}

/**
 * Logs the outgoing event for verification. Only ids, dates, user-entered document metadata and
 * file type/size are logged: no auth headers, file contents, file names or patient attributes.
 */
export function logUploadDebug({ payload, file, fileResourceId, fileFieldId, companionFields }) {
  if (!UPLOAD_DEBUG) return;
  const event = payload?.events?.[0] || {};
  const valueById = new Map((event.dataValues || []).map((dv) => [dv.dataElement, dv.value]));
  const fields = [
    { label: "File (fileResource)", dataElement: fileFieldId, valueType: "FILE_RESOURCE" },
    ...companionFields.map((psde) => ({
      label: getDataElementLabel(psde.dataElement),
      dataElement: psde.dataElement.id,
      valueType: psde.dataElement.valueType,
    })),
  ].map((f) => ({ ...f, value: valueById.has(f.dataElement) ? valueById.get(f.dataElement) : "(missing)" }));
  const missing = ["trackedEntityInstance", "program", "programStage", "orgUnit", "eventDate"].filter(
    (key) => !event[key]
  );

  /* eslint-disable no-console */
  console.groupCollapsed("[UploadLocker] events.json payload");
  console.log("File:", {
    extension: (file?.name || "").split(".").pop().toLowerCase(),
    type: file?.type,
    sizeKB: file ? Math.round(file.size / 1024) : 0,
  });
  console.log("fileResource reference:", fileResourceId);
  console.log("Event:", {
    trackedEntityInstance: event.trackedEntityInstance,
    program: event.program,
    programStage: event.programStage,
    enrollment: event.enrollment || "(none)",
    orgUnit: event.orgUnit,
    eventDate: event.eventDate,
    status: event.status,
  });
  console.table(fields);
  if (missing.length > 0) console.warn("Missing event properties:", missing);
  console.log(JSON.stringify(payload, null, 2));
  console.groupEnd();
  /* eslint-enable no-console */
}

export async function postEncryptedEvents(payload) {
  const encryptedData = encryptData({ type: "POST", url: "events.json", data: payload });
  const res = await apiServices.postAPI("commonencryption/postDecrypt", {
    data: encryptedData,
  });
  const result = decryptData(res.data);
  const error = getImportError(result);
  if (error) {
    throw new Error(error);
  }
  return result;
}
