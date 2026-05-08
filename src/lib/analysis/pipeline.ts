import type { AnalysisResult, ChatMessage, Pass1Result, Pass2Result, Pass3Result } from "../../types";
import { chunkMessages, chunkToText } from "./chunker";
import { validateAndWeighScores } from "./scoring";
import { detectCrossConversationPatterns } from "./patterns";
import { computeMetrics, metricsToPromptContext, nlpToPromptContext } from "./metrics";
import { fetchNlpAnalysis } from "./nlpClient";
import {
  SYSTEM_PROMPT,
  pass1Prompt,
  pass2Prompt,
  pass3Prompt,
  ANALYSIS_DISCLAIMER,
  CRISIS_RESOURCES,
} from "./prompts";

const MODEL = "gpt-4o";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Calls OpenAI chat completions API using raw fetch.
 * Retries on 429 rate limit errors with exponential backoff.
 */
async function callLLM<T>(messages: { role: string; content: string }[]): Promise<T> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured");

  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        temperature: 0.3,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (response.status === 429) {
      const wait = Math.pow(2, attempt) * 15000; // 15s, 30s, 60s
      console.log(`[LLM] Rate limited, waiting ${wait / 1000}s before retry...`);
      await delay(wait);
      continue;
    }

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`OpenAI API error ${response.status}: ${errorBody}`);
    }

    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty response from OpenAI");

    try {
      return JSON.parse(content) as T;
    } catch {
      throw new Error(`Failed to parse LLM response as JSON: ${content.slice(0, 200)}`);
    }
  }
  throw new Error("OpenAI rate limit: max retries exceeded");
}

/**
 * Pass 1: Analyze each chunk independently for tone, behaviors, bids, repairs, flooding.
 * Processes chunks sequentially to respect OpenAI rate limits.
 * Limits to first 10 chunks for very large conversations.
 */
async function runPass1(chunks: ChatMessage[][], metricsContext: string): Promise<Pass1Result[]> {
  const maxChunks = Math.min(chunks.length, 10);
  const results: Pass1Result[] = [];
  for (let i = 0; i < maxChunks; i++) {
    if (i > 0) await delay(12000); // Wait 12s between chunks to respect 30K TPM limit
    const text = chunkToText(chunks[i]);
    const result = await callLLM<Pass1Result>([
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: pass1Prompt(text, i, metricsContext) },
    ]);
    results.push(result);
  }
  return results;
}

/**
 * Pass 2: Synthesize all chunk results into overall assessment with scores.
 * Also incorporates cross-conversation pattern history.
 */
async function runPass2(
  pass1Results: Pass1Result[],
  userId: string,
  metricsContext: string
): Promise<Pass2Result> {
  // Get cross-conversation patterns for context (empty result for first analysis)
  const rawResult = await callLLM<{
    scores: Record<string, number>;
    unhealthyFlags: Pass2Result["unhealthyFlags"];
    positiveFlags: Pass2Result["positiveFlags"];
    patterns: Pass2Result["patterns"];
    crisisDetected: boolean;
    positiveToNegativeRatio: number;
    communicationBalance: Pass2Result["communicationBalance"];
    attachmentIndicators: Pass2Result["attachmentIndicators"];
    nvcScore: number;
    conflictStyles: Pass2Result["conflictStyles"];
    demandWithdrawDynamic: string | null;
  }>([
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: pass2Prompt(
        JSON.stringify(pass1Results, null, 2),
        "No prior conversation history available.",
        metricsContext
      ),
    },
  ]);

  // Validate and apply weighted scoring
  const { scores, overallScore } = validateAndWeighScores(rawResult.scores);

  // Detect cross-conversation patterns and update history
  const crossPatterns = await detectCrossConversationPatterns(userId, {
    ...rawResult,
    scores,
    overallScore,
  });

  // If cross-conversation patterns show escalation, re-run with that context
  if (crossPatterns.escalating.length > 0 || crossPatterns.recurring.length > 0) {
    const enrichedResult = await callLLM<{
      scores: Record<string, number>;
      unhealthyFlags: Pass2Result["unhealthyFlags"];
      positiveFlags: Pass2Result["positiveFlags"];
      patterns: Pass2Result["patterns"];
      crisisDetected: boolean;
      positiveToNegativeRatio: number;
      communicationBalance: Pass2Result["communicationBalance"];
      attachmentIndicators: Pass2Result["attachmentIndicators"];
      nvcScore: number;
      conflictStyles: Pass2Result["conflictStyles"];
      demandWithdrawDynamic: string | null;
    }>([
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: pass2Prompt(
          JSON.stringify(pass1Results, null, 2),
          JSON.stringify(crossPatterns, null, 2),
          metricsContext
        ),
      },
    ]);

    const validated = validateAndWeighScores(enrichedResult.scores);
    return {
      ...enrichedResult,
      scores: validated.scores,
      overallScore: validated.overallScore,
    };
  }

  return { ...rawResult, scores, overallScore };
}

/**
 * Pass 3: Generate educational content, rewrites, cycle breakers, and safety paths.
 */
async function runPass3(pass2Result: Pass2Result): Promise<Pass3Result> {
  return await callLLM<Pass3Result>([
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: pass3Prompt(
        JSON.stringify(pass2Result, null, 2),
        pass2Result.crisisDetected
      ),
    },
  ]);
}

/**
 * Main pipeline orchestrator: runs all 3 passes sequentially.
 * computeMetrics → Pass 1 (per-chunk) → aggregate bids/repairs → Pass 2 (synthesis) → Pass 3 (education)
 */
export async function runAnalysisPipeline(
  messages: ChatMessage[],
  userId: string
): Promise<AnalysisResult> {
  // Step 1: Compute local metrics (no AI)
  const computedMetrics = computeMetrics(messages);

  // Step 1.5: Try NLP service for rich features (optional — falls back gracefully)
  const nlpResult = await fetchNlpAnalysis(messages);
  if (nlpResult) {
    computedMetrics.nlpFeatures = nlpResult;
    console.log(`[NLP] Received analysis for ${Object.keys(nlpResult.per_speaker).length} speakers`);
  }

  const metricsContext = metricsToPromptContext(computedMetrics) +
    (nlpResult ? nlpToPromptContext(nlpResult) : '');

  // Step 2: Chunk the conversation
  const chunks = chunkMessages(messages);

  // Step 3: Pass 1 — analyze each chunk
  const pass1Results = await runPass1(chunks, metricsContext);

  // Step 4: Aggregate emotional bids and repair attempts from all chunks
  const bidCounts = { toward: 0, away: 0, against: 0 };
  let repairTotal = 0, repairSuccessful = 0;
  for (const p1 of pass1Results) {
    for (const bid of p1.emotionalBids ?? []) {
      bidCounts[bid.type] = (bidCounts[bid.type] ?? 0) + 1;
    }
    for (const repair of p1.repairAttempts ?? []) {
      repairTotal++;
      if (repair.successful) repairSuccessful++;
    }
  }

  // Step 5: Pass 2 — synthesize into scored assessment
  const pass2Result = await runPass2(pass1Results, userId, metricsContext);

  // Step 6: Pass 3 — generate educational content
  const pass3Result = await runPass3(pass2Result);

  return {
    overallScore: pass2Result.overallScore,
    scoreBreakdown: pass2Result.scores,
    unhealthyFlags: pass2Result.unhealthyFlags,
    positiveFlags: pass2Result.positiveFlags,
    patterns: pass2Result.patterns,
    suggestions: pass3Result.suggestions,
    educationalNotes: pass3Result.educationalNotes,
    disclaimer: ANALYSIS_DISCLAIMER,
    crisisResources: pass2Result.crisisDetected ? CRISIS_RESOURCES : null,
    // New fields
    positiveToNegativeRatio: pass2Result.positiveToNegativeRatio,
    communicationBalance: pass2Result.communicationBalance,
    attachmentIndicators: pass2Result.attachmentIndicators,
    nvcScore: pass2Result.nvcScore,
    conflictStyles: pass2Result.conflictStyles,
    demandWithdrawDynamic: pass2Result.demandWithdrawDynamic,
    emotionalBids: bidCounts,
    repairAttempts: { total: repairTotal, successful: repairSuccessful, failed: repairTotal - repairSuccessful },
    rewrites: pass3Result.rewrites ?? [],
    cycleBreakers: pass3Result.cycleBreakers ?? [],
    culturalNotes: pass3Result.culturalNotes ?? [],
    strengthsSummary: pass3Result.strengthsSummary ?? "",
    safetyPath: pass3Result.safetyPath,
    computedMetrics,
    modelUsed: MODEL,
  };
}
