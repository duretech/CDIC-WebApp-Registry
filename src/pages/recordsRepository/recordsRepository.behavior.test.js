import { normalizeRecords, programNameFromMetadata, documentTypeOptionsFromMetadata } from "../../services/recordsRepositoryService";
import {
  ALL_PATIENTS,
  ALL_TYPES,
  countActiveFilters,
  filterRecords,
  isInvertedRange,
  patientOptions,
} from "./filterRecords";

const payload = {
  records: [
    {
      File_name: "older.pdf",
      "First name": "Mina",
      "Last Name": "K",
      uics: "R2E9",
      "Report date": "2026-01-02",
      "Document Type": "Lab test",
      Programme: "NCD",
      "Uploaded by": "Nurse",
      imageValue: "file-1",
      eventUid: "eventOlder",
      dataElementUid: "elementOlder",
      notes: "hidden",
    },
    {
      File_name: "newer.png",
      "First name": "L",
      "Last Name": "G",
      uics: "K1",
      "Report date": "13-10-2026",
      "Document Type": "Prescription",
      image: { id: "file-2" },
    },
  ],
};

describe("records repository list", () => {
  const records = normalizeRecords(payload);

  test("maps the list fields and sorts newest first", () => {
    expect(records.map((record) => record.fileName)).toEqual(["newer.png", "older.pdf"]);
    expect(records[0]).toMatchObject({
      patientName: "L G",
      uic: "K1",
      date: "2026-10-13",
      dateLabel: "13-10-2026",
      typeLabel: "Prescription",
      fileResourceId: "file-2",
    });
    expect(records[1]).toMatchObject({
      patientName: "Mina K",
      uic: "R2E9",
      typeLabel: "Lab test",
      programme: "NCD",
      uploadedBy: "Nurse",
      fileResourceId: "file-1",
      eventUid: "eventOlder",
      dataElementUid: "elementOlder",
    });
    expect(records[1].notes).toBeUndefined();
  });

  test("filters patient, type, and dates together", () => {
    expect(patientOptions(records).map((option) => option.label)).toEqual(["L G - K1", "Mina K - R2E9"]);
    const filters = { patient: "K1", type: "Prescription", from: "2026-10-01", to: "2026-10-31" };
    expect(countActiveFilters(filters)).toBe(4);
    expect(countActiveFilters({ patient: ALL_PATIENTS, type: ALL_TYPES, from: "", to: "" })).toBe(0);
    expect(filterRecords(records, filters, "newer").map((record) => record.uic)).toEqual(["K1"]);
    expect(filterRecords(records, { ...filters, patient: ALL_PATIENTS }, "")).toHaveLength(1);
    expect(isInvertedRange({ from: "2026-10-20", to: "2026-10-01" })).toBe(true);
    expect(filterRecords(records, { ...filters, from: "2026-10-20", to: "2026-10-01" }, "")).toEqual([]);
  });

  test("uses the current program name from metadata", () => {
    const metadata = {
      data: {
        programs: [
          { id: "other", displayName: "Other programme" },
          { id: "current", displayName: "National T1D Screening" },
        ],
      },
    };
    expect(programNameFromMetadata(metadata, "current")).toBe("National T1D Screening");
  });

  test("loads record types from the patient dashboard document type options", () => {
    const metadata = {
      data: {
        programs: [{
          programStages: [{
            description: "Patient Dashboard",
            programStageDataElements: [{
              dataElement: {
                displayName: "Document Type",
                optionSet: {
                  options: [
                    { code: "LAB", displayName: "Lab test", sortOrder: 2 },
                    { code: "RX", displayName: "Prescription", sortOrder: 1 },
                  ],
                },
              },
            }],
          }],
        }],
      },
    };
    const options = documentTypeOptionsFromMetadata(metadata);
    expect(options.map((option) => option.label)).toEqual(["Prescription", "Lab test"]);
    const filters = { patient: ALL_PATIENTS, type: "LAB", from: "", to: "" };
    expect(filterRecords(records, filters, "", options).map((record) => record.uic)).toEqual(["R2E9"]);
  });
});
