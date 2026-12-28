import { BadRequestException, Dependencies, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeEmail } from '../contacts/contacts.schemas';
import {
  CATCH_ALL_WARNING_MESSAGE,
  DEFAULT_FRESHNESS_DAYS,
  REJECTED_SUB_STATUSES,
} from './email-verifier.constants';

/**
 * Centralized Mandatory Audience Verification Gate.
 *
 * Every ContactListMember creation path across MailPulse MUST call this policy.
 * Verification status is strictly independent from marketing consent.
 */
@Injectable()
@Dependencies(ConfigService)
export class EmailVerificationPolicyService {
  constructor(configService) {
    this.configService = configService;
  }

  getFreshnessDays() {
    return (
      this.configService?.get('emailVerifier.freshnessDays') ||
      DEFAULT_FRESHNESS_DAYS
    );
  }

  isVerificationFresh(record, now = new Date()) {
    if (!record || !record.expiresAt) return false;
    return new Date(record.expiresAt) > now;
  }

  evaluateVerificationRecord(record, { now = new Date() } = {}) {
    if (!record) {
      return {
        allowed: false,
        code: 'UNVERIFIED',
        status: null,
        subStatus: null,
        reason: 'Email address has not been verified yet. Verify it before adding to a contact list.',
        warning: null,
      };
    }

    if (!this.isVerificationFresh(record, now)) {
      return {
        allowed: false,
        code: 'VERIFICATION_EXPIRED',
        status: record.status,
        subStatus: record.subStatus || 'NONE',
        reason: 'Email verification result has expired and must be rechecked.',
        warning: null,
      };
    }

    const subStatus = record.subStatus || 'NONE';

    // Detailed sub-status rejections apply BEFORE primary status allowance.
    if (REJECTED_SUB_STATUSES.has(subStatus)) {
      return {
        allowed: false,
        code: `REJECTED_${subStatus}`,
        status: record.status,
        subStatus,
        reason: `Email rejected due to risk flag (${subStatus}).`,
        warning: null,
      };
    }

    switch (record.status) {
      case 'VALID':
        return {
          allowed: true,
          code: 'APPROVED_VALID',
          status: 'VALID',
          subStatus,
          classification: 'VALID',
          reason: null,
          warning: null,
        };

      case 'CATCH_ALL':
        return {
          allowed: true,
          code: 'APPROVED_CATCH_ALL',
          status: 'CATCH_ALL',
          subStatus,
          classification: 'CATCH_ALL',
          reason: null,
          warning: CATCH_ALL_WARNING_MESSAGE,
        };

      case 'UNKNOWN':
        return {
          allowed: false,
          code: 'HOLD_UNKNOWN',
          status: 'UNKNOWN',
          subStatus,
          reason: 'Verification status is UNKNOWN. Held for retry or manual review.',
          warning: null,
        };

      case 'INVALID':
      case 'SPAMTRAP':
      case 'ABUSE':
      case 'DO_NOT_MAIL':
        return {
          allowed: false,
          code: `REJECTED_${record.status}`,
          status: record.status,
          subStatus,
          reason: `Email rejected due to verification status (${record.status}).`,
          warning: null,
        };

      default:
        return {
          allowed: false,
          code: 'HOLD_UNKNOWN',
          status: record.status || 'UNKNOWN',
          subStatus,
          reason: 'Unrecognized verification status. Held for review.',
          warning: null,
        };
    }
  }

  /**
   * Batch-evaluates emails strictly within the authenticated organizationId.
   * Cross-tenant verification records are never consulted or reused.
   */
  async evaluateEmailsForContactList(prisma, organizationId, emails = []) {
    const normalizedList = Array.from(
      new Set(emails.map((e) => normalizeEmail(e)).filter(Boolean)),
    );

    if (normalizedList.length === 0) {
      return { approved: [], rejected: [], warnings: [], catchAllEmails: [] };
    }

    const records = await prisma.emailVerification.findMany({
      where: {
        organizationId,
        normalizedEmail: { in: normalizedList },
      },
      select: {
        id: true,
        normalizedEmail: true,
        status: true,
        subStatus: true,
        verifiedAt: true,
        expiresAt: true,
      },
    });

    const recordByEmail = new Map(records.map((r) => [r.normalizedEmail, r]));
    const now = new Date();

    const approved = [];
    const rejected = [];
    const warnings = [];
    const catchAllEmails = [];

    for (const email of normalizedList) {
      const decision = this.evaluateVerificationRecord(recordByEmail.get(email) || null, { now });
      if (decision.allowed) {
        approved.push({ email, ...decision });
        if (decision.classification === 'CATCH_ALL') {
          catchAllEmails.push(email);
          warnings.push({
            email,
            status: 'CATCH_ALL',
            message: decision.warning,
          });
        }
      } else {
        rejected.push({ email, ...decision });
      }
    }

    return { approved, rejected, warnings, catchAllEmails };
  }

  /**
   * Builds a standardized verification breakdown summary suitable for
   * import validation previews and persisted ImportJob.verificationSummary reports.
   */
  summarizeDecisions(evaluation = { approved: [], rejected: [] }) {
    const summary = {
      validCount: 0,
      catchAllCount: 0,
      invalidCount: 0,
      unknownCount: 0,
      spamtrapCount: 0,
      abuseCount: 0,
      doNotMailCount: 0,
      disposableCount: 0,
      roleBasedCount: 0,
      otherRejectedCount: 0,
      unverifiedCount: 0,
      expiredCount: 0,
      providerErrorCount: 0,
    };

    for (const item of evaluation.approved || []) {
      if (item.classification === 'CATCH_ALL') summary.catchAllCount += 1;
      else summary.validCount += 1;
    }

    for (const item of evaluation.rejected || []) {
      if (item.code === 'UNVERIFIED') summary.unverifiedCount += 1;
      else if (item.code === 'VERIFICATION_EXPIRED') summary.expiredCount += 1;
      else if (item.code === 'REJECTED_INVALID') summary.invalidCount += 1;
      else if (item.code === 'HOLD_UNKNOWN') summary.unknownCount += 1;
      else if (item.code === 'REJECTED_SPAMTRAP') summary.spamtrapCount += 1;
      else if (item.code === 'REJECTED_ABUSE') summary.abuseCount += 1;
      else if (item.code === 'REJECTED_DO_NOT_MAIL') summary.doNotMailCount += 1;
      else if (item.code === 'REJECTED_DISPOSABLE') summary.disposableCount += 1;
      else if (
        item.code === 'REJECTED_ROLE_BASED' ||
        item.code === 'REJECTED_ROLE_BASED_CATCH_ALL'
      ) {
        summary.roleBasedCount += 1;
      } else summary.otherRejectedCount += 1;
    }

    return summary;
  }

  /**
   * Throws a structured 400 BadRequestException if ANY email in a manual/bulk
   * ContactListMember assignment fails the mandatory verification gate.
   */
  async assertAllEmailsEligible(prisma, organizationId, emails = []) {
    const evaluation = await this.evaluateEmailsForContactList(prisma, organizationId, emails);
    if (evaluation.rejected.length > 0) {
      const first = evaluation.rejected[0];
      throw new BadRequestException({
        code: 'EMAIL_VERIFICATION_REQUIRED',
        message: `${evaluation.rejected.length} email(s) failed the mandatory verification gate (e.g. ${first.email}: ${first.reason})`,
        errors: evaluation.rejected.map((r) => ({
          email: r.email,
          code: r.code,
          status: r.status,
          subStatus: r.subStatus,
          reason: r.reason,
        })),
      });
    }
    return evaluation;
  }
}
