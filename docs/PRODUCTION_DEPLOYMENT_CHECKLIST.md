# MailPulse – Production Deployment & Hardening Checklist

> **Important:** Keep `SMTP_ENABLED=false` until dedicated outbound SMTP infrastructure (Postfix + OpenDKIM + SPF/DKIM/DMARC + reverse DNS + warm-up schedule) is provisioned and verified.

## 1. Environment & Secrets (NEVER commit `.env` files)
- [ ] Set `NODE_ENV=production`
- [ ] Set strong unique random values (`>= 32` bytes) for:
  - `JWT_ACCESS_SECRET`
  - `JWT_REFRESH_SECRET` *(currently MISSING in local dev `.env`)*
  - `TOKEN_HASH_SECRET`
  - `UNSUBSCRIBE_TOKEN_SECRET`
  - `TRACKING_TOKEN_SECRET`
  - `DELIVERY_EVENT_WEBHOOK_SECRET`
- [ ] Set `COOKIE_SECURE=true` (required over HTTPS; enforced when `COOKIE_SAME_SITE=none`)
- [ ] Set `FRONTEND_URL` to exact production HTTPS origin(s) (no wildcards)
- [ ] Configure `CORS` allow-list strictly matching `FRONTEND_URL`

## 2. Transactional Email (Resend — separate from bulk SMTP)
- [ ] Set `TRANSACTIONAL_EMAIL_PROVIDER=resend`
- [ ] Set `RESEND_API_KEY` *(currently MISSING in local dev `.env`)*
- [ ] Set verified sender `TRANSACTIONAL_EMAIL_FROM` *(currently MISSING in local dev `.env`)*
- [ ] Set HTTPS URLs: `EMAIL_VERIFICATION_URL`, `PASSWORD_RESET_URL`, `INVITATION_ACCEPT_URL`
- [ ] Note: Resend `accepted: true` means provider acceptance — **not** confirmed inbox delivery. Webhook integration is recommended before relying on delivery state.
- [ ] Double opt-in transactional confirmation email dispatch is deferred until transactional sender + opt-in confirmation URL template are wired.

## 3. Campaign Outbound SMTP (Postfix + OpenDKIM)
- [ ] Keep `SMTP_ENABLED=false` during initial deployment
- [ ] Configure SPF, DKIM (OpenDKIM), DMARC (`p=none` → `quarantine` → `reject`), and PTR (rDNS)
- [ ] Configure Postfix DSN / feedback webhook with HMAC secret (`DELIVERY_EVENT_WEBHOOK_SECRET`)
- [ ] Enable warm-up limits (`CAMPAIGN_WARMUP_ENABLED=true`, `CAMPAIGN_WARMUP_DAILY_LIMIT`)

## 4. Database (MySQL 8.4 + Prisma 6)
- [ ] Run `npx prisma migrate deploy` (forward-only; never run `migrate reset` in prod)
- [ ] Configure connection pool sizing (`connection_limit` query param on `DATABASE_URL`)
- [ ] Monitor table growth for `email_template_assets` (`LONGBLOB` storage) and set storage quotas / retention
- [ ] Schedule automated encrypted daily backups + test point-in-time restore quarterly
- [ ] Retain `page_analytics_events`, `form_submissions`, and `campaign_events` per privacy policy (`EVENT_RETENTION_DAYS`)

## 5. Redis 7 & BullMQ Workers
- [ ] Set strong `REDIS_PASSWORD` *(currently EMPTY in local dev `.env`)* and bind Redis to private network/VPC only
- [ ] Enable Redis persistence (`appendonly yes`) so delayed automation jobs survive restarts
- [ ] Confirm `redis.config.js` capped exponential backoff (`retryStrategy`) reconnects cleanly after failover
- [ ] Monitor BullMQ queues (`contact-import-queue`, `email-verification-queue`, `campaign-*`, `automation-execution-queue`) and failed-job counts
- [ ] **Multi-instance note:** `RedisRateLimiterService` uses atomic Lua in Redis for global consistency. Its in-memory fallback activates only during Redis outages and is **not** globally consistent across multiple instances.

## 6. Runtime, Health & Graceful Shutdown
- [ ] Terminate TLS (HTTPS) at reverse proxy / load balancer with HSTS
- [ ] Wire liveness/readiness probes to `/api/v1/health`, `/api/v1/health/database`, `/api/v1/health/redis`
- [ ] Verify `app.enableShutdownHooks()` drains BullMQ workers cleanly on `SIGTERM`
- [ ] Disable or protect `/api/docs` Swagger UI behind VPN/auth in production
- [ ] Configure centralized log aggregation with PII/token redaction and retention limits
