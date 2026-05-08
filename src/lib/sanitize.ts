/**
 * PII stripping module.
 * Replaces identifiable information before sending conversation text to the LLM.
 * Speaker names are mapped to "Person A", "Person B", etc.
 */

// Matches common phone formats: (555) 123-4567, 555-123-4567, +1 555 123 4567, etc.
const PHONE_RE = /(\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g;

// Matches email addresses
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

// Matches US SSN patterns: 123-45-6789
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;

// Matches common address patterns (street numbers followed by street names)
const ADDRESS_RE = /\b\d{1,5}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+(?:St|Street|Ave|Avenue|Blvd|Boulevard|Dr|Drive|Ln|Lane|Rd|Road|Ct|Court|Way|Pl|Place)\b/g;

const LABELS = ["Person A", "Person B", "Person C", "Person D", "Person E"];

/**
 * Strips PII from conversation text.
 * - Replaces detected speaker names with Person A/B/C labels
 * - Removes phone numbers, emails, SSNs, and addresses
 * Returns { sanitized, nameMap } so we can reverse-map labels if needed.
 */
export function sanitize(
  text: string,
  speakerNames: string[]
): { sanitized: string; nameMap: Map<string, string> } {
  const nameMap = new Map<string, string>();
  let result = text;

  // Map each unique speaker name to a Person label
  speakerNames.forEach((name, i) => {
    const label = LABELS[i] ?? `Person ${i + 1}`;
    nameMap.set(name, label);
    // Replace all occurrences of the speaker name (case-insensitive, word boundary)
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(`\\b${escaped}\\b`, "gi"), label);
  });

  // Strip remaining PII patterns
  result = result
    .replace(SSN_RE, "[SSN REMOVED]")
    .replace(EMAIL_RE, "[EMAIL REMOVED]")
    .replace(PHONE_RE, "[PHONE REMOVED]")
    .replace(ADDRESS_RE, "[ADDRESS REMOVED]");

  return { sanitized: result, nameMap };
}
