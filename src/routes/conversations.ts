import { Router, Request, Response } from "express";
import { db } from "../lib/db";
import { encrypt, decrypt } from "../lib/encryption";
import { sanitize } from "../lib/sanitize";
import { parseChat } from "../lib/analysis/parser";
import { runAnalysisPipeline } from "../lib/analysis/pipeline";
import { getUserId } from "../middleware/auth";
import { analysisRateLimit, uploadRateLimit } from "../middleware/rateLimit";
import { CreateConversationSchema } from "../types";

const router = Router();

/** Extract a single string param (Express v5 params can be string | string[]) */
function paramStr(val: string | string[] | undefined): string {
  return Array.isArray(val) ? val[0]! : val ?? "";
}

/** POST /conversations — Upload a new conversation (encrypted at rest) */
router.post("/", uploadRateLimit, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const parsed = CreateConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
      return;
    }

    const { title, text, autoDeleteHours } = parsed.data;

    // Encrypt conversation text before storage
    const encryptedText = encrypt(text);
    const autoDeleteAt = autoDeleteHours
      ? new Date(Date.now() + autoDeleteHours * 60 * 60 * 1000)
      : null;

    const conversation = await db.conversation.create({
      data: { userId, title, encryptedText, autoDeleteAt },
    });

    res.status(201).json({
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.createdAt,
      autoDeleteAt: conversation.autoDeleteAt,
    });
  } catch (err) {
    console.error("Create conversation error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** GET /conversations — List user's conversations (without decrypted text) */
router.get("/", async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const conversations = await db.conversation.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        createdAt: true,
        autoDeleteAt: true,
        _count: { select: { analyses: true } },
      },
    });

    res.json({ conversations });
  } catch (err) {
    console.error("List conversations error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** GET /conversations/:id — Get a single conversation with decrypted text */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const id = paramStr(req.params.id);
    const conversation = await db.conversation.findFirst({
      where: { id, userId }, // Scoped to authenticated user
    });

    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }

    // Fetch latest analysis separately to avoid include type issues
    const latestAnalysis = await db.analysis.findFirst({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: "desc" },
    });

    res.json({
      id: conversation.id,
      title: conversation.title,
      text: decrypt(conversation.encryptedText),
      createdAt: conversation.createdAt,
      autoDeleteAt: conversation.autoDeleteAt,
      latestAnalysis: latestAnalysis ?? null,
    });
  } catch (err) {
    console.error("Get conversation error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** DELETE /conversations/:id — Delete a conversation and its analyses */
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const id = paramStr(req.params.id);

    // Verify ownership before deletion
    const conversation = await db.conversation.findFirst({
      where: { id, userId },
    });
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }

    await db.conversation.delete({ where: { id: conversation.id } });
    res.json({ deleted: true });
  } catch (err) {
    console.error("Delete conversation error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /conversations/:id/analyze — Run the 3-pass analysis pipeline.
 * Decrypts text, strips PII, parses chat format, then runs analysis.
 */
router.post("/:id/analyze", analysisRateLimit, async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const id = paramStr(req.params.id);
    const conversation = await db.conversation.findFirst({
      where: { id, userId },
    });

    if (!conversation) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }

    // Step 1: Decrypt stored conversation text
    const plaintext = decrypt(conversation.encryptedText);

    // Step 2: Parse into structured messages
    const { messages, speakers } = parseChat(plaintext);

    // Step 3: Strip PII before sending to LLM
    const sanitizedMessages = messages.map((msg) => {
      const { sanitized } = sanitize(msg.text, speakers);
      const speakerLabel = sanitize(msg.speaker, speakers).sanitized;
      return { ...msg, text: sanitized, speaker: speakerLabel };
    });

    // Step 4: Run the 3-pass analysis pipeline
    const result = await runAnalysisPipeline(sanitizedMessages, userId);

    // Step 5: Persist analysis results — spread into plain objects for Prisma JSON fields
    // Store new fields in scoreBreakdown JSON (Prisma Json type accepts any structure)
    const analysis = await db.analysis.create({
      data: {
        conversationId: conversation.id,
        overallScore: result.overallScore,
        scoreBreakdown: {
          ...result.scoreBreakdown,
          positiveToNegativeRatio: result.positiveToNegativeRatio,
          communicationBalance: result.communicationBalance,
          attachmentIndicators: result.attachmentIndicators,
          nvcScore: result.nvcScore,
          conflictStyles: result.conflictStyles,
          demandWithdrawDynamic: result.demandWithdrawDynamic,
          emotionalBids: result.emotionalBids,
          repairAttempts: result.repairAttempts,
          computedMetrics: JSON.parse(JSON.stringify(result.computedMetrics)),
        },
        unhealthyFlags: result.unhealthyFlags.map((f) => ({ ...f })),
        positiveFlags: result.positiveFlags.map((f) => ({ ...f })),
        patterns: result.patterns.map((p) => ({ ...p })),
        suggestions: result.suggestions.map((s) => ({ ...s })),
        educationalNotes: result.educationalNotes.map((n) => ({ ...n })),
        modelUsed: result.modelUsed,
      },
    });

    // Always include the mandatory disclaimer and all new analysis fields
    res.json({
      analysisId: analysis.id,
      ...result,
    });
  } catch (err) {
    console.error("Analysis error:", err);
    res.status(500).json({ error: "Analysis failed. Please try again." });
  }
});

export default router;
