import type { ChatMessage, ComputedMetrics } from "../../types";

const EMOJI_RE = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{200D}\u{20E3}]/gu;
const WE_RE = /\b(we|us|our|ours|ourselves)\b/gi;
const I_RE = /\b(i|me|my|mine|myself)\b/gi;
const YOU_RE = /\b(you|your|yours|yourself|yourselves)\b/gi;

/** Gap in seconds that defines a new conversation initiation */
const INITIATION_GAP_S = 30 * 60; // 30 minutes

export function computeMetrics(messages: ChatMessage[]): ComputedMetrics {
  const messageCount: Record<string, number> = {};
  const totalLength: Record<string, number> = {};
  const responseTimes: Record<string, number[]> = {};
  const initiationCount: Record<string, number> = {};
  const pronouns: Record<string, { we: number; i: number; you: number }> = {};
  const questionCount: Record<string, number> = {};
  const emojiCount: Record<string, number> = {};

  for (let idx = 0; idx < messages.length; idx++) {
    const msg = messages[idx];
    const s = msg.speaker;

    // Init buckets
    messageCount[s] = (messageCount[s] ?? 0) + 1;
    totalLength[s] = (totalLength[s] ?? 0) + msg.text.length;
    if (!pronouns[s]) pronouns[s] = { we: 0, i: 0, you: 0 };
    questionCount[s] = (questionCount[s] ?? 0) + (msg.text.includes("?") ? 1 : 0);
    emojiCount[s] = (emojiCount[s] ?? 0) + (msg.text.match(EMOJI_RE)?.length ?? 0);

    // Pronouns
    pronouns[s].we += msg.text.match(WE_RE)?.length ?? 0;
    pronouns[s].i += msg.text.match(I_RE)?.length ?? 0;
    pronouns[s].you += msg.text.match(YOU_RE)?.length ?? 0;

    // Response times and initiations (require timestamps)
    if (idx > 0 && msg.timestamp && messages[idx - 1].timestamp) {
      const prev = messages[idx - 1];
      const gap = (new Date(msg.timestamp).getTime() - new Date(prev.timestamp!).getTime()) / 1000;

      if (gap > INITIATION_GAP_S) {
        initiationCount[s] = (initiationCount[s] ?? 0) + 1;
      } else if (prev.speaker !== s && gap > 0) {
        if (!responseTimes[s]) responseTimes[s] = [];
        responseTimes[s].push(gap);
      }
    } else if (idx === 0) {
      initiationCount[s] = (initiationCount[s] ?? 0) + 1;
    }
  }

  const avgLength: Record<string, number> = {};
  for (const s of Object.keys(messageCount)) {
    avgLength[s] = Math.round(totalLength[s] / messageCount[s]);
  }

  const responseTimePatterns = Object.entries(responseTimes).map(([speaker, times]) => ({
    speaker,
    avgSeconds: Math.round(times.reduce((a, b) => a + b, 0) / times.length),
  }));

  return {
    messageCountPerSpeaker: messageCount,
    avgMessageLengthPerSpeaker: avgLength,
    responseTimePatterns,
    initiationCountPerSpeaker: initiationCount,
    pronounCounts: pronouns,
    questionFrequencyPerSpeaker: questionCount,
    emojiCountPerSpeaker: emojiCount,
  };
}

export function metricsToPromptContext(metrics: ComputedMetrics): string {
  const lines: string[] = [];

  const speakers = Object.keys(metrics.messageCountPerSpeaker);
  lines.push("Message counts: " + speakers.map((s) => `${s} sent ${metrics.messageCountPerSpeaker[s]} messages`).join(", "));
  lines.push("Avg length: " + speakers.map((s) => `${s}: ${metrics.avgMessageLengthPerSpeaker[s]} chars`).join(", "));

  if (metrics.responseTimePatterns.length > 0) {
    lines.push("Avg response time: " + metrics.responseTimePatterns.map((r) => `${r.speaker}: ${r.avgSeconds}s`).join(", "));
  }

  lines.push("Initiations: " + speakers.map((s) => `${s}: ${metrics.initiationCountPerSpeaker[s] ?? 0}`).join(", "));

  const pLines = speakers.map((s) => {
    const p = metrics.pronounCounts[s];
    return p ? `${s}: ${p.we} 'we', ${p.i} 'I', ${p.you} 'you'` : null;
  }).filter(Boolean);
  if (pLines.length) lines.push("Pronouns - " + pLines.join(" | "));

  lines.push("Questions: " + speakers.map((s) => `${s} asked ${metrics.questionFrequencyPerSpeaker[s] ?? 0}`).join(", "));
  lines.push("Emojis: " + speakers.map((s) => `${s}: ${metrics.emojiCountPerSpeaker[s] ?? 0}`).join(", "));

  return lines.join("\n");
}

export function nlpToPromptContext(nlp: any): string {
  const lines: string[] = ["\n=== NLP Analysis ==="];

  // Per-speaker sentiment
  for (const [speaker, data] of Object.entries(nlp.per_speaker || {})) {
    const d = data as any;
    lines.push(`\n${speaker}:`);
    lines.push(`  Sentiment: avg compound=${d.avg_vader_compound?.toFixed(2)}, trend: ${describeTrend(d.sentiment_arc)}`);
    if (d.dominant_emotions?.length) {
      lines.push(`  Dominant emotions: ${d.dominant_emotions.map((e: any) => `${e.label}(${e.avg.toFixed(2)})`).join(', ')}`);
    }
    lines.push(`  Toxicity: max=${d.max_toxicity?.toFixed(2)}, flagged messages=${d.toxic_message_count}`);
    lines.push(`  Linguistic: avg ${d.avg_sentence_length?.toFixed(1)} words/sentence, ${(d.question_ratio * 100)?.toFixed(0)}% questions`);
    if (d.pronoun_ratios) {
      lines.push(`  Pronouns (POS-based): I=${(d.pronoun_ratios.I * 100)?.toFixed(0)}% you=${(d.pronoun_ratios.you * 100)?.toFixed(0)}% we=${(d.pronoun_ratios.we * 100)?.toFixed(0)}%`);
    }
    if (d.top_empath?.length) {
      lines.push(`  Themes: ${d.top_empath.map((e: any) => e.category).join(', ')}`);
    }
    if (d.xlm_sentiment_distribution) {
      const dist = d.xlm_sentiment_distribution;
      lines.push(`  Multilingual sentiment: positive=${(dist.positive * 100)?.toFixed(0)}% negative=${(dist.negative * 100)?.toFixed(0)}% neutral=${(dist.neutral * 100)?.toFixed(0)}%`);
    }
  }

  // Conversation level
  const cl = nlp.conversation_level;
  if (cl) {
    lines.push(`\nConversation-level:`);
    lines.push(`  Sentiment divergence: ${cl.sentiment_divergence?.toFixed(2)} (${cl.sentiment_divergence > 0.3 ? 'significant mismatch' : 'aligned'})`);
    lines.push(`  Emotional reciprocity: ${cl.emotional_reciprocity?.toFixed(2)} (${cl.emotional_reciprocity > 0.6 ? 'high' : cl.emotional_reciprocity > 0.3 ? 'moderate' : 'low'})`);
    lines.push(`  We-language ratio: ${cl.we_language_ratio?.toFixed(2)} (${cl.we_language_ratio > 0.2 ? 'collaborative' : 'individualistic'})`);
  }

  return lines.join('\n');
}

function describeTrend(arc: number[] | undefined): string {
  if (!arc || arc.length < 2) return 'insufficient data';
  const first = arc.slice(0, Math.ceil(arc.length / 2));
  const second = arc.slice(Math.ceil(arc.length / 2));
  const avgFirst = first.reduce((a, b) => a + b, 0) / first.length;
  const avgSecond = second.reduce((a, b) => a + b, 0) / second.length;
  const diff = avgSecond - avgFirst;
  if (diff > 0.15) return 'improving';
  if (diff < -0.15) return 'declining';
  return 'stable';
}
