import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Dependencies,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  addBillingIntervalUtc,
  bigIntToSafeNumberOrNull,
  calculateInvoiceTotals,
  DEFAULT_GRACE_PERIOD_DAYS,
  DEFAULT_TRIAL_DAYS,
  formatMoneyDisplay,
  PLAN_CODES,
} from './billing.constants';
import { ensureDefaultPlans } from './billing-plans.seed';
import { UnconfiguredBillingProvider } from './billing-provider.interface';
import { EntitlementService } from './entitlement.service';
import { UsageMeteringService } from './usage-metering.service';

function serializeEntitlement(ent) {
  return {
    featureKey: ent.featureKey,
    enabled: Boolean(ent.enabled),
    limitValue: bigIntToSafeNumberOrNull(ent.limitValue),
    unlimited: ent.limitValue === null || ent.limitValue === undefined,
    softLimitRatio: ent.softLimitRatio ?? null,
    limitMode: ent.limitMode,
    configuration: ent.configuration ?? null,
  };
}

function serializePlan(plan) {
  if (!plan) return null;
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description ?? null,
    active: Boolean(plan.active),
    isDevDefault: Boolean(plan.isDevDefault),
    sortOrder: plan.sortOrder,
    prices: (plan.prices || []).map((p) => ({
      id: p.id,
      currency: p.currency,
      billingInterval: p.billingInterval,
      amountMinor: p.amountMinor,
      displayAmount: formatMoneyDisplay(p.amountMinor, p.currency),
      isDevPlaceholder: Boolean(p.isDevPlaceholder),
      active: Boolean(p.active),
    })),
    entitlements: (plan.entitlements || []).map(serializeEntitlement),
  };
}

function serializeInvoice(inv) {
  if (!inv) return null;
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    subscriptionId: inv.subscriptionId ?? null,
    currency: inv.currency,
    subtotalMinor: inv.subtotalMinor,
    taxMinor: inv.taxMinor,
    totalMinor: inv.totalMinor,
    displaySubtotal: formatMoneyDisplay(inv.subtotalMinor, inv.currency),
    displayTax: formatMoneyDisplay(inv.taxMinor, inv.currency),
    displayTotal: formatMoneyDisplay(inv.totalMinor, inv.currency),
    taxRateBasisPoints: inv.taxRateBasisPoints,
    taxLabel: inv.taxLabel ?? null,
    status: inv.status,
    isDevSimulation: Boolean(inv.isDevSimulation),
    billingSnapshot: inv.billingSnapshot ?? null,
    issuedAt: inv.issuedAt ?? null,
    dueAt: inv.dueAt ?? null,
    paidAt: inv.paidAt ?? null,
    voidedAt: inv.voidedAt ?? null,
    notes: inv.notes ?? null,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
    ...(inv.lines
      ? {
          lines: inv.lines.map((l) => ({
            id: l.id,
            description: l.description,
            quantity: l.quantity,
            unitAmountMinor: l.unitAmountMinor,
            totalMinor: l.totalMinor,
            displayUnitAmount: formatMoneyDisplay(l.unitAmountMinor, inv.currency),
            displayTotal: formatMoneyDisplay(l.totalMinor, inv.currency),
          })),
        }
      : {}),
  };
}

@Injectable()
@Dependencies(
  PrismaService,
  EntitlementService,
  UsageMeteringService,
  UnconfiguredBillingProvider,
)
export class BillingService {
  constructor(prismaService, entitlementService, usageMeteringService, billingProvider) {
    this.prisma = prismaService;
    this.entitlements = entitlementService;
    this.usage = usageMeteringService;
    this.provider = billingProvider;
    this.logger = new Logger(BillingService.name);
  }

  async onModuleInit() {
    try {
      await ensureDefaultPlans(this.prisma);
    } catch (err) {
      this.logger.warn(`Failed to ensure default billing plans on startup: ${err?.message?.slice(0, 120)}`);
    }
  }

  async _audit(organizationId, actorUserId, action, entityType, entityId = null, metadata = null) {
    if (!this.prisma?.billingAuditLog?.create) return;
    await this.prisma.billingAuditLog
      .create({
        data: {
          organizationId,
          actorUserId: actorUserId || null,
          action,
          entityType,
          entityId,
          metadata: metadata || undefined,
        },
      })
      .catch(() => null);
  }

  async listPlans() {
    const plans = await this.prisma.plan.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }],
      include: {
        prices: { where: { active: true }, orderBy: [{ currency: 'asc' }, { billingInterval: 'asc' }] },
        entitlements: { orderBy: [{ featureKey: 'asc' }] },
      },
    });
    return {
      items: plans.map(serializePlan),
      provider: this.provider.getStatus(),
      notice:
        'Plan prices shown are development placeholders (isDevPlaceholder=true) and not final commercial pricing. No payment gateway is connected.',
    };
  }

  async getPlanByCode(code) {
    const normalized = String(code || '').trim().toUpperCase();
    const plan = await this.prisma.plan.findUnique({
      where: { code: normalized },
      include: {
        prices: { where: { active: true } },
        entitlements: { orderBy: [{ featureKey: 'asc' }] },
      },
    });
    if (!plan) {
      throw new NotFoundException(`Plan "${normalized}" not found.`);
    }
    return serializePlan(plan);
  }

  async getBillingProfile(organizationId) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        name: true,
        planTier: true,
        timezone: true,
        currency: true,
        language: true,
        billingName: true,
        billingEmail: true,
        country: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        state: true,
        postalCode: true,
        taxId: true,
      },
    });
    if (!org) throw new NotFoundException('Organization not found.');
    return org;
  }

  async updateBillingProfile(organizationId, actorUserId, dto) {
    const data = {};
    for (const key of [
      'billingName',
      'billingEmail',
      'country',
      'addressLine1',
      'addressLine2',
      'city',
      'state',
      'postalCode',
      'taxId',
      'currency',
      'language',
      'timezone',
    ]) {
      if (dto[key] !== undefined) data[key] = dto[key];
    }

    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data,
      select: {
        id: true,
        name: true,
        timezone: true,
        currency: true,
        language: true,
        billingName: true,
        billingEmail: true,
        country: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        state: true,
        postalCode: true,
        taxId: true,
      },
    });

    await this._audit(organizationId, actorUserId, 'BILLING_PROFILE_UPDATED', 'organization', organizationId, {
      fields: Object.keys(data),
    });

    return updated;
  }

  async getCurrentSubscription(organizationId) {
    const [org, ctx, pendingRequests] = await Promise.all([
      this.getBillingProfile(organizationId),
      this.entitlements.resolveOrgPlanContext(organizationId),
      this.prisma.subscriptionChangeRequest.findMany({
        where: { organizationId, status: 'REQUESTED' },
        orderBy: [{ createdAt: 'desc' }],
        take: 10,
        include: {
          fromPlan: { select: { code: true, name: true } },
          toPlan: { select: { code: true, name: true } },
        },
      }),
    ]);

    const sub = ctx.subscription;
    return {
      organization: org,
      provider: this.provider.getStatus(),
      plan: serializePlan(ctx.plan),
      effectiveStatus: ctx.effective,
      subscription: sub
        ? {
            id: sub.id,
            status: sub.status,
            effectiveStatus: ctx.effective.status,
            billingInterval: sub.billingInterval,
            currency: sub.currency,
            amountMinor: sub.amountMinor,
            displayAmount: formatMoneyDisplay(sub.amountMinor, sub.currency),
            trialStartsAt: sub.trialStartsAt,
            trialEndsAt: sub.trialEndsAt,
            currentPeriodStartsAt: sub.currentPeriodStartsAt,
            currentPeriodEndsAt: sub.currentPeriodEndsAt,
            cancelAtPeriodEnd: Boolean(sub.cancelAtPeriodEnd),
            canceledAt: sub.canceledAt,
            gracePeriodEndsAt: sub.gracePeriodEndsAt,
            pendingPlanId: sub.pendingPlanId,
            pendingChangeEffectiveAt: sub.pendingChangeEffectiveAt,
            providerName: sub.providerName,
            createdAt: sub.createdAt,
            updatedAt: sub.updatedAt,
          }
        : null,
      pendingChangeRequests: pendingRequests,
      checkoutNotice:
        'Payment gateway checkout is not configured. Upgrades and downgrades are saved as auditable change requests with no real charge.',
    };
  }

  /**
   * Returns current usage alongside configured plan limits, ratios, and warning flags.
   */
  async getUsageOverview(organizationId) {
    const [ctx, summary] = await Promise.all([
      this.entitlements.resolveOrgPlanContext(organizationId),
      this.usage.getUsageSummary(organizationId),
    ]);

    const items = Object.entries(summary.metrics).map(([metricKey, current]) => {
      const featureKey = metricKey.toLowerCase();
      const ent = ctx.entitlements.get(featureKey);
      const limit = ent?.limitValue !== null && ent?.limitValue !== undefined ? bigIntToSafeNumberOrNull(ent.limitValue) : null;
      const unlimited = limit === null;
      const percent = !unlimited && limit > 0 ? Math.min(100, Math.round((current / limit) * 100)) : 0;
      const nearLimit =
        !unlimited &&
        ent?.softLimitRatio !== null &&
        ent?.softLimitRatio !== undefined &&
        percent >= ent.softLimitRatio;
      const exceeded = !unlimited && current > limit;

      return {
        metricKey,
        featureKey,
        current,
        limit,
        unlimited,
        percent,
        limitMode: ent?.limitMode || 'HARD',
        softLimitRatio: ent?.softLimitRatio ?? null,
        nearLimit,
        exceeded,
      };
    });

    return {
      planCode: ctx.plan?.code || PLAN_CODES.FREE,
      planName: ctx.plan?.name || 'Free',
      effectiveStatus: ctx.effective,
      period: summary.period,
      deliveryBreakdown: summary.deliveryBreakdown,
      items,
    };
  }

  /**
   * Safe development/test subscription initializer. Never charges a card or marks
   * an invoice PAID; clearly tags providerName='none'.
   */
  async initDevSubscription(organizationId, actorUserId, dto) {
    const org = await this.getBillingProfile(organizationId);
    const currency = dto.currency || org.currency || 'USD';
    const plan = await this.prisma.plan.findUnique({
      where: { code: dto.planCode },
      include: { prices: true },
    });
    if (!plan || !plan.active) {
      throw new NotFoundException(`Active plan "${dto.planCode}" not found.`);
    }

    const price = plan.prices.find(
      (p) => p.currency === currency && p.billingInterval === dto.billingInterval && p.active,
    );
    const amountMinor = price ? price.amountMinor : 0;
    const now = new Date();
    const periodEnd = addBillingIntervalUtc(now, dto.billingInterval);
    const trialEndsAt = dto.startTrial
      ? new Date(now.getTime() + (dto.trialDays || DEFAULT_TRIAL_DAYS) * 86400000)
      : null;

    const existing = await this.prisma.subscription.findFirst({
      where: {
        organizationId,
        status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] },
      },
    });
    if (existing) {
      throw new ConflictException(
        'Organization already has an active subscription. Submit an upgrade or downgrade request instead.',
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.create({
        data: {
          organizationId,
          planId: plan.id,
          planPriceId: price?.id || null,
          status: dto.startTrial ? 'TRIALING' : 'ACTIVE',
          billingInterval: dto.billingInterval,
          currency,
          amountMinor,
          trialStartsAt: dto.startTrial ? now : null,
          trialEndsAt,
          currentPeriodStartsAt: now,
          currentPeriodEndsAt: periodEnd,
          providerName: 'none',
          metadata: { devInitialized: true, realPaymentProcessed: false },
        },
      });
      await tx.organization.update({
        where: { id: organizationId },
        data: { planTier: plan.code.toLowerCase(), currency },
      });
      await tx.subscriptionChangeRequest.create({
        data: {
          organizationId,
          subscriptionId: sub.id,
          requestedByUserId: actorUserId || null,
          changeType: 'DEV_INIT',
          status: 'APPLIED',
          fromPlanId: plan.id,
          toPlanId: plan.id,
          toPlanPriceId: price?.id || null,
          effectiveAt: now,
          notes: 'Development/test subscription initialized with no payment gateway charge.',
        },
      });
      return sub;
    });

    await this._audit(organizationId, actorUserId, 'SUBSCRIPTION_DEV_INIT', 'subscription', created.id, {
      planCode: plan.code,
      billingInterval: dto.billingInterval,
      currency,
      startTrial: dto.startTrial,
    });

    return this.getCurrentSubscription(organizationId);
  }

  /**
   * Records a provider-neutral upgrade or downgrade request.
   * Does NOT execute a charge or claim payment succeeded.
   */
  async requestPlanChange(organizationId, actorUserId, dto) {
    const ctx = await this.entitlements.resolveOrgPlanContext(organizationId);
    const sub = ctx.subscription;
    if (!sub) {
      throw new BadRequestException(
        'No active subscription exists yet. Initialize a subscription first.',
      );
    }

    const org = await this.getBillingProfile(organizationId);
    const currency = dto.currency || sub.currency || org.currency || 'USD';
    const targetPlan = await this.prisma.plan.findUnique({
      where: { code: dto.planCode },
      include: { prices: true },
    });
    if (!targetPlan || !targetPlan.active) {
      throw new NotFoundException(`Active plan "${dto.planCode}" not found.`);
    }

    if (targetPlan.id === sub.planId && dto.billingInterval === sub.billingInterval) {
      throw new BadRequestException('Organization is already on this plan and billing interval.');
    }

    const targetPrice = targetPlan.prices.find(
      (p) => p.currency === currency && p.billingInterval === dto.billingInterval && p.active,
    );

    const changeType =
      targetPlan.sortOrder > (ctx.plan?.sortOrder || 0)
        ? 'UPGRADE'
        : targetPlan.sortOrder < (ctx.plan?.sortOrder || 0)
          ? 'DOWNGRADE'
          : 'INTERVAL_CHANGE';

    const effectiveAt = changeType === 'DOWNGRADE' ? sub.currentPeriodEndsAt : new Date();

    const changeReq = await this.prisma.$transaction(async (tx) => {
      const reqRow = await tx.subscriptionChangeRequest.create({
        data: {
          organizationId,
          subscriptionId: sub.id,
          requestedByUserId: actorUserId || null,
          changeType,
          status: 'REQUESTED',
          fromPlanId: sub.planId,
          toPlanId: targetPlan.id,
          toPlanPriceId: targetPrice?.id || null,
          effectiveAt,
          notes:
            dto.notes ||
            'Payment gateway checkout is not configured; change saved as a pending request.',
        },
      });

      await tx.subscription.update({
        where: { id: sub.id },
        data: {
          pendingPlanId: targetPlan.id,
          pendingPlanPriceId: targetPrice?.id || null,
          pendingChangeEffectiveAt: effectiveAt,
        },
      });

      return reqRow;
    });

    await this._audit(organizationId, actorUserId, `SUBSCRIPTION_${changeType}_REQUESTED`, 'subscription', sub.id, {
      fromPlan: ctx.plan?.code,
      toPlan: targetPlan.code,
      billingInterval: dto.billingInterval,
      currency,
    });

    return {
      request: changeReq,
      changeType,
      targetPlan: serializePlan(targetPlan),
      provider: this.provider.getStatus(),
      paymentProcessed: false,
      message:
        'Plan change request recorded. Payment gateway checkout is not configured, so no charge was made and your current plan has not been billed.',
    };
  }

  async cancelSubscription(organizationId, actorUserId, { immediate = false, reason = '' } = {}) {
    const sub = await this.prisma.subscription.findFirst({
      where: { organizationId },
      orderBy: [{ createdAt: 'desc' }],
    });
    if (!sub) {
      throw new NotFoundException('No subscription found for this organization.');
    }
    if (sub.status === 'CANCELED') {
      throw new BadRequestException('Subscription is already canceled.');
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.subscription.update({
        where: { id: sub.id },
        data: immediate
          ? {
              status: 'CANCELED',
              canceledAt: now,
              cancelAtPeriodEnd: false,
            }
          : {
              cancelAtPeriodEnd: true,
              canceledAt: now,
            },
      });

      await tx.subscriptionChangeRequest.create({
        data: {
          organizationId,
          subscriptionId: sub.id,
          requestedByUserId: actorUserId || null,
          changeType: 'CANCEL',
          status: 'APPLIED',
          fromPlanId: sub.planId,
          effectiveAt: immediate ? now : sub.currentPeriodEndsAt,
          notes: reason || (immediate ? 'Immediate cancellation requested.' : 'Cancel at period end.'),
        },
      });
      return row;
    });

    await this._audit(
      organizationId,
      actorUserId,
      immediate ? 'SUBSCRIPTION_CANCELED_IMMEDIATE' : 'SUBSCRIPTION_CANCEL_SCHEDULED',
      'subscription',
      sub.id,
      { immediate, reason: reason || null },
    );

    return this.getCurrentSubscription(organizationId);
  }

  async reactivateSubscription(organizationId, actorUserId) {
    const sub = await this.prisma.subscription.findFirst({
      where: { organizationId },
      orderBy: [{ createdAt: 'desc' }],
    });
    if (!sub) {
      throw new NotFoundException('No subscription found for this organization.');
    }
    if (!sub.cancelAtPeriodEnd) {
      throw new BadRequestException('Subscription does not have a scheduled cancellation to reactivate.');
    }
    if (sub.status === 'CANCELED' || sub.status === 'EXPIRED') {
      throw new BadRequestException('Canceled or expired subscriptions cannot be reactivated directly.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { id: sub.id },
        data: {
          cancelAtPeriodEnd: false,
          canceledAt: null,
        },
      });
      await tx.subscriptionChangeRequest.create({
        data: {
          organizationId,
          subscriptionId: sub.id,
          requestedByUserId: actorUserId || null,
          changeType: 'REACTIVATE',
          status: 'APPLIED',
          fromPlanId: sub.planId,
          toPlanId: sub.planId,
          effectiveAt: new Date(),
          notes: 'Scheduled cancellation withdrawn.',
        },
      });
    });

    await this._audit(organizationId, actorUserId, 'SUBSCRIPTION_REACTIVATED', 'subscription', sub.id);
    return this.getCurrentSubscription(organizationId);
  }

  /**
   * Creates a provider-neutral DRAFT invoice using integer minor-unit arithmetic.
   * Explicitly sets `isDevSimulation: true` when no payment gateway is configured.
   * Never marks invoices PAID automatically!
   */
  async createDraftInvoice(
    organizationId,
    { subscriptionId = null, currency, lines = [], taxRateBasisPoints = 0, taxLabel = null, notes = null, dueDays = 14 },
  ) {
    const org = await this.getBillingProfile(organizationId);
    const invCurrency = String(currency || org.currency || 'USD').toUpperCase();
    const totals = calculateInvoiceTotals({ lines, taxRateBasisPoints });
    const now = new Date();
    const invoiceNumber = `MP-DEV-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const invoice = await this.prisma.invoice.create({
      data: {
        organizationId,
        subscriptionId,
        invoiceNumber,
        currency: invCurrency,
        subtotalMinor: totals.subtotalMinor,
        taxMinor: totals.taxMinor,
        totalMinor: totals.totalMinor,
        taxRateBasisPoints: totals.taxRateBasisPoints,
        taxLabel: taxLabel || null,
        status: 'DRAFT',
        isDevSimulation: true,
        billingSnapshot: {
          billingName: org.billingName || org.name,
          billingEmail: org.billingEmail,
          country: org.country,
          addressLine1: org.addressLine1,
          addressLine2: org.addressLine2,
          city: org.city,
          state: org.state,
          postalCode: org.postalCode,
          taxId: org.taxId,
          currency: invCurrency,
          note: 'Draft record only; not a legally compliant tax invoice without jurisdiction-specific tax configuration.',
        },
        issuedAt: now,
        dueAt: new Date(now.getTime() + dueDays * 86400000),
        notes: notes || null,
        lines: {
          create: totals.lines,
        },
      },
      include: { lines: { orderBy: [{ sortOrder: 'asc' }] } },
    });

    return serializeInvoice(invoice);
  }

  async listInvoices(organizationId, query = {}) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const skip = (page - 1) * limit;

    const where = { organizationId };
    if (query.status) where.status = query.status;

    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return {
      items: rows.map(serializeInvoice),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
      notice:
        'Invoices shown are billing foundation records (not legally compliant tax invoices without jurisdiction-specific tax configuration). Real payment collection is not yet connected.',
    };
  }

  async getInvoiceById(organizationId, invoiceId) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: { lines: { orderBy: [{ sortOrder: 'asc' }] } },
    });
    if (!inv) {
      throw new NotFoundException('Invoice not found.');
    }
    return serializeInvoice(inv);
  }
}
