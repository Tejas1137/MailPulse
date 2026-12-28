import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hashPassword } from '../../common/utils/crypto.util';

const SAFE_USER_SELECT = Object.freeze({
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  isEmailVerified: true,
  emailVerifiedAt: true,
  status: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
});

const AUTH_USER_SELECT = Object.freeze({
  ...SAFE_USER_SELECT,
  passwordHash: true,
  passwordChangedAt: true,
  failedLoginAttempts: true,
  lockedUntil: true,
  deletedAt: true,
});

function assertDbClient(db) {
  if (!db || !db.user) {
    throw new Error('A valid PrismaClient or transaction client must be provided.');
  }
}

function normalizeEmail(email) {
  if (typeof email !== 'string' || email.trim().length === 0) {
    throw new BadRequestException('A valid email address is required.');
  }
  return email.trim().toLowerCase();
}

function isUniqueConstraintError(error) {
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') ||
    error?.code === 'P2002'
  );
}

@Injectable()
export class UsersService {
  /**
   * Returns only safe, non-sensitive public profile fields for a user record.
   * Never exposes passwordHash, failedLoginAttempts, lockedUntil, deletedAt, or tokens.
   */
  getSafeUserProfile(user) {
    if (!user) {
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      isEmailVerified: Boolean(user.isEmailVerified),
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      status: user.status,
      lastLoginAt: user.lastLoginAt ?? null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  /**
   * Creates a new global User with normalized email and Argon2id password hash.
   * Accepts a PrismaClient or Prisma transaction client (`tx`).
   */
  async createUser(db, userData) {
    assertDbClient(db);

    const email = normalizeEmail(userData?.email);
    const firstName =
      typeof userData?.firstName === 'string' ? userData.firstName.trim() : '';
    const lastName =
      typeof userData?.lastName === 'string' ? userData.lastName.trim() : '';
    const password = userData?.password;

    if (!firstName || !lastName) {
      throw new BadRequestException('First name and last name are required.');
    }

    if (typeof password !== 'string' || password.length === 0) {
      throw new BadRequestException('Password is required.');
    }

    const passwordHash = await hashPassword(password);

    const data = {
      email,
      passwordHash,
      firstName,
      lastName,
    };

    if (userData.status !== undefined) {
      data.status = userData.status;
    }

    try {
      const createdUser = await db.user.create({
        data,
        select: SAFE_USER_SELECT,
      });

      return this.getSafeUserProfile(createdUser);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('A user with this email address already exists.');
      }
      throw error;
    }
  }

  /**
   * Looks up a user by normalized email and returns only sanitized profile fields.
   * Never returns passwordHash or internal security counters.
   */
  async findUserByEmail(db, email) {
    assertDbClient(db);
    const normalizedEmail = normalizeEmail(email);

    const user = await db.user.findUnique({
      where: { email: normalizedEmail },
      select: SAFE_USER_SELECT,
    });

    return this.getSafeUserProfile(user);
  }

  /**
   * INTERNAL AUTHENTICATION ONLY: Looks up a user by normalized email including
   * passwordHash and lockout/status fields required for credential verification.
   * Never return the result of this method directly from a controller.
   */
  async findUserForAuthByEmail(db, email) {
    assertDbClient(db);
    const normalizedEmail = normalizeEmail(email);

    return db.user.findUnique({
      where: { email: normalizedEmail },
      select: AUTH_USER_SELECT,
    });
  }

  /**
   * Finds an ACTIVE, non-deleted user by ID and returns only sanitized profile fields.
   */
  async findActiveUserById(db, userId) {
    assertDbClient(db);

    if (typeof userId !== 'string' || userId.trim().length === 0) {
      return null;
    }

    const user = await db.user.findFirst({
      where: {
        id: userId,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: SAFE_USER_SELECT,
    });

    return this.getSafeUserProfile(user);
  }
}
