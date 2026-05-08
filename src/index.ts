import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";

import authRoutes from "./routes/auth";
import conversationRoutes from "./routes/conversations";
import dashboardRoutes from "./routes/dashboard";
import accountRoutes from "./routes/account";
import { authMiddleware } from "./middleware/auth";
import { db } from "./lib/db";
import bcrypt from "bcryptjs";
import { Request, Response, NextFunction } from "express";

const app = express();
const PORT = parseInt(process.env.PORT ?? "3001", 10);

// Dev-mode auth bypass: auto-creates a test user and attaches userId to request
async function devAuthBypass(req: Request, res: Response, next: NextFunction) {
  if (process.env.SKIP_AUTH === "true" && !req.headers.authorization) {
    let user = await db.user.findUnique({ where: { email: "dev@test.com" } });
    if (!user) {
      user = await db.user.create({ data: { email: "dev@test.com", passwordHash: await bcrypt.hash("devdev", 12) } });
      console.log("[DEV] Created test user:", user.id);
    }
    (req as Request & { userId: string }).userId = user.id;
    return next();
  }
  return authMiddleware(req, res, next);
}

// Security and parsing middleware
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:3000' }));
app.use(express.json({ limit: "20mb" })); // Conversations can be large

// Health check (unauthenticated)
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Public routes
app.use("/auth", authRoutes);

// Protected routes — all require valid JWT (dev bypass skips JWT when SKIP_AUTH=true)
app.use("/conversations", devAuthBypass, conversationRoutes);
app.use("/dashboard", devAuthBypass, dashboardRoutes);
app.use("/account", devAuthBypass, accountRoutes);

// Global error handler
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error("Unhandled error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
);

app.listen(PORT, () => {
  console.log(`Relationship Health Analyzer API running on port ${PORT}`);
});

export default app;
