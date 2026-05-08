import type { ChatMessage } from "../../types";

/**
 * WhatsApp export format:
 * [1/15/24, 3:42:15 PM] John: Hey there
 * or: 1/15/24, 3:42 PM - John: Hey there
 * or: [16.10.2025, 20:06:26] John: Hey there (European format)
 */
const WHATSAPP_RE =
  /^\[?(\d{1,2}[/.]\d{1,2}[/.]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)\]?\s*[-–]?\s*(.+?):\s(.+)$/;

/**
 * Generic "Name: message" format (e.g., iMessage exports, manual pastes)
 */
const GENERIC_RE = /^([A-Za-z][A-Za-z0-9 _.'-]{0,30}):\s(.+)$/;

type Format = "whatsapp" | "generic" | "raw";

/** Detect the dominant format by sampling the first non-empty lines */
function detectFormat(lines: string[]): Format {
  let whatsappCount = 0;
  let genericCount = 0;
  const sample = lines.slice(0, 30);

  for (const line of sample) {
    if (WHATSAPP_RE.test(line)) whatsappCount++;
    else if (GENERIC_RE.test(line)) genericCount++;
  }

  // Require at least 3 matches or 40% of sample to declare a format
  const threshold = Math.max(3, sample.length * 0.4);
  if (whatsappCount >= threshold) return "whatsapp";
  if (genericCount >= threshold) return "generic";
  return "raw";
}

/**
 * Parses raw conversation text into structured ChatMessage[].
 * Handles multi-line messages by appending continuation lines to the previous message.
 */
export function parseChat(text: string): { messages: ChatMessage[]; speakers: string[] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const format = detectFormat(lines);

  if (format === "raw") {
    // Can't parse structure — treat entire text as one message from "Unknown"
    return {
      messages: [{ speaker: "Unknown", text }],
      speakers: ["Unknown"],
    };
  }

  const messages: ChatMessage[] = [];
  const speakerSet = new Set<string>();
  const regex = format === "whatsapp" ? WHATSAPP_RE : GENERIC_RE;

  for (const line of lines) {
    const match = line.match(regex);
    if (match) {
      if (format === "whatsapp") {
        const [, timestamp, speaker, msg] = match;
        speakerSet.add(speaker!);
        messages.push({ timestamp, speaker: speaker!, text: msg! });
      } else {
        const [, speaker, msg] = match;
        speakerSet.add(speaker!);
        messages.push({ speaker: speaker!, text: msg! });
      }
    } else if (messages.length > 0) {
      // Continuation line — append to previous message
      messages[messages.length - 1]!.text += "\n" + line;
    }
  }

  return { messages, speakers: Array.from(speakerSet) };
}
