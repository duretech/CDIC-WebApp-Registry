import { APP_LOCALE } from "../../assets/data/config.js";

/**
 * Isolated RxNorm approximate-term search.
 * Swap this function for a backend-proxied URL if CORS is blocked in production.
 *
 * GET https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term={query}&maxEntries=20&option=1
 *
 * @typedef {Object} RxNormCandidate
 * @property {string} rxcui RxNorm concept ID (keep as string)
 * @property {string} [rxaui] RxNorm atom ID
 * @property {string} [score] Match quality score (string)
 * @property {string} [rank] Match tier (string; 1 = best)
 * @property {string} name Display name
 * @property {string} [source] Source vocabulary, e.g. RXNORM
 */

const RXNORM_APPROXIMATE_URL =
  "https://rxnav.nlm.nih.gov/REST/approximateTerm.json";

export function isRxNormSearchEnabled() {
  return APP_LOCALE === "PRODUCT";
}

function asCandidateArray(candidate) {
  if (!candidate) {
    return [];
  }
  return Array.isArray(candidate) ? candidate : [candidate];
}

/**
 * Normalize NLM JSON into a de-duplicated list (by rxcui).
 * Drops candidates with no name. Keeps API rank order.
 * @param {Object} data
 * @returns {RxNormCandidate[]}
 */
export function normalizeRxNormCandidates(data) {
  const raw =
    data && data.approximateGroup ? data.approximateGroup.candidate : null;
  const list = asCandidateArray(raw);
  const seen = new Set();
  const results = [];

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || !item.name || item.rxcui == null || item.rxcui === "") {
      continue;
    }
    const rxcui = String(item.rxcui);
    if (seen.has(rxcui)) {
      continue;
    }
    seen.add(rxcui);
    results.push({
      rxcui: rxcui,
      rxaui: item.rxaui != null ? String(item.rxaui) : undefined,
      score: item.score != null ? String(item.score) : undefined,
      rank: item.rank != null ? String(item.rank) : undefined,
      name: item.name,
      source: item.source,
    });
  }

  return results;
}

/**
 * @param {string} term
 * @param {AbortSignal} [signal]
 * @returns {Promise<RxNormCandidate[]>}
 */
export async function searchRxNorm(term, signal) {
  const url = `${RXNORM_APPROXIMATE_URL}?term=${encodeURIComponent(
    term
  )}&maxEntries=20&option=1`;

  const response = await fetch(url, {
    method: "GET",
    signal: signal,
  });

  if (!response.ok) {
    throw new Error(`RxNorm search failed (${response.status})`);
  }

  const data = await response.json();
  return normalizeRxNormCandidates(data);
}

/**
 * Map RxNorm candidates to react-select options, skipping names already in the local list.
 * @param {RxNormCandidate[]} candidates
 * @param {Set<string>} [localLabelsLower]
 */
export function mapRxNormToSelectOptions(candidates, localLabelsLower) {
  const exclude = localLabelsLower || new Set();
  return (candidates || [])
    .filter((item) => item.name && !exclude.has(item.name.toLowerCase()))
    .map((item) => ({
      value: item.name,
      label: item.name,
      type: "RxNorm",
      rxcui: item.rxcui,
      source: item.source,
      fromRxNorm: true,
    }));
}
