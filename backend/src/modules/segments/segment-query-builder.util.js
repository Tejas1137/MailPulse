import { Prisma } from '@prisma/client';
import {
  REJECTED_VERIFICATION_SUB_STATUS_LIST,
  SUPPRESSED_CONTACT_STATUSES,
} from './segments.constants';

// Whitelisted SQL column references (never interpolated from user input).
const STANDARD_COLUMN_SQL = Object.freeze({
  email: Prisma.raw('c.email'),
  first_name: Prisma.raw('c.first_name'),
  last_name: Prisma.raw('c.last_name'),
  country: Prisma.raw('c.country'),
  state: Prisma.raw('c.state'),
  city: Prisma.raw('c.city'),
  company: Prisma.raw('c.company'),
  job_title: Prisma.raw('c.job_title'),
  status: Prisma.raw('c.status'),
  consent_status: Prisma.raw('c.consent_status'),
  verification_status: Prisma.raw('c.verification_status'),
  verification_sub_status: Prisma.raw('c.verification_sub_status'),
});

/**
 * Escapes MySQL LIKE wildcard characters so user input is treated literally.
 */
export function escapeLikePattern(value) {
  return String(value ?? '').replace(/[\\%_]/g, '\\$&');
}

function customFieldTextExpr(customFieldKey) {
  const jsonPath = `$.${customFieldKey}`;
  return Prisma.sql`(CASE WHEN JSON_EXTRACT(c.custom_fields, ${jsonPath}) IS NULL OR JSON_TYPE(JSON_EXTRACT(c.custom_fields, ${jsonPath})) = 'NULL' THEN NULL ELSE JSON_UNQUOTE(JSON_EXTRACT(c.custom_fields, ${jsonPath})) END)`;
}

function buildStringSql(colSql, operator, value) {
  switch (operator) {
    case 'is':
      return Prisma.sql`(${colSql} IS NOT NULL AND LOWER(TRIM(${colSql})) = LOWER(TRIM(${value})))`;
    case 'is_not':
      return Prisma.sql`(${colSql} IS NULL OR LOWER(TRIM(${colSql})) <> LOWER(TRIM(${value})))`;
    case 'contains': {
      const pattern = `%${escapeLikePattern(value)}%`;
      return Prisma.sql`(${colSql} IS NOT NULL AND LOWER(${colSql}) LIKE LOWER(${pattern}) ESCAPE '\\\\')`;
    }
    case 'does_not_contain': {
      const pattern = `%${escapeLikePattern(value)}%`;
      return Prisma.sql`(${colSql} IS NULL OR LOWER(${colSql}) NOT LIKE LOWER(${pattern}) ESCAPE '\\\\')`;
    }
    case 'starts_with': {
      const pattern = `${escapeLikePattern(value)}%`;
      return Prisma.sql`(${colSql} IS NOT NULL AND LOWER(${colSql}) LIKE LOWER(${pattern}) ESCAPE '\\\\')`;
    }
    case 'ends_with': {
      const pattern = `%${escapeLikePattern(value)}`;
      return Prisma.sql`(${colSql} IS NOT NULL AND LOWER(${colSql}) LIKE LOWER(${pattern}) ESCAPE '\\\\')`;
    }
    case 'is_empty':
      return Prisma.sql`(${colSql} IS NULL OR TRIM(${colSql}) = '')`;
    case 'is_not_empty':
      return Prisma.sql`(${colSql} IS NOT NULL AND TRIM(${colSql}) <> '')`;
    default:
      throw new Error(`Unsupported string operator: ${operator}`);
  }
}

function buildEnumSql(colSql, operator, value) {
  switch (operator) {
    case 'is':
      return Prisma.sql`(${colSql} = ${value})`;
    case 'is_not':
      return Prisma.sql`(${colSql} IS NULL OR ${colSql} <> ${value})`;
    case 'is_empty':
      return Prisma.sql`(${colSql} IS NULL)`;
    case 'is_not_empty':
      return Prisma.sql`(${colSql} IS NOT NULL)`;
    default:
      throw new Error(`Unsupported enum operator: ${operator}`);
  }
}

function buildNumberSql(colSql, operator, value) {
  const numericGuard = Prisma.sql`(${colSql} IS NOT NULL AND ${colSql} REGEXP '^-?[0-9]+(\\.[0-9]+)?$')`;
  const numExpr = Prisma.sql`CAST(${colSql} AS DECIMAL(20,6))`;

  switch (operator) {
    case 'is':
      return Prisma.sql`(${numericGuard} AND ${numExpr} = ${value})`;
    case 'is_not':
      return Prisma.sql`(${colSql} IS NULL OR NOT ${numericGuard} OR ${numExpr} <> ${value})`;
    case 'greater_than':
      return Prisma.sql`(${numericGuard} AND ${numExpr} > ${value})`;
    case 'less_than':
      return Prisma.sql`(${numericGuard} AND ${numExpr} < ${value})`;
    case 'is_empty':
      return Prisma.sql`(${colSql} IS NULL OR TRIM(${colSql}) = '')`;
    case 'is_not_empty':
      return Prisma.sql`(${colSql} IS NOT NULL AND TRIM(${colSql}) <> '')`;
    default:
      throw new Error(`Unsupported number operator: ${operator}`);
  }
}

function buildDateSql(colSql, operator, value) {
  const dateGuard = Prisma.sql`(${colSql} IS NOT NULL AND ${colSql} REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}')`;
  const dateExpr = Prisma.sql`STR_TO_DATE(SUBSTRING(${colSql}, 1, 10), '%Y-%m-%d')`;

  switch (operator) {
    case 'is':
      return Prisma.sql`(${dateGuard} AND ${dateExpr} = STR_TO_DATE(${value}, '%Y-%m-%d'))`;
    case 'is_not':
      return Prisma.sql`(${colSql} IS NULL OR NOT ${dateGuard} OR ${dateExpr} <> STR_TO_DATE(${value}, '%Y-%m-%d'))`;
    case 'before':
      return Prisma.sql`(${dateGuard} AND ${dateExpr} < STR_TO_DATE(${value}, '%Y-%m-%d'))`;
    case 'after':
      return Prisma.sql`(${dateGuard} AND ${dateExpr} > STR_TO_DATE(${value}, '%Y-%m-%d'))`;
    case 'in_last_days':
      return Prisma.sql`(${dateGuard} AND ${dateExpr} >= DATE_SUB(UTC_DATE(), INTERVAL ${value} DAY) AND ${dateExpr} <= UTC_DATE())`;
    case 'is_empty':
      return Prisma.sql`(${colSql} IS NULL OR TRIM(${colSql}) = '')`;
    case 'is_not_empty':
      return Prisma.sql`(${colSql} IS NOT NULL AND TRIM(${colSql}) <> '')`;
    default:
      throw new Error(`Unsupported date operator: ${operator}`);
  }
}

function buildBooleanSql(colSql, operator, value) {
  const expected = value === true ? 'true' : 'false';
  switch (operator) {
    case 'is':
      return Prisma.sql`(${colSql} IS NOT NULL AND LOWER(TRIM(${colSql})) = ${expected})`;
    case 'is_not':
      return Prisma.sql`(${colSql} IS NULL OR LOWER(TRIM(${colSql})) <> ${expected})`;
    case 'is_empty':
      return Prisma.sql`(${colSql} IS NULL OR TRIM(${colSql}) = '')`;
    case 'is_not_empty':
      return Prisma.sql`(${colSql} IS NOT NULL AND TRIM(${colSql}) <> '')`;
    default:
      throw new Error(`Unsupported boolean operator: ${operator}`);
  }
}

function buildConditionSql(organizationId, condition) {
  const { operator, value, meta } = condition;

  if (meta.kind === 'STANDARD') {
    if (meta.dataType === 'LIST') {
      const existsExpr = Prisma.sql`EXISTS (
        SELECT 1
        FROM contact_list_members clm
        INNER JOIN contact_lists cl ON cl.id = clm.contact_list_id
        WHERE clm.organization_id = ${organizationId}
          AND clm.contact_id = c.id
          AND clm.contact_list_id = ${value}
          AND cl.deleted_at IS NULL
      )`;
      return operator === 'in_list' ? existsExpr : Prisma.sql`NOT ${existsExpr}`;
    }

    if (meta.dataType === 'TAG') {
      const existsExpr = Prisma.sql`EXISTS (
        SELECT 1
        FROM contact_tags ct
        WHERE ct.organization_id = ${organizationId}
          AND ct.contact_id = c.id
          AND ct.tag_id = ${value}
      )`;
      return operator === 'has_tag' ? existsExpr : Prisma.sql`NOT ${existsExpr}`;
    }

    const colSql = STANDARD_COLUMN_SQL[meta.column];
    if (!colSql) {
      throw new Error(`Unmapped standard column: ${meta.column}`);
    }

    if (meta.dataType === 'STRING') {
      return buildStringSql(colSql, operator, value);
    }
    return buildEnumSql(colSql, operator, value);
  }

  // Custom field (validated against organization CustomFieldDefinition rows)
  const cfExpr = customFieldTextExpr(meta.customFieldKey);
  switch (meta.dataType) {
    case 'STRING':
      return buildStringSql(cfExpr, operator, value);
    case 'DROPDOWN':
      return buildStringSql(cfExpr, operator, value);
    case 'NUMBER':
      return buildNumberSql(cfExpr, operator, value);
    case 'DATE':
      return buildDateSql(cfExpr, operator, value);
    case 'BOOLEAN':
      return buildBooleanSql(cfExpr, operator, value);
    default:
      throw new Error(`Unsupported custom field data type: ${meta.dataType}`);
  }
}

/**
 * Mandatory campaign eligibility SQL predicate.
 * Enforces BOTH:
 * 1. Fresh server-side EmailVerification in the same org with VALID or CATCH_ALL
 *    and NO rejected sub-status (DISPOSABLE, ROLE_BASED, GLOBAL_SUPPRESSION, etc.).
 * 2. Explicit marketing consent GRANTED and NOT unsubscribed/bounced/complained.
 */
export function buildCampaignEligibilitySql(organizationId, { includeCatchAll = true } = {}) {
  const allowedStatuses = includeCatchAll ? ['VALID', 'CATCH_ALL'] : ['VALID'];
  const statusList = Prisma.join(allowedStatuses.map((s) => Prisma.sql`${s}`));
  const rejectedSubList = Prisma.join(
    REJECTED_VERIFICATION_SUB_STATUS_LIST.map((s) => Prisma.sql`${s}`),
  );
  const suppressedContactList = Prisma.join(
    SUPPRESSED_CONTACT_STATUSES.map((s) => Prisma.sql`${s}`),
  );

  return Prisma.sql`(
    c.consent_status = 'GRANTED'
    AND c.status NOT IN (${suppressedContactList})
    AND c.verification_status IN (${statusList})
    AND (c.verification_sub_status IS NULL OR c.verification_sub_status NOT IN (${rejectedSubList}))
    AND c.verified_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM email_verifications ev
      WHERE ev.organization_id = ${organizationId}
        AND ev.normalized_email = LOWER(TRIM(c.email))
        AND ev.expires_at > UTC_TIMESTAMP()
        AND ev.status IN (${statusList})
        AND (ev.sub_status IS NULL OR ev.sub_status NOT IN (${rejectedSubList}))
    )
  )`;
}

/**
 * Compiles a validated segment filter tree into a fully parameterized Prisma.sql WHERE predicate.
 * Always scopes to `c.organization_id = ${organizationId} AND c.deleted_at IS NULL`.
 */
export function buildSegmentWhereSql(
  organizationId,
  resolvedFilter,
  { search = '', eligibleOnly = false, includeCatchAll = true } = {},
) {
  const baseClauses = [
    Prisma.sql`c.organization_id = ${organizationId}`,
    Prisma.sql`c.deleted_at IS NULL`,
  ];

  const groupSqls = resolvedFilter.groups.map((group) => {
    const condSqls = group.conditions.map((cond) =>
      buildConditionSql(organizationId, cond),
    );
    const sep = group.matchType === 'ANY' ? ' OR ' : ' AND ';
    return Prisma.sql`(${Prisma.join(condSqls, sep)})`;
  });

  if (groupSqls.length > 0) {
    const rootSep = resolvedFilter.matchType === 'ANY' ? ' OR ' : ' AND ';
    baseClauses.push(Prisma.sql`(${Prisma.join(groupSqls, rootSep)})`);
  }

  if (typeof search === 'string' && search.trim().length > 0) {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    baseClauses.push(
      Prisma.sql`(
        LOWER(c.email) LIKE LOWER(${pattern}) ESCAPE '\\\\'
        OR LOWER(COALESCE(c.first_name, '')) LIKE LOWER(${pattern}) ESCAPE '\\\\'
        OR LOWER(COALESCE(c.last_name, '')) LIKE LOWER(${pattern}) ESCAPE '\\\\'
        OR LOWER(COALESCE(c.company, '')) LIKE LOWER(${pattern}) ESCAPE '\\\\'
      )`,
    );
  }

  if (eligibleOnly) {
    baseClauses.push(buildCampaignEligibilitySql(organizationId, { includeCatchAll }));
  }

  return Prisma.join(baseClauses, ' AND ');
}
