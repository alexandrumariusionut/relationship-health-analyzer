import { Request, Response, NextFunction } from "express";
import { getUserId } from "./auth";

interface RateBucket {
  count: number;
  resetAt: number;
}

/**
 * Simple in-memory rate limiter.
 * Tracks request counts per userId per named bucket.
 * Not suitable for multi-instance deployments — use Redis in production.
 */
const buckets = new Map<string, RateBucket>();

// Clean up expired entries every 5 minutes to prevent memory leaks
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 5 * 60 * 1000).unref(); // unref so it doesn't keep the process alive

function checkRate(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    // New window
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, resetAt: now + windowMs };
  }

  if (bucket.count >= maxRequests) {
    return { allowed: false, remaining: 0, resetAt: bucket.resetAt };
  }

  bucket.count++;
  return { allowed: true, remaining: maxRequests - bucket.count, resetAt: bucket.resetAt };
}

/** Rate limit: 10 analyses per hour per user */
export function analysisRateLimit(req: Request, res: Response, next: NextFunction): void {
  const userId = getUserId(req);
  const key = `analysis:${userId}`;
  const { allowed, remaining, resetAt } = checkRate(key, 10, 60 * 60 * 1000);

  res.setHeader("X-RateLimit-Remaining", remaining);
  res.setHeader("X-RateLimit-Reset", Math.ceil(resetAt / 1000));

  if (!allowed) {
    res.status(429).json({ error: "Rate limit exceeded. Max 10 analyses per hour." });
    return;
  }
  next();
}

/** Rate limit: 3 uploads per minute per user */
export function uploadRateLimit(req: Request, res: Response, next: NextFunction): void {
  const userId = getUserId(req);
  const key = `upload:${userId}`;
  const { allowed, remaining, resetAt } = checkRate(key, 3, 60 * 1000);

  res.setHeader("X-RateLimit-Remaining", remaining);
  res.setHeader("X-RateLimit-Reset", Math.ceil(resetAt / 1000));

  if (!allowed) {
    res.status(429).json({ error: "Rate limit exceeded. Max 3 uploads per minute." });
    return;
  }
  next();
}
