import crypto from 'node:crypto';

/**
 * Durable Transactional Outbox helper.
 *
 * Call inside a Prisma `$transaction(tx => ...)` alongside the business write
 * so the WebhookEvent commits atomically with the business operation (or rolls
 * back cleanly if the business operation fails).
 *
 * Zero circular NestJS dependencies; safely no-ops when called with minimal
 * mock Prisma clients in legacy unit tests.
 */
export async function recordOutboxWebhookEvent(
  db,
  { organizationId, eventType, data = {}, eventKey = null, occurredAt = new Date() },
) {
  if (!db || !organizationId || !eventType) {
    return { recorded: false, reason: 'MISSING_ARGS' };
  }
  if (!db.webhookSubscription?.findMany || !db.webhookEvent?.create) {
    return { recorded: false, reason: 'OUTBOX_UNAVAILABLE' };
  }

  try {
    const activeSubs = await db.webhookSubscription.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: 'ACTIVE',
      },
      select: { id: true, events: true },
    });

    const hasSubscriber = activeSubs.some(
      (s) => Array.isArray(s.events) && s.events.includes(eventType),
    );
    if (!hasSubscriber) {
      return { recorded: false, reason: 'NO_SUBSCRIBER' };
    }

    const eventId = eventKey
      ? String(eventKey).slice(0, 120)
      : `evt_${crypto.randomBytes(12).toString('hex')}`;
    const safeOccurredAt = occurredAt instanceof Date ? occurredAt : new Date(occurredAt);

    const payload = {
      id: eventId,
      event: eventType,
      occurredAt: safeOccurredAt.toISOString(),
      data,
    };

    const created = await db.webhookEvent.create({
      data: {
        organizationId,
        eventId,
        eventType,
        payload,
        outboxStatus: 'PENDING',
        occurredAt: safeOccurredAt,
      },
      select: { id: true, eventId: true },
    });

    return { recorded: true, webhookEventId: created.id, eventId: created.eventId };
  } catch (err) {
    if (err?.code === 'P2002') {
      return { recorded: false, duplicate: true };
    }
    // Bubble up inside an explicit transaction only if caller wants atomic rollback?
    // Safe fallback: re-throw when error is unexpected inside real DB transaction.
    throw err;
  }
}

/**
 * Non-blocking wrapper for post-commit single-statement services (never fails
 * the primary business write if outbox recording hits a transient error).
 */
export async function recordOutboxWebhookEventSafe(db, args) {
  try {
    return await recordOutboxWebhookEvent(db, args);
  } catch {
    return { recorded: false, reason: 'OUTBOX_ERROR' };
  }
}
