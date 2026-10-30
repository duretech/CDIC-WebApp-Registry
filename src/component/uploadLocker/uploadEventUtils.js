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

/** Returns a translated error message, or undefined when the file is acceptable. */
export function validateUploadFile(files, t = (s) => s) {
  const list = Array.isArray(files) ? files : files ? [files] : [];
  if (list.length === 0) return t("Please select a file to upload");
  if (list.length > 1) return t("Please upload only one file");

  const file = list[0];
  if (!file || !file.size) return t("The selected file is empty");
  const extension = (file.name || "").split(".").pop().toLowerCase();
  if (
    !ALLOWED_EXTENSIONS.includes(extension) ||
    !ALLOWED_MIME_TYPES[extension].includes(file.type)
  ) {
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
  formData.append("file", file);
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
