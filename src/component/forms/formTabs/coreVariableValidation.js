import RegistrationValidator from "../../validation/validator/Validator";
import StageValidator from "../../validation/validator/validatorStage";

const CORE_VALUE = /^core\+*$/i;

export function getCoreClassification(attributeValues) {
  if (!Array.isArray(attributeValues)) return null;
  const match = attributeValues.find((attr) =>
    CORE_VALUE.test(String(attr?.value || "").trim())
  );
  if (!match) return null;
  return String(match.value).trim().toLowerCase();
}

export function getCoreHelpText(classification) {
  const raw = String(classification || "").trim();
  if (!CORE_VALUE.test(raw)) return "";
  return `This is a Core${raw.slice(4)} variable`;
}

export function isDropRoleFieldVisible(attributeValues, userRoleName) {
  const attrs = attributeValues || [];
  if (userRoleName === "DROP-HCP") {
    const isDropVariable = attrs.find(
      (attr) => attr.attribute?.displayName === "isDropVariable"
    );
    return !!(isDropVariable && isDropVariable.value === "true");
  }
  const onlyDropVariable = attrs.find(
    (attr) => attr.attribute?.displayName === "OnlyDropVariable"
  );
  return !(onlyDropVariable && onlyDropVariable.value === "true");
}

export function hasHideFieldAttribute(attributeValues) {
  return (attributeValues || []).some(
    (attr) =>
      (attr.attribute?.name === "hideField" ||
        attr.attribute?.displayName === "hideField") &&
      String(attr.value) === "true"
  );
}

function isSelectedInGroup(fieldId, values, dataElementGroup) {
  if (!fieldId || !values || typeof values !== "object") return false;
  const id = String(fieldId);
  const lists = [];
  (dataElementGroup || []).forEach((group) => {
    if (group && Array.isArray(values[group.id])) lists.push(values[group.id]);
  });
  Object.keys(values).forEach((key) => {
    if (Array.isArray(values[key])) lists.push(values[key]);
  });
  return lists.some((list) => list.map((item) => String(item)).includes(id));
}

function matchingGroup(fieldId, fieldData, dataElementGroup) {
  const groups = Array.isArray(dataElementGroup) ? dataElementGroup : [];
  const name =
    fieldData?.dataElement?.displayName ||
    fieldData?.trackedEntityAttribute?.displayName;
  return (
    groups.find((group) => name && group?.displayName == name) ||
    groups.find((group) =>
      (group?.dataElements || []).some(
        (element) => String(element?.id || element) === String(fieldId)
      )
    ) ||
    null
  );
}

function groupControlSelection(fieldData, values, dataElementGroup) {
  const group = matchingGroup(
    fieldData?.dataElement?.id || fieldData?.trackedEntityAttribute?.id,
    fieldData,
    dataElementGroup
  );
  if (!group) return null;
  const selected = values?.[group.id];
  return Array.isArray(selected) ? selected : null;
}

export function isValueUnfilled(
  value,
  fieldId,
  values,
  dataElementGroup,
  fieldData
) {
  if (isSelectedInGroup(fieldId, values, dataElementGroup)) return false;
  const group = matchingGroup(fieldId, fieldData, dataElementGroup);
  if (group) {
    const selected = values?.[group.id];
    if (Array.isArray(selected) && selected.length > 0) return false;
    const isMember = (group.dataElements || []).some(
      (element) => String(element?.id || element) === String(fieldId)
    );
    const name =
      fieldData?.dataElement?.displayName ||
      fieldData?.trackedEntityAttribute?.displayName;
    const isHeader = !!(name && group.displayName == name);
    if (isMember && !isHeader) return false;
  }
  const namedSelection = groupControlSelection(
    fieldData,
    values,
    dataElementGroup
  );
  if (namedSelection && namedSelection.length > 0) return false;
  if (value === undefined || value === null) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

function isFieldShownByRules({
  mode,
  fieldId,
  fieldData,
  values,
  programRules,
  programRulesVariables,
  dataElementGroup,
}) {
  const rules = Array.isArray(programRules) ? programRules : [];
  const variables = Array.isArray(programRulesVariables)
    ? programRulesVariables
    : [];
  try {
    const result =
      mode === "registration"
        ? RegistrationValidator(
            fieldId,
            fieldData,
            values || {},
            rules,
            variables
          )
        : StageValidator(
            fieldId,
            fieldData,
            values || {},
            rules,
            variables,
            dataElementGroup || []
          );
    return result?.hideShow == true;
  } catch (e) {
    return true;
  }
}

export function listRegistrationFieldRecords(program) {
  return (program?.programTrackedEntityAttributes || [])
    .map((field) => ({
      id: field?.trackedEntityAttribute?.id,
      attributeValues: field?.trackedEntityAttribute?.attributeValues || [],
      fieldData: field,
    }))
    .filter((field) => field.id);
}

export function listStageFieldRecords(stage) {
  return (stage?.programStageDataElements || [])
    .map((field) => ({
      id: field?.dataElement?.id,
      attributeValues: field?.dataElement?.attributeValues || [],
      fieldData: field,
    }))
    .filter((field) => field.id);
}

export function registrationFieldIdsInVisibleSections(
  program,
  isSectionVisible
) {
  const sections = program?.programSections || [];
  const ids = new Set();
  if (!sections.length) {
    listRegistrationFieldRecords(program).forEach((field) => ids.add(field.id));
    return ids;
  }
  sections.forEach((section) => {
    if (section?.renderType?.DESKTOP?.type === "SEQUENTIAL") return;
    const attributes = section.trackedEntityAttributes || [];
    if (!attributes.length) return;
    if (attributes.length === 1 && attributes[0]?.description === "QR code") {
      return;
    }
    const visible = isSectionVisible
      ? isSectionVisible(section.name, null)
      : true;
    if (!visible) return;
    attributes.forEach((attribute) => {
      if (attribute?.id) ids.add(attribute.id);
    });
  });
  return ids;
}

export function stageFieldIdsInVisibleSections(
  stage,
  isSectionVisible,
  subSectionJson,
  userRoleName
) {
  const sections = stage?.programStageSections || [];
  const ids = new Set();
  if (!sections.length) {
    listStageFieldRecords(stage).forEach((field) => ids.add(field.id));
    return ids;
  }
  sections.forEach((section) => {
    const sectionName = section?.name?.trim();
    const dataElements = section.dataElements || [];
    const subsections =
      (subSectionJson &&
        (subSectionJson[sectionName] || subSectionJson[section?.name])) ||
      [];
    if (!dataElements.length && !subsections.length) return;
    const visible = isSectionVisible
      ? isSectionVisible(sectionName, stage?.id)
      : true;
    if (!visible) return;
    if (
      sectionName === "Medical Therapy" &&
      userRoleName &&
      String(userRoleName).trim() === "DROP-HCP"
    ) {
      return;
    }
    subsections.forEach((subsection) => {
      (subsection.deList || []).forEach((deId) => {
        if (deId) ids.add(deId);
      });
    });
    dataElements.forEach((dataElement) => {
      const id = dataElement?.id || dataElement;
      if (id) ids.add(id);
    });
  });
  return ids;
}

export function collectMissingCoreFields({
  mode,
  candidates,
  values,
  programRules,
  programRulesVariables,
  dataElementGroup,
  userRoleName,
  skipFieldIds,
}) {
  const skip = new Set(skipFieldIds || []);
  const missing = [];
  const seen = new Set();
  (candidates || []).forEach((candidate) => {
    const id = candidate?.id;
    if (!id || seen.has(id) || skip.has(id)) return;
    const attributeValues = candidate.attributeValues || [];
    if (!isDropRoleFieldVisible(attributeValues, userRoleName)) return;
    if (hasHideFieldAttribute(attributeValues)) return;
    const classification = getCoreClassification(attributeValues);
    if (!classification) return;
    if (
      !isFieldShownByRules({
        mode,
        fieldId: id,
        fieldData: candidate.fieldData,
        values,
        programRules,
        programRulesVariables,
        dataElementGroup,
      })
    ) {
      return;
    }
    if (isValueUnfilled(values?.[id], id, values, dataElementGroup, candidate.fieldData)) {
      seen.add(id);
      missing.push({ id, classification });
    }
  });
  return missing;
}

export const SKIP_CORE_WARNING_DESCRIPTION = "Skip Core Variable Warning";

export function isSkipPreferenceValue(value) {
  if (value === true) return true;
  const text = String(value == null ? "" : value).trim().toLowerCase();
  return text === "true" || text === "yes";
}

function metadataDescription(entity) {
  return String(entity?.description || "").trim();
}

function isSkipCoreWarningDescription(entity) {
  return metadataDescription(entity) === SKIP_CORE_WARNING_DESCRIPTION;
}

export function findSkipCoreWarningFields(program) {
  const registrationField = (program?.programTrackedEntityAttributes || []).find(
    (field) => isSkipCoreWarningDescription(field?.trackedEntityAttribute)
  );
  const stageFieldIds = [];
  (program?.programStages || []).forEach((stage) => {
    (stage?.programStageDataElements || []).forEach((field) => {
      if (
        isSkipCoreWarningDescription(field?.dataElement) &&
        field.dataElement.id
      ) {
        stageFieldIds.push(field.dataElement.id);
      }
    });
  });
  return {
    registration: registrationField?.trackedEntityAttribute?.id || null,
    stageFieldIds,
  };
}

export function hasRegistrationSkipField(program) {
  return !!findSkipCoreWarningFields(program).registration;
}

export function currentSkipFieldId(program, mode, stage) {
  if (mode === "registration") {
    return findSkipCoreWarningFields(program).registration;
  }
  const match = (stage?.programStageDataElements || []).find((field) =>
    isSkipCoreWarningDescription(field?.dataElement)
  );
  return match?.dataElement?.id || null;
}

function recordId(record, key) {
  const value = record?.[key];
  return value?.id || value || null;
}

export function isCoreWarningSkipped({
  program,
  savedAttributes,
  savedRegistrationValues,
  enrollments,
} = {}) {
  const fields = findSkipCoreWarningFields(program);
  const registrationOn = [
    ...(Array.isArray(savedAttributes) ? savedAttributes : []),
    ...(Array.isArray(savedRegistrationValues) ? savedRegistrationValues : []),
  ].some(
    (item) =>
      fields.registration &&
      String(recordId(item, "attribute")) === String(fields.registration) &&
      isSkipPreferenceValue(item?.value)
  );
  if (registrationOn) return true;
  const stageIds = new Set(fields.stageFieldIds.map(String));
  const events = (enrollments || [])
    .filter(
      (enrollment) =>
        !program?.id ||
        !enrollment?.program ||
        String(recordId(enrollment, "program")) === String(program.id)
    )
    .flatMap((enrollment) => enrollment?.events || []);
  return events.some((event) =>
    (event?.dataValues || []).some(
      (item) =>
        stageIds.has(String(recordId(item, "dataElement"))) &&
        isSkipPreferenceValue(item?.value)
    )
  );
}
