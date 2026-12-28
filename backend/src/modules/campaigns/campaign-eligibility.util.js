import { Prisma } from '@prisma/client';
import { CATCH_ALL_WARNING_MESSAGE } from '../email-verifier/email-verifier.constants';
import { escapeLikePattern } from '../segments/segment-query-builder.util';
import {
  RISKY_PRIMARY_STATUSES,
  RISKY_SUB_STATUSES_NO_SUPPRESSION,
} from './campaigns.constants';

const RISKY_PRIMARY_SQL = Prisma.join(
  RISKY_PRIMARY_STATUSES.map((s) => Prisma.sql`${s}`),
);
const RISKY_SUB_SQL = Prisma.join(
  RISKY_SUB_STATUSES_NO_SUPPRESSION.map((s) => Prisma.sql`${s}`),
);

/**
 * Single mutually-exclusive SQL classification expression per matching contact.
 * Guarantees ZERO double-counting:
 *   totalCount === eligibleCount + excludedCount
 *   excludedCount === sum(all exclusion buckets)
 *
 * Uses the joined `ev` (`email_verifications`) row scoped to the SAME organizationId
 * and NEVER trusts any frontend-supplied verification or consent flag.
 */
export function buildRecipientBucketCaseSql(includeCatchAll = true) {
  const catchAllOutcome = includeCatchAll ? 'ELIGIBLE_CATCH_ALL' : 'CATCH_ALL_EXCLUDED';
  return Prisma.sql`
    CASE
      WHEN c.status = 'UNSUBSCRIBED' THEN 'UNSUBSCRIBED'
      WHEN c.status = 'BOUNCED' THEN 'BOUNCED'
      WHEN c.status = 'COMPLAINED' THEN 'COMPLAINED'
      WHEN c.consent_status <> 'GRANTED' THEN 'NO_CONSENT'
      WHEN ev.id IS NULL OR ev.expires_at <= UTC_TIMESTAMP() OR c.verified_at IS NULL THEN 'MISSING_OR_EXPIRED_VERIFICATION'
      WHEN ev.sub_status = 'GLOBAL_SUPPRESSION' OR c.verification_sub_status = 'GLOBAL_SUPPRESSION' THEN 'SUPPRESSED'
      WHEN ev.status IN (${RISKY_PRIMARY_SQL})
        OR ev.sub_status IN (${RISKY_SUB_SQL})
        OR c.verification_sub_status IN (${RISKY_SUB_SQL}) THEN 'RISKY_VERIFICATION'
      WHEN ev.status = 'INVALID' THEN 'INVALID_VERIFICATION'
      WHEN ev.status = 'UNKNOWN' OR ev.status NOT IN ('VALID', 'CATCH_ALL') THEN 'UNKNOWN_VERIFICATION'
      WHEN ev.status = 'CATCH_ALL' THEN ${catchAllOutcome}
      ELSE 'ELIGIBLE_VALID'
    END
  `;
}

export function buildBucketFilterSql(bucket, includeCatchAll = true) {
  const caseExpr = buildRecipientBucketCaseSql(includeCatchAll);
  switch (bucket) {
    case 'ELIGIBLE':
      return Prisma.sql`(${caseExpr}) IN ('ELIGIBLE_VALID', 'ELIGIBLE_CATCH_ALL')`;
    case 'VALID':
      return Prisma.sql`(${caseExpr}) = 'ELIGIBLE_VALID'`;
    case 'CATCH_ALL':
      return Prisma.sql`(${caseExpr}) IN ('ELIGIBLE_CATCH_ALL', 'CATCH_ALL_EXCLUDED')`;
    case 'EXCLUDED':
      return Prisma.sql`(${caseExpr}) NOT IN ('ELIGIBLE_VALID', 'ELIGIBLE_CATCH_ALL')`;
    default:
      return null;
  }
}

export function buildCampaignBaseWhereSql({
  organizationId,
  recipientSource,
  listId = null,
  segmentWhereSql = null,
  search = '',
}) {
  const clauses = [];

  if (recipientSource === 'SEGMENT' && segmentWhereSql) {
    clauses.push(Prisma.sql`(${segmentWhereSql})`);
  } else {
    clauses.push(Prisma.sql`c.organization_id = ${organizationId}`);
    clauses.push(Prisma.sql`c.deleted_at IS NULL`);
  }

  if (recipientSource === 'CONTACT_LIST' && listId) {
    clauses.push(Prisma.sql`EXISTS (
      SELECT 1
      FROM contact_list_members clm
      INNER JOIN contact_lists cl ON cl.id = clm.contact_list_id
      WHERE clm.organization_id = ${organizationId}
        AND clm.contact_id = c.id
        AND clm.contact_list_id = ${listId}
        AND cl.deleted_at IS NULL
    )`);
  }

  if (typeof search === 'string' && search.trim().length > 0) {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    clauses.push(Prisma.sql`(
      LOWER(c.email) LIKE LOWER(${pattern}) ESCAPE '\\\\'
      OR LOWER(COALESCE(c.first_name, '')) LIKE LOWER(${pattern}) ESCAPE '\\\\'
      OR LOWER(COALESCE(c.last_name, '')) LIKE LOWER(${pattern}) ESCAPE '\\\\'
      OR LOWER(COALESCE(c.company, '')) LIKE LOWER(${pattern}) ESCAPE '\\\\'
    )`);
  }

  return Prisma.join(clauses, ' AND ');
}

export function formatRecipientSummaryRow(row = {}, includeCatchAll = true) {
  const validCount = Number(row.validCount || 0);
  const eligibleCatchAllCount = Number(row.eligibleCatchAllCount || 0);
  const catchAllExcludedCount = Number(row.catchAllExcludedCount || 0);
  const invalidCount = Number(row.invalidCount || 0);
  const unknownCount = Number(row.unknownCount || 0);
  const riskyCount = Number(row.riskyCount || 0);
  const missingOrExpiredCount = Number(row.missingOrExpiredCount || 0);
  const noConsentCount = Number(row.noConsentCount || 0);
  const unsubscribedCount = Number(row.unsubscribedCount || 0);
  const bouncedCount = Number(row.bouncedCount || 0);
  const complainedCount = Number(row.complainedCount || 0);
  const suppressedCount = Number(row.suppressedCount || 0);
  const totalMatching = Number(row.totalMatching || 0);

  const eligibleCount = validCount + eligibleCatchAllCount;
  const catchAllCount = includeCatchAll ? eligibleCatchAllCount : catchAllExcludedCount;
  const excludedCount =
    catchAllExcludedCount +
    invalidCount +
    unknownCount +
    riskyCount +
    missingOrExpiredCount +
    noConsentCount +
    unsubscribedCount +
    bouncedCount +
    complainedCount +
    suppressedCount;

  const warnings = [];
  if (includeCatchAll && eligibleCatchAllCount > 0) {
    warnings.push({
      code: 'CATCH_ALL_INCLUDED',
      count: eligibleCatchAllCount,
      message: `${eligibleCatchAllCount} eligible recipient(s) use catch-all domains. ${CATCH_ALL_WARNING_MESSAGE}`,
    });
  }

  return {
    totalMatching,
    eligibleCount,
    excludedCount,
    validCount,
    catchAllCount,
    eligibleCatchAllCount,
    catchAllExcludedCount,
    invalidCount,
    unknownCount,
    riskyCount,
    missingOrExpiredCount,
    noConsentCount,
    unsubscribedCount,
    bouncedCount,
    complainedCount,
    suppressedCount,
    includeCatchAll,
    warnings,
  };
}
