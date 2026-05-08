import { SCORE_WEIGHTS, type ScoreBreakdown } from "../../types";

/** Clamp a value to [0, 100] */
function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Validates and normalizes score breakdown from LLM output.
 * Clamps each category to 0-100 and computes weighted overall score.
 *
 * Weights:
 *   Communication: 20%
 *   Respect: 25%
 *   Balance: 15%
 *   Conflict Resolution: 20%
 *   Emotional Safety: 20%
 */
export function validateAndWeighScores(raw: Record<string, number>): {
  scores: ScoreBreakdown;
  overallScore: number;
} {
  const scores: ScoreBreakdown = {
    communication: clamp(raw.communication ?? 50),
    respect: clamp(raw.respect ?? 50),
    balance: clamp(raw.balance ?? 50),
    conflictResolution: clamp(raw.conflictResolution ?? 50),
    emotionalSafety: clamp(raw.emotionalSafety ?? 50),
  };

  // Compute weighted overall score
  let overallScore = 0;
  for (const [key, weight] of Object.entries(SCORE_WEIGHTS)) {
    overallScore += scores[key as keyof ScoreBreakdown] * weight;
  }

  return { scores, overallScore: clamp(overallScore) };
}
