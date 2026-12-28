import { Dependencies, ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  bigIntToSafeNumberOrNull,
  DEFAULT_GRACE_PERIOD_DAYS,
  METRIC_TO_FEATURE_KEY,
  PLAN_CODES,
} from './billing.constants';
import { UsageMeteringService } from './usage-metering.service';

@Injectable()
@Dependencies(PrismaService, UsageMeteringService)
export class EntitlementService {
  constructor(prismaService, usageMeteringService) {
    this.prisma = prismaService;
    this.usage = usageMeteringService;
  }

  /**
   * Acquires a per-organization row lock (`FOR UPDATE`) inside a Prisma transaction
   * to prevent concurrent requests from racing past hard plan limits.
   * Falls back safely if invoked with a mock Prisma client in legacy unit tests.
   */
  async runWithOrgLock(organizationId, fn) {
    if (typeof this.prisma.$transaction !== 'function') {
      return fn(this.prisma);
    }
    return this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM organizations WHERE id = ${organizationId} FOR UPDATE`,
        );
      }
      return fn(tx);
    });
  }

  /**
   * Evaluates live subscription status (including trial expiration & grace period)
   * without deleting any customer data.
   */
  evaluateEffectiveStatus(subscription, now = new Date()) {
    if (!subscription) {
      return { status: 'ACTIVE', isRestricted: false, inGracePeriod: false, isExpired: false };
    }
    const status = subscription.status;

    if (status === 'TRIALING' && subscription.trialEndsAt && new Date(subscription.trialEndsAt) <= now) {
      return {
        status: 'EXPIRED',
        isRestricted: true,
        inGracePeriod: false,
        isExpired: true,
        reason: 'TRIAL_EXPIRED',
      };
    }

    if (status === 'PAST_DUE') {
      const graceEnd = subscription.gracePeriodEndsAt
        ? new Date(subscription.gracePeriodEndsAt)
        : new Date(new Date(subscription.currentPeriodEndsAt).getTime() + DEFAULT_GRACE_PERIOD_DAYS * 86400000);
      if (graceEnd > now) {
        return {
          status: 'PAST_DUE',
          isRestricted: false,
          inGracePeriod: true,
          isExpired: false,
          gracePeriodEndsAt: graceEnd,
        };
      }
      return {
        status: 'SUSPENDED',
        isRestricted: true,
        inGracePeriod: false,
        isExpired: true,
        reason: 'GRACE_PERIOD_ENDED',
      };
    }

    if (status === 'SUSPENDED' || status === 'EXPIRED' || status === 'CANCELED') {
      return {
        status,
        isRestricted: true,
        inGracePeriod: false,
        isExpired: true,
        reason: `SUBSCRIPTION_${status}`,
      };
    }

    return {
      status,
      isRestricted: false,
      inGracePeriod: false,
      isExpired: false,
    };
  }

  /**
   * Resolves the organization's effective plan, entitlements map, and subscription status.
   * Never trusts client-supplied plan or organization values.
   */
  async resolveOrgPlanContext(organizationId, db = this.prisma) {
    const subscription = await db.subscription.findFirst({
      where: { organizationId },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        plan: {
          include: {
            entitlements: true,
          },
        },
      },
    });

    let plan = subscription?.plan || null;
    if (!plan) {
      const org = await db.organization.findUnique({
        where: { id: organizationId },
        select: { planTier: true },
      });
      const fallbackCode = String(org?.planTier || PLAN_CODES.FREE).toUpperCase();
      plan = await db.plan.findFirst({
        where: { code: fallbackCode },
        include: { entitlements: true },
      });
      if (!plan) {
        plan = await db.plan.findFirst({
          where: { code: PLAN_CODES.FREE },
          include: { entitlements: true },
        });
      }
    }

    const entitlementMap = new Map();
    for (const ent of plan?.entitlements || []) {
      entitlementMap.set(ent.featureKey, ent);
    }

    const effective = this.evaluateEffectiveStatus(subscription);

    return {
      subscription,
      plan,
      entitlements: entitlementMap,
      effective,
    };
  }

  /**
   * Evaluates whether adding `increment` units of `metricKey` is allowed under the
   * organization's plan entitlement and effective subscription status.
   */
  async evaluateLimit(organizationId, metricKey, { increment = 1, db = this.prisma, enforceSubscriptionActive = true } = {}) {
    const featureKey = METRIC_TO_FEATURE_KEY[metricKey] || String(metricKey).toLowerCase();
    const ctx = await this.resolveOrgPlanContext(organizationId, db);
    const ent = ctx.entitlements.get(featureKey) || null;
    const currentUsage = await this.usage.getMetricUsage(organizationId, metricKey, { db });

    // If subscription is expired/suspended/canceled, block NEW restricted writes
    // while keeping read/export access 100% available!
    if (enforceSubscriptionActive && ctx.effective.isRestricted) {
      return {
        allowed: false,
        code: 'SUBSCRIPTION_INACTIVE',
        metricKey,
        featureKey,
        currentUsage,
        limit: ent?.limitValue !== null && ent?.limitValue !== undefined ? bigIntToSafeNumberOrNull(ent.limitValue) : null,
        limitMode: ent?.limitMode || 'HARD',
        planCode: ctx.plan?.code || PLAN_CODES.FREE,
        subscriptionStatus: ctx.effective.status,
        message: `Your subscription is currently ${ctx.effective.status.toLowerCase()}. Renew or upgrade your plan to add more ${featureKey.replace(/_/g, ' ')}. Existing data remains accessible for viewing and export.`,
        upgradeUrl: '/billing/plans',
      };
    }

    if (ent && !ent.enabled) {
      return {
        allowed: false,
        code: 'FEATURE_NOT_ENABLED',
        metricKey,
        featureKey,
        currentUsage,
        limit: 0,
        limitMode: 'HARD',
        planCode: ctx.plan?.code || PLAN_CODES.FREE,
        message: `This feature (${featureKey.replace(/_/g, ' ')}) is not included in your current ${ctx.plan?.name || 'Free'} plan.`,
        upgradeUrl: '/billing/plans',
      };
    }

    // Unlimited when limitValue is null (e.g., Enterprise) or no entitlement row exists yet
    if (!ent || ent.limitValue === null || ent.limitValue === undefined) {
      return {
        allowed: true,
        unlimited: true,
        metricKey,
        featureKey,
        currentUsage,
        limit: null,
        limitMode: ent?.limitMode || 'SOFT',
        warning: false,
        planCode: ctx.plan?.code || PLAN_CODES.FREE,
      };
    }

    const limitNum = bigIntToSafeNumberOrNull(ent.limitValue);
    const projected = currentUsage + Number(increment || 0);
    const softThreshold =
      ent.softLimitRatio && typeof limitNum === 'number'
        ? Math.floor((limitNum * ent.softLimitRatio) / 100)
        : null;
    const warning = softThreshold !== null && projected >= softThreshold;

    if (typeof limitNum === 'number' && projected > limitNum) {
      if (ent.limitMode === 'SOFT') {
        return {
          allowed: true,
          unlimited: false,
          overSoftLimit: true,
          warning: true,
          metricKey,
          featureKey,
          currentUsage,
          limit: limitNum,
          limitMode: 'SOFT',
          planCode: ctx.plan?.code || PLAN_CODES.FREE,
        };
      }
      return {
        allowed: false,
        code: 'PLAN_LIMIT_EXCEEDED',
        metricKey,
        featureKey,
        currentUsage,
        limit: limitNum,
        limitMode: 'HARD',
        planCode: ctx.plan?.code || PLAN_CODES.FREE,
        message: `Your ${ctx.plan?.name || 'current'} plan limit for ${featureKey.replace(/_/g, ' ')} has been reached (${currentUsage} / ${limitNum}). Upgrade your plan to increase capacity.`,
        upgradeUrl: '/billing/plans',
      };
    }

    return {
      allowed: true,
      unlimited: false,
      warning,
      metricKey,
      featureKey,
      currentUsage,
      limit: limitNum,
      limitMode: ent.limitMode,
      planCode: ctx.plan?.code || PLAN_CODES.FREE,
    };
  }

  /**
   * Throws a consistent HTTP 403 error (`PLAN_LIMIT_EXCEEDED`, `SUBSCRIPTION_INACTIVE`,
   * or `FEATURE_NOT_ENABLED`) when a restricted operation exceeds plan entitlements.
   */
  async assertWithinLimit(organizationId, metricKey, options = {}) {
    const decision = await this.evaluateLimit(organizationId, metricKey, options);
    if (!decision.allowed) {
      throw new ForbiddenException({
        code: decision.code,
        message: decision.message,
        metricKey: decision.metricKey,
        currentUsage: decision.currentUsage,
        limit: decision.limit,
        limitMode: decision.limitMode,
        planCode: decision.planCode,
        upgradeUrl: decision.upgradeUrl,
      });
    }
    return decision;
  }
}
