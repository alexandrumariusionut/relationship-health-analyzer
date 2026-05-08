import { Router, Request, Response } from "express";
import { db } from "../lib/db";
import { getUserId } from "../middleware/auth";

const router = Router();

/** GET /dashboard/scores — Aggregate scores across user's analyses */
router.get("/scores", async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);

    // Fetch all analyses for this user's conversations, most recent first
    const analyses = await db.analysis.findMany({
      where: { conversation: { userId } },
      orderBy: { createdAt: "desc" },
      take: 50, // Cap to last 50 analyses for performance
      select: {
        overallScore: true,
        scoreBreakdown: true,
        createdAt: true,
      },
    });

    if (analyses.length === 0) {
      res.json({ averageScore: null, trend: [], breakdown: null });
      return;
    }

    // Compute average overall score
    const averageScore =
      analyses.reduce((sum, a) => sum + a.overallScore, 0) / analyses.length;

    // Build trend data (score over time)
    const trend = analyses.map((a) => ({
      score: a.overallScore,
      date: a.createdAt,
    }));

    // Average each breakdown category
    const breakdownSums: Record<string, number> = {};
    for (const a of analyses) {
      const bd = a.scoreBreakdown as Record<string, number>;
      for (const [key, val] of Object.entries(bd)) {
        breakdownSums[key] = (breakdownSums[key] ?? 0) + val;
      }
    }
    const breakdown: Record<string, number> = {};
    for (const [key, sum] of Object.entries(breakdownSums)) {
      breakdown[key] = Math.round(sum / analyses.length);
    }

    res.json({ averageScore: Math.round(averageScore), trend, breakdown });
  } catch (err) {
    console.error("Dashboard scores error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** GET /dashboard/patterns — Show recurring patterns across conversations */
router.get("/patterns", async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);

    // Fetch pattern history for this user
    const patterns = await db.patternHistory.findMany({
      where: { userId },
      orderBy: { recordedAt: "desc" },
      take: 100,
    });

    // Group by category and compute frequency + average severity
    const grouped = new Map<string, { count: number; totalScore: number; lastSeen: Date }>();
    for (const p of patterns) {
      const existing = grouped.get(p.category) ?? {
        count: 0,
        totalScore: 0,
        lastSeen: p.recordedAt,
      };
      existing.count++;
      existing.totalScore += p.score;
      if (p.recordedAt > existing.lastSeen) existing.lastSeen = p.recordedAt;
      grouped.set(p.category, existing);
    }

    const summary = Array.from(grouped.entries())
      .map(([category, data]) => ({
        category,
        occurrences: data.count,
        averageSeverity: Math.round((data.totalScore / data.count) * 10) / 10,
        lastSeen: data.lastSeen,
      }))
      .sort((a, b) => b.occurrences - a.occurrences);

    res.json({ patterns: summary });
  } catch (err) {
    console.error("Dashboard patterns error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
