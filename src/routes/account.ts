import { Router, Request, Response } from "express";
import { z } from "zod";
import { db } from "../lib/db";
import { getUserId } from "../middleware/auth";

const router = Router();

/**
 * DELETE /account/data — Delete all user data (GDPR-style right to erasure).
 * Cascading deletes remove conversations, analyses, and pattern history.
 */
router.delete("/data", async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);

    // Delete pattern history (not cascade-linked to User)
    await db.patternHistory.deleteMany({ where: { userId } });

    // Delete user — cascades to conversations → analyses
    await db.user.delete({ where: { id: userId } });

    res.json({ deleted: true, message: "All account data has been permanently deleted." });
  } catch (err) {
    console.error("Delete account data error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * PUT /account/settings — Update account settings.
 * Currently supports email update only; extend as needed.
 */
router.put("/settings", async (req: Request, res: Response) => {
  try {
    const userId = getUserId(req);
    const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Valid email is required", details: parsed.error.flatten() });
      return;
    }
    const { email } = parsed.data;

    // Check if email is already taken by another user
    const existing = await db.user.findUnique({ where: { email } });
    if (existing && existing.id !== userId) {
      res.status(409).json({ error: "Email already in use" });
      return;
    }

    const updated = await db.user.update({
      where: { id: userId },
      data: { email },
      select: { id: true, email: true, updatedAt: true },
    });

    res.json(updated);
  } catch (err) {
    console.error("Update settings error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
