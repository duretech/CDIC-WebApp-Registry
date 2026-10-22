import React, { createContext, useContext } from "react";
import FormHelperText from "@material-ui/core/FormHelperText";
import {
  getCoreClassification,
  getCoreHelpText,
  isValueUnfilled,
} from "./coreVariableValidation";

export const CoreHintContext = createContext(false);

function isGridElement(node) {
  const type = node?.type;
  return (
    type?.muiName === "Grid" ||
    type?.displayName === "Grid" ||
    node?.props?.item !== undefined ||
    node?.props?.xs !== undefined
  );
}

function appendCoreHint(node, hint, visible) {
  if (!React.isValidElement(node)) return node;
  if (node.type === React.Fragment) {
    const children = React.Children.toArray(node.props.children).map((child) =>
      appendCoreHint(child, hint, visible)
    );
    return React.cloneElement(node, node.props, children);
  }
  const isPlainDiv = node.type === "div";
  if (!isGridElement(node) && !isPlainDiv) return node;
  const children = React.Children.toArray(node.props.children);
  if (
    children.some(
      (child) =>
        React.isValidElement(child) &&
        String(child.props?.className || "").includes("core-field-hint")
    )
  ) {
    return node;
  }
  const className = [node.props.className, "core-field-hint-item"]
    .filter(Boolean)
    .join(" ");
  const hintElement = (
    <FormHelperText
      key="core-field-hint"
      error
      className="core-field-hint"
      style={{ display: visible ? "block" : "none" }}
    >
      {hint}
    </FormHelperText>
  );
  const last = children[children.length - 1];
  if (isPlainDiv) {
    return React.cloneElement(node, node.props, [...children, hintElement]);
  }
  if (React.isValidElement(last) && last.type === "div") {
    const lastChildren = React.Children.toArray(last.props.children);
    return React.cloneElement(node, { className }, [
      ...children.slice(0, -1),
      React.cloneElement(last, last.props, [...lastChildren, hintElement]),
    ]);
  }
  const style = {
    ...(node.props.style || {}),
    flexWrap: "wrap",
  };
  return React.cloneElement(node, { className, style }, [
    ...children,
    hintElement,
  ]);
}

export function FieldStructure({
  fieldStructure,
  fieldData,
  values,
  dataElementGroup,
}) {
  const showHints = useContext(CoreHintContext);
  if (fieldStructure == null) return <> </>;
  if (!showHints || !React.isValidElement(fieldStructure)) return fieldStructure;
  const attributeValues =
    fieldData?.trackedEntityAttribute?.attributeValues ||
    fieldData?.dataElement?.attributeValues ||
    [];
  const fieldId =
    fieldData?.trackedEntityAttribute?.id || fieldData?.dataElement?.id;
  const hint = getCoreHelpText(getCoreClassification(attributeValues));
  if (!hint) return fieldStructure;
  const unfilled = isValueUnfilled(
    values?.[fieldId],
    fieldId,
    values,
    dataElementGroup,
    fieldData
  );
  return appendCoreHint(fieldStructure, hint, unfilled);
}
