import crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { generateSlug } from '../../common/utils/slug.util';
import { seedDefaultRolesForOrganization } from './constants/default-roles';

const MAX_SLUG_ATTEMPTS = 5;
const MAX_DB_SLUG_LENGTH = 120;

const SAFE_ORGANIZATION_SELECT = Object.freeze({
  id: true,
  name: true,
  slug: true,
  status: true,
  planTier: true,
  timezone: true,
  createdAt: true,
  updatedAt: true,
});

const SAFE_MEMBER_USER_SELECT = Object.freeze({
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  isEmailVerified: true,
  emailVerifiedAt: true,
  status: true,
  deletedAt: true,
});

const SAFE_ROLE_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  name: true,
  slug: true,
  description: true,
  permissions: true,
  isSystem: true,
});

function assertDbClient(db) {
  if (!db) {
    throw new Error('A valid PrismaClient or transaction client must be provided.');
  }
}

function isUniqueConstraintError(error) {
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') ||
    error?.code === 'P2002'
  );
}

function isSlugUniqueConflict(error) {
  if (!isUniqueConstraintError(error)) {
    return false;
  }

  const target = error?.meta?.target;
  if (!target) {
    return true;
  }

  if (Array.isArray(target)) {
    return target.some((entry) => String(entry).includes('slug'));
  }

  return String(target).includes('slug');
}

function buildCandidateSlug(baseSlug, attempt) {
  if (attempt === 0) {
    return baseSlug.slice(0, MAX_DB_SLUG_LENGTH);
  }

  const suffix = crypto.randomBytes(3).toString('hex');
  const maxBaseLength = MAX_DB_SLUG_LENGTH - suffix.length - 1;
  const trimmedBase = baseSlug.slice(0, maxBaseLength).replace(/-+$/g, '');
  return `${trimmedBase || 'organization'}-${suffix}`;
}

@Injectable()
export class OrganizationsService {
  /**
   * Creates an Organization with a clean URL-friendly slug and bounded retry
   * handling for slug uniqueness collisions (P2002).
   * Accepts a PrismaClient or Prisma transaction client (`tx`).
   */
  async createOrganization(db, organizationData) {
    assertDbClient(db);
    if (!db.organization) {
      throw new Error('A valid PrismaClient or transaction client must be provided.');
    }

    const name =
      typeof organizationData?.name === 'string' ? organizationData.name.trim() : '';

    if (!name) {
      throw new BadRequestException('Organization name is required.');
    }

    const slugSource =
      typeof organizationData?.slug === 'string' && organizationData.slug.trim().length > 0
        ? organizationData.slug
        : name;

    const baseSlug = generateSlug(slugSource);

    for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
      const candidateSlug = buildCandidateSlug(baseSlug, attempt);
      const data = {
        name,
        slug: candidateSlug,
      };

      if (organizationData.status !== undefined) {
        data.status = organizationData.status;
      }
      if (organizationData.planTier !== undefined) {
        data.planTier = organizationData.planTier;
      }
      if (organizationData.timezone !== undefined) {
        data.timezone = organizationData.timezone;
      }

      try {
        return await db.organization.create({
          data,
          select: SAFE_ORGANIZATION_SELECT,
        });
      } catch (error) {
        if (isSlugUniqueConflict(error)) {
          if (attempt === MAX_SLUG_ATTEMPTS - 1) {
            throw new ConflictException(
              'Unable to create a unique organization slug. Please try again.',
            );
          }
          continue;
        }

        if (isUniqueConstraintError(error)) {
          throw new ConflictException('An organization with the provided value already exists.');
        }

        throw error;
      }
    }

    throw new ConflictException('Unable to create a unique organization slug. Please try again.');
  }

  /**
   * Seeds the four default system roles for an organization using the shared
   * default-roles helper. Does not duplicate permission definitions or touch
   * custom roles (isSystem === false).
   */
  async createDefaultRoles(db, organizationId) {
    assertDbClient(db);
    return seedDefaultRolesForOrganization(db, organizationId);
  }

  /**
   * Finds an ACTIVE, non-deleted organization by ID.
   */
  async findActiveOrganizationById(db, organizationId) {
    assertDbClient(db);
    if (!db.organization) {
      throw new Error('A valid PrismaClient or transaction client must be provided.');
    }

    if (typeof organizationId !== 'string' || organizationId.trim().length === 0) {
      return null;
    }

    return db.organization.findFirst({
      where: {
        id: organizationId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: SAFE_ORGANIZATION_SELECT,
    });
  }

  /**
   * Verifies that a role exists and belongs strictly to the specified organization.
   * Global roles (organizationId = null) are not supported by the current schema.
   */
  async verifyRoleBelongsToOrganization(db, roleId, organizationId) {
    assertDbClient(db);
    if (!db.role) {
      throw new Error('A valid PrismaClient or transaction client must be provided.');
    }

    if (!roleId || !organizationId) {
      throw new BadRequestException('Both roleId and organizationId are required.');
    }

    const role = await db.role.findUnique({
      where: { id: roleId },
      select: SAFE_ROLE_SELECT,
    });

    if (!role) {
      throw new NotFoundException('The specified role was not found.');
    }

    if (role.organizationId !== organizationId) {
      throw new ForbiddenException('Role does not belong to the specified organization.');
    }

    return role;
  }

  /**
   * Verifies active tenant membership invariants before granting organization access:
   * - OrganizationMember exists and is ACTIVE
   * - Organization exists, is ACTIVE, and is not soft-deleted
   * - User exists, is ACTIVE, and is not soft-deleted
   * - Assigned Role belongs to the exact same Organization
   */
  async verifyActiveMembership(db, userId, organizationId) {
    assertDbClient(db);
    if (!db.organizationMember) {
      throw new Error('A valid PrismaClient or transaction client must be provided.');
    }

    if (!userId || !organizationId) {
      throw new ForbiddenException('Valid user and organization context are required.');
    }

    const membership = await db.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
      select: {
        id: true,
        organizationId: true,
        userId: true,
        roleId: true,
        status: true,
        joinedAt: true,
        organization: {
          select: {
            ...SAFE_ORGANIZATION_SELECT,
            deletedAt: true,
          },
        },
        user: {
          select: SAFE_MEMBER_USER_SELECT,
        },
        role: {
          select: SAFE_ROLE_SELECT,
        },
      },
    });

    if (!membership || membership.status !== 'ACTIVE') {
      throw new ForbiddenException('Active organization membership is required.');
    }

    if (
      !membership.organization ||
      membership.organization.status !== 'ACTIVE' ||
      membership.organization.deletedAt !== null
    ) {
      throw new ForbiddenException('Organization is not active or has been removed.');
    }

    if (
      !membership.user ||
      membership.user.status !== 'ACTIVE' ||
      membership.user.deletedAt !== null
    ) {
      throw new ForbiddenException('User account is not active.');
    }

    if (!membership.role || membership.role.organizationId !== organizationId) {
      throw new ForbiddenException('Assigned role does not belong to this organization.');
    }

    return {
      membershipId: membership.id,
      status: membership.status,
      joinedAt: membership.joinedAt ?? null,
      organization: {
        id: membership.organization.id,
        name: membership.organization.name,
        slug: membership.organization.slug,
        status: membership.organization.status,
        planTier: membership.organization.planTier,
        timezone: membership.organization.timezone,
        createdAt: membership.organization.createdAt,
        updatedAt: membership.organization.updatedAt,
      },
      user: {
        id: membership.user.id,
        email: membership.user.email,
        firstName: membership.user.firstName,
        lastName: membership.user.lastName,
        isEmailVerified: Boolean(membership.user.isEmailVerified),
        emailVerifiedAt: membership.user.emailVerifiedAt ?? null,
        status: membership.user.status,
      },
      role: membership.role,
    };
  }
}
