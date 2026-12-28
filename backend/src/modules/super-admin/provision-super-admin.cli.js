import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../../common/utils/crypto.util';

const VALID_ROLES = new Set(['SUPER_ADMIN', 'SUPPORT_ADMIN', 'SECURITY_ADMIN', 'READ_ONLY']);

/**
 * Secure CLI bootstrap for provisioning the initial PlatformAdmin.
 *
 * Usage:
 *   SUPER_ADMIN_EMAIL="ops@example.com" \
 *   SUPER_ADMIN_PASSWORD="<12+ char strong password>" \
 *   SUPER_ADMIN_FIRST_NAME="Platform" \
 *   SUPER_ADMIN_LAST_NAME="Admin" \
 *   SUPER_ADMIN_ROLE="SUPER_ADMIN" \
 *   npm run super-admin:provision
 *
 * Never prints passwords or password hashes. No hardcoded defaults.
 */
async function main() {
  const email = String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.SUPER_ADMIN_PASSWORD || '');
  const firstName = String(process.env.SUPER_ADMIN_FIRST_NAME || '').trim();
  const lastName = String(process.env.SUPER_ADMIN_LAST_NAME || '').trim();
  const role = String(process.env.SUPER_ADMIN_ROLE || 'SUPER_ADMIN').trim().toUpperCase();

  if (!email || !email.includes('@')) {
    console.error('Error: SUPER_ADMIN_EMAIL must be a valid email address.');
    process.exit(1);
  }
  if (password.length < 12) {
    console.error('Error: SUPER_ADMIN_PASSWORD must be at least 12 characters long.');
    process.exit(1);
  }
  if (!firstName || !lastName) {
    console.error('Error: SUPER_ADMIN_FIRST_NAME and SUPER_ADMIN_LAST_NAME are required.');
    process.exit(1);
  }
  if (!VALID_ROLES.has(role)) {
    console.error(`Error: SUPER_ADMIN_ROLE must be one of ${Array.from(VALID_ROLES).join(', ')}.`);
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const existing = await prisma.platformAdmin.findUnique({
      where: { email },
      select: { id: true, email: true, role: true, status: true },
    });
    if (existing) {
      console.log(`PlatformAdmin already exists: ${existing.email} (role=${existing.role}, status=${existing.status})`);
      return;
    }

    const passwordHash = await hashPassword(password);
    const created = await prisma.$transaction(async (tx) => {
      const admin = await tx.platformAdmin.create({
        data: {
          email,
          passwordHash,
          firstName,
          lastName,
          role,
          status: 'ACTIVE',
        },
        select: { id: true, email: true, role: true, status: true, createdAt: true },
      });
      await tx.platformAdminAuditLog.create({
        data: {
          platformAdminId: admin.id,
          action: 'PLATFORM_ADMIN_PROVISIONED_CLI',
          targetType: 'platform_admin',
          targetId: admin.id,
          reason: 'Initial CLI provisioning',
          metadata: { role: admin.role },
        },
      });
      return admin;
    });

    console.log(
      `Provisioned PlatformAdmin successfully: id=${created.id} email=${created.email} role=${created.role} status=${created.status}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Provisioning failed:', err?.message || 'Unexpected error');
  process.exit(1);
});
