import * as FaSolid from "@fortawesome/free-solid-svg-icons";

function iconFromName(name) {
  if (typeof name !== "string" || !name) return undefined;
  if (FaSolid[name] && FaSolid[name].icon) return FaSolid[name];
  const parts = name.replace(/^fa[-_\s]?/i, "").split(/[-_\s]+/).filter(Boolean);
  const camel = "fa" + parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("");
  if (FaSolid[camel] && FaSolid[camel].icon) return FaSolid[camel];
  return undefined;
}

/** Resolves a DataStore icon name through the local map, then the solid icon set. */
export function resolveMenuIcons(map) {
  return new Proxy(map, {
    get(target, prop) {
      if (Object.prototype.hasOwnProperty.call(target, prop) && target[prop]) {
        return target[prop];
      }
      return iconFromName(prop);
    },
  });
}
