import { db } from "../db";
import type { Pass2Result } from "../../types";

/**
 * Detects patterns across a user's conversation history.
 * Compares current analysis flags against stored PatternHistory
 * to identify recurring or escalating behaviors.
 */
export async function detectCrossConversationPatterns(
  userId: string,
  currentResult: Pass2Result
): Promise<{ trending: string[]; recurring: string[]; escalating: string[] }> {
  // Fetch recent pattern history (last 30 days)
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const history = await db.patternHistory.findMany({
    where: { userId, recordedAt: { gte: thirtyDaysAgo } },
    orderBy: { recordedAt: "desc" },
  });

  const trending: string[] = [];
  const recurring: string[] = [];
  const escalating: string[] = [];

  // Count occurrences of each pattern category in history
  const categoryCounts = new Map<string, { count: number; scores: number[] }>();
  for (const record of history) {
    const existing = categoryCounts.get(record.category) ?? { count: 0, scores: [] };
    existing.count++;
    existing.scores.push(record.score);
    categoryCounts.set(record.category, existing);
  }

  // Check current unhealthy flags against history
  for (const flag of currentResult.unhealthyFlags) {
    const hist = categoryCounts.get(flag.pattern);
    if (!hist) {
      trending.push(flag.pattern); // New pattern
      continue;
    }
    if (hist.count >= 3) {
      recurring.push(flag.pattern); // Seen 3+ times in 30 days
    }
    // Check if severity is increasing (scores trending upward)
    const severityNum = { low: 1, medium: 2, high: 3, severe: 4 }[flag.severity as string] ?? 1;
    const avgHistorical = hist.scores.reduce((a, b) => a + b, 0) / hist.scores.length;
    if (severityNum > avgHistorical) {
      escalating.push(flag.pattern);
    }
  }

  // Store current patterns for future cross-conversation detection
  const records = currentResult.unhealthyFlags.map((flag) => ({
    userId,
    category: flag.pattern,
    score: { low: 1, medium: 2, high: 3, severe: 4 }[flag.severity as string] ?? 1,
    metadata: { evidence: flag.evidence },
  }));

  if (records.length > 0) {
    await db.patternHistory.createMany({ data: records });
  }

  return { trending, recurring, escalating };
}
