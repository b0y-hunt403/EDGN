import { HttpException, HttpStatus, Injectable, NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Sliding-window rate limiter protecting auth, public registration, and verification endpoints.
 */
@Injectable()
export class RateLimitMiddleware implements NestMiddleware {
  private readonly buckets = new Map<string, Bucket>();

  use(req: Request, res: Response, next: NextFunction): void {
    const path = req.originalUrl || req.url;
    const method = req.method.toUpperCase();

    let limit = 240;
    let windowMs = 60_000;

    if (path.startsWith("/api/v1/auth/login") && method === "POST") {
      limit = 20;
      windowMs = 60_000;
    } else if (path.startsWith("/api/v1/auth/forgot-password") && method === "POST") {
      limit = 10;
      windowMs = 60_000;
    } else if (path.startsWith("/api/v1/institutions") && method === "POST") {
      limit = 15;
      windowMs = 60_000;
    } else if (path.startsWith("/api/v1/public/verification")) {
      limit = 60;
      windowMs = 60_000;
    }

    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${clientIp}:${method}:${path.split("?")[0]}`;
    const now = Date.now();

    if (this.buckets.size > 5000) {
      for (const [k, b] of this.buckets.entries()) {
        if (b.resetAt <= now) this.buckets.delete(k);
      }
    }

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      res.setHeader("X-RateLimit-Limit", String(limit));
      res.setHeader("X-RateLimit-Remaining", String(limit - 1));
      next();
      return;
    }

    existing.count += 1;
    res.setHeader("X-RateLimit-Limit", String(limit));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, limit - existing.count)));

    if (existing.count > limit) {
      res.setHeader("Retry-After", String(Math.ceil((existing.resetAt - now) / 1000)));
      throw new HttpException(
        {
          code: "RATE_LIMITED",
          title: "Too many requests",
          detail: "Rate limit exceeded. Wait briefly before retrying.",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    next();
  }
}
