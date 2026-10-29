import React from "react";
import { ReactFinalForm } from "@dhis2/ui";
import { useTranslation } from "react-i18next";
import {
  TITLE_LENGTH_MESSAGE,
  TITLE_MAX_LENGTH,
  TITLE_PLACEHOLDER,
  getDataElementLabel,
  hasUnsafeMarkup,
  isUploadTitleField,
  uploadTitleLengthError,
} from "./uploadEventUtils";

const { Field } = ReactFinalForm;

function isEmpty(value) {
  return value === undefined || value === null || String(value).trim() === "";
}

function TextInput({ input, meta, label, isTitle }) {
  const { t } = useTranslation();
  const lengthError = isTitle ? uploadTitleLengthError(input.value, t) : undefined;
  const showError = Boolean(lengthError || (meta.error && (meta.touched || meta.submitFailed)));
  const message = lengthError || (showError ? meta.error : "");
  const atLimit = isTitle && String(input.value || "").length === TITLE_MAX_LENGTH;

  return (
    <label className="upload-locker-text">
      <span>
        {label}
        {" *"}
      </span>
      <input
        name={input.name}
        type="text"
        value={input.value || ""}
        onChange={(event) => input.onChange(event.target.value)}
        onBlur={input.onBlur}
        onFocus={input.onFocus}
        placeholder={isTitle ? t(TITLE_PLACEHOLDER) : undefined}
        aria-invalid={showError}
      />
      {showError ? (
        <div className="upload-locker-error" role="alert">
          {message}
        </div>
      ) : null}
      {!showError && atLimit ? (
        <div className="upload-locker-error" role="status">
          {t(TITLE_LENGTH_MESSAGE)}
        </div>
      ) : null}
    </label>
  );
}

function UploadTextField({ fieldData }) {
  const { t } = useTranslation();
  const isTitle = isUploadTitleField(fieldData);
  const dataElement = fieldData.dataElement;

  return (
    <Field
      name={dataElement.id}
      label={getDataElementLabel(dataElement)}
      isTitle={isTitle}
      validate={(value) => {
        if (isEmpty(value)) return t("Required");
        if (hasUnsafeMarkup(value)) return t('Incorrect expression "< or >" added as input');
        if (isTitle) return uploadTitleLengthError(value, t);
        return undefined;
      }}
      component={TextInput}
    />
  );
}

export default UploadTextField;
