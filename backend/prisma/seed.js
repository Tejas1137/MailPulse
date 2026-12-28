'use strict';

require('dotenv/config');
const { PrismaClient } = require('@prisma/client');
const {
  DEFAULT_ROLE_SLUGS,
  OWNER_PERMISSIONS,
  ADMIN_PERMISSIONS,
  EDITOR_PERMISSIONS,
  VIEWER_PERMISSIONS,
  DEFAULT_ORGANIZATION_ROLES,
  seedDefaultRolesForOrganization,
} = require('../src/modules/organizations/constants/default-roles');

async function main() {
  const prisma = new PrismaClient();
  let exitCode = 0;

  const summary = {
    organizationsProcessed: 0,
    rolesCreated: 0,
    rolesUpdated: 0,
    customRolesSkipped: 0,
  };

  try {
    const organizations = await prisma.organization.findMany({
      where: {
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        slug: true,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    if (organizations.length === 0) {
      console.log('Seed complete: No active (non-deleted) organizations found. 0 roles created or updated.');
      return;
    }

    for (const org of organizations) {
      const result = await seedDefaultRolesForOrganization(prisma, org.id);
      summary.organizationsProcessed += 1;
      summary.rolesCreated += result.created;
      summary.rolesUpdated += result.updated;
      summary.customRolesSkipped += result.skippedCustom;

      console.log(
        `Organization "${org.name}" (${org.slug}): created=${result.created}, updated=${result.updated}, skippedCustom=${result.skippedCustom}`,
      );
    }

    console.log('--- Role Seed Summary ---');
    console.log(`Organizations processed: ${summary.organizationsProcessed}`);
    console.log(`Roles created:           ${summary.rolesCreated}`);
    console.log(`Roles updated:           ${summary.rolesUpdated}`);
    console.log(`Custom roles skipped:    ${summary.customRolesSkipped}`);
  } catch (error) {
    exitCode = 1;
    console.error('Role seeding failed:', error?.message || error);
  } finally {
    await prisma.$disconnect().catch((disconnectError) => {
      console.error('Failed to disconnect Prisma Client cleanly:', disconnectError?.message || disconnectError);
    });
  }

  if (exitCode !== 0) {
    process.exit(exitCode);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  DEFAULT_ROLE_SLUGS,
  OWNER_PERMISSIONS,
  ADMIN_PERMISSIONS,
  EDITOR_PERMISSIONS,
  VIEWER_PERMISSIONS,
  DEFAULT_ORGANIZATION_ROLES,
  seedDefaultRolesForOrganization,
};
