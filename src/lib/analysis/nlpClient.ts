import type { ChatMessage } from "../../types";

const NLP_URL = process.env.NLP_SERVICE_URL || "http://localhost:5000";
const NLP_TIMEOUT = 180000; // 180s for large conversations

export interface NlpPerMessage {
  index: number;
  speaker: string;
  vader: { neg: number; neu: number; pos: number; compound: number };
  emotions: { label: string; score: number }[];
  toxicity: { toxicity: number; severe_toxicity: number; insult: number; threat: number; identity_attack: number };
  linguistic: { pronoun_counts: { I: number; you: number; we: number }; is_question: boolean; sentence_count: number; avg_sentence_length: number };
  empath_top: { category: string; score: number }[];
  xlm_sentiment: { label: string; score: number };
}

export interface NlpPerSpeaker {
  message_count: number;
  avg_vader_compound: number;
  sentiment_arc: number[];
  dominant_emotions: { label: string; avg: number }[];
  max_toxicity: number;
  toxic_message_count: number;
  avg_sentence_length: number;
  question_ratio: number;
  pronoun_ratios: { I: number; you: number; we: number };
  top_empath: { category: string; avg: number }[];
  xlm_sentiment_distribution: { positive: number; negative: number; neutral: number };
}

export interface NlpAnalysisResult {
  per_message: NlpPerMessage[];
  per_speaker: Record<string, NlpPerSpeaker>;
  conversation_level: {
    sentiment_divergence: number;
    toxicity_asymmetry: number;
    emotional_reciprocity: number;
    we_language_ratio: number;
  };
}

export async function fetchNlpAnalysis(messages: ChatMessage[]): Promise<NlpAnalysisResult | null> {
  try {
    // Sample if too many messages - 500 evenly-spaced is representative
    let sampled = messages;
    if (messages.length > 500) {
      const step = Math.floor(messages.length / 500);
      sampled = messages.filter((_, i) => i % step === 0).slice(0, 500);
      console.log(`[NLP] Sampled ${sampled.length} of ${messages.length} messages`);
    }
    const resp = await fetch(`${NLP_URL}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: sampled.map(m => ({ speaker: m.speaker, text: m.text, timestamp: m.timestamp })) }),
      signal: AbortSignal.timeout(NLP_TIMEOUT),
    });
    if (!resp.ok) {
      console.warn(`[NLP] Service returned ${resp.status}`);
      return null;
    }
    return await resp.json() as NlpAnalysisResult;
  } catch (err) {
    console.warn("[NLP] Service unavailable, using basic metrics only", err);
    return null;
  }
}
