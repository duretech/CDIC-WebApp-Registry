import React, { useMemo, useRef } from "react";
import Dialog from "@material-ui/core/Dialog";
import Grid from "@material-ui/core/Grid";
import Button from "@material-ui/core/Button";
import CloseIcon from "@material-ui/icons/Close";
import { ReactFinalForm } from "@dhis2/ui";
import { useTranslation } from "react-i18next";
import swal from "sweetalert";
import moment from "moment";
import CreateStageField from "../fields/CreateStageField";
import { useGlobalSpinnerActionsContext } from "../../context/GlobalSpinnerContext";
import UploadDropZone from "./UploadDropZone";
import UploadTextField from "./UploadTextField";
import {
  blankFileContentError,
  damagedFileContentError,
  buildUploadEvent,
  getActiveEnrollmentId,
  hasUnsafeMarkup,
  isUploadTextField,
  isUploadTitleField,
  logUploadDebug,
  postEncryptedEvents,
  resolveUploadFields,
  uploadFileResource,
  uploadTitleLengthError,
  validateUploadFile,
} from "./uploadEventUtils";

const { Form } = ReactFinalForm;

const isEmptyValue = (value) =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

const getFieldClassName = (psde) => {
  if (psde.dataElement.optionSet) return "upload-locker-chip-field";
  if (psde.dataElement.valueType === "DATE") return "upload-locker-date-field";
  return "";
};

function UploadLockerDialog({
  open,
  teiId,
  stage,
  programData,
  userBO,
  Configuration,
  onClose,
  onSuccess,
}) {
  const { t } = useTranslation();
  const setGlobalSpinner = useGlobalSpinnerActionsContext();
  const formRef = useRef(null);

  const { fileFields, companionFields } = useMemo(
    () => resolveUploadFields(stage),
    [stage]
  );
  const fileField = fileFields[0];

  // Every field of the upload section is mandatory for a locker document.
  const renderFields = useMemo(
    () =>
      companionFields.map((psde) => ({
        ...psde,
        compulsory: true,
        ...(psde.dataElement.optionSet ? { renderOptionsAsRadio: true } : {}),
      })),
    [companionFields]
  );

  const validate = (values) => {
    const errors = {};
    companionFields.forEach((psde) => {
      const id = psde.dataElement.id;
      const value = values[id];
      if (isEmptyValue(value)) {
        errors[id] =
          psde.dataElement.valueType === "DATE" ? t("Date is required") : t("Required");
        return;
      }
      if (hasUnsafeMarkup(value)) {
        errors[id] = t('Incorrect expression "< or >" added as input');
        return;
      }
      if (isUploadTitleField(psde)) {
        const lengthError = uploadTitleLengthError(value, t);
        if (lengthError) {
          errors[id] = lengthError;
          return;
        }
      }
      if (psde.dataElement.valueType === "DATE") {
        const date = moment(value);
        if (!date.isValid()) {
          errors[id] = t("Invalid date");
        } else if (!psde.allowFutureDate && date.isAfter(moment(), "day")) {
          errors[id] = t("Future dates are not allowed");
        }
      }
    });
    return errors;
  };

  const showError = (text) =>
    swal({ title: t("Error"), text, icon: "error", button: t("Close") });

  const onSubmit = async (values) => {
    const selected = values[fileField.dataElement.id];
    const fileError = validateUploadFile(selected, t);
    if (fileError) {
      showError(fileError);
      return;
    }
    const file = Array.isArray(selected) ? selected[0] : selected;
    const blankError = await blankFileContentError(file, t);
    if (blankError) {
      showError(blankError);
      return;
    }
    const damagedError = await damagedFileContentError(file, t);
    if (damagedError) {
      showError(damagedError);
      return;
    }

    if (!navigator.onLine) {
      swal({
        title: t("Alert"),
        text: t("You are offline. Please connect to the internet to upload documents."),
        icon: "warning",
        button: t("Close"),
      });
      return;
    }

    const program = programData.programs[0];
    setGlobalSpinner(true);
    try {
      let fileResourceId;
      try {
        fileResourceId = await uploadFileResource(file);
      } catch (e) {
        showError(t("File upload failed. Please try again."));
        return;
      }

      let enrollment = "";
      try {
        enrollment = await getActiveEnrollmentId(teiId, program.id);
      } catch (e) {
        enrollment = "";
      }

      const payload = buildUploadEvent({
        teiId,
        programId: program.id,
        stageId: stage.id,
        enrollment,
        orgUnit: userBO.organisationUnits[0].id,
        fileFieldId: fileField.dataElement.id,
        fileResourceId,
        companionFields,
        values,
      });

      logUploadDebug({
        payload,
        file,
        fileResourceId,
        fileFieldId: fileField.dataElement.id,
        companionFields,
      });

      try {
        await postEncryptedEvents(payload);
      } catch (e) {
        showError(e?.message || t("Something went wrong while saving the document."));
        return;
      }

      setGlobalSpinner(false);
      await swal({
        title: t("Success"),
        text: t("Uploaded successfully"),
        icon: "success",
        button: t("Close"),
      });
      if (onSuccess) onSuccess(teiId);
      onClose();
    } finally {
      setGlobalSpinner(false);
    }
  };

  if (!stage || !fileField) return null;

  return (
    <Dialog
      open={open}
      onClose={(e, reason) => reason !== "backdropClick" && onClose()}
      maxWidth="sm"
      fullWidth
      className="upload-locker-dialog"
      aria-labelledby="upload-locker-title"
      disableEnforceFocus={typeof window !== "undefined" && Boolean(window.cordova)}
    >
      <Form
        onSubmit={onSubmit}
        validate={validate}
        render={({ handleSubmit, submitting, values, form }) => {
          formRef.current = form;
          return (
            <>
            <div className="upload-locker-header">
              <span id="upload-locker-title">{t("Upload to locker")}</span>
              <button
                type="button"
                className="upload-locker-close"
                aria-label={t("Close")}
                onClick={onClose}
                disabled={submitting}
              >
                <CloseIcon />
              </button>
            </div>
            <form className="upload-locker-form" onSubmit={handleSubmit} noValidate>
              <div className="upload-locker-body customregistrationtabs">
                <UploadDropZone fieldData={fileField} />
                <Grid container spacing={2} className="upload-locker-fields">
                  {renderFields.map((psde) => (
                    <Grid
                      item
                      xs={12}
                      md={psde.dataElement.optionSet ? 12 : 6}
                      key={psde.dataElement.id}
                      className={getFieldClassName(psde)}
                    >
                      <Grid container>
                        {isUploadTextField(psde) ? (
                          <Grid item xs={12}>
                            <UploadTextField fieldData={psde} />
                          </Grid>
                        ) : (
                          <CreateStageField
                            formRef={formRef}
                            fieldData={psde}
                            values={values}
                            programRules={[]}
                            programData={programData.programs[0]}
                            programRulesVariables={[]}
                            dataElementGroup={[]}
                            stages={stage.programStageDataElements}
                            orgid={userBO.organisationUnits[0].id}
                            OUJSON={[]}
                            customfieldobj={{}}
                            Configuration={Configuration}
                            userBO={userBO}
                            userData={userBO}
                            currentStage={stage}
                            currentstagename={stage.name}
                            customClassName={
                              localStorage.getItem("fontSize")
                                ? "FS" + localStorage.getItem("fontSize")
                                : ""
                            }
                            pageType="UploadLocker"
                          />
                        )}
                      </Grid>
                    </Grid>
                  ))}
                </Grid>
              </div>
              <div className="upload-locker-actions">
                <button
                  type="button"
                  className="upload-locker-cancel"
                  onClick={onClose}
                  disabled={submitting}
                >
                  {t("Cancel")}
                </button>
                <Button className="regformsubmitbtn" type="submit" disabled={submitting}>
                  {t("Submit")}
                </Button>
              </div>
            </form>
            </>
          );
        }}
      />
    </Dialog>
  );
}

export default UploadLockerDialog;
