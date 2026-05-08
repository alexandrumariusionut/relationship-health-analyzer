import type { ChatMessage } from "../../types";

// Rough token estimate: ~4 chars per token for English text
const CHARS_PER_TOKEN = 4;
const TARGET_TOKENS = 3000;
const TARGET_CHARS = TARGET_TOKENS * CHARS_PER_TOKEN;

/**
 * Splits messages into chunks targeting ~3000 tokens each.
 * Never splits mid-message — each chunk contains complete messages only.
 * Returns arrays of ChatMessage groups.
 */
export function chunkMessages(messages: ChatMessage[]): ChatMessage[][] {
  if (messages.length === 0) return [];

  const chunks: ChatMessage[][] = [];
  let current: ChatMessage[] = [];
  let currentChars = 0;

  for (const msg of messages) {
    const msgChars = msg.text.length + (msg.speaker?.length ?? 0) + 2; // +2 for ": "

    // If adding this message would exceed target and we already have content, start new chunk
    if (currentChars + msgChars > TARGET_CHARS && current.length > 0) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }

    current.push(msg);
    currentChars += msgChars;
  }

  // Don't forget the last chunk
  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

/** Serialize a chunk of messages back to text for prompt inclusion */
export function chunkToText(messages: ChatMessage[]): string {
  return messages
    .map((m) => {
      const prefix = m.timestamp ? `[${m.timestamp}] ` : "";
      return `${prefix}${m.speaker}: ${m.text}`;
    })
    .join("\n");
}
