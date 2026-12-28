'use strict';

/**
 * Centralized Permission Structure for Organization Roles
 * -------------------------------------------------------
 * Every role stores the exact same set of domain keys and action flags so
 * backend authorization checks remain consistent and predictable:
 *
 * - dashboard:     { view }
 * - contacts:      { view, read, create, update, delete, import, export }
 * - contact_lists: { read, manage }
 * - segments:      { read, manage }
 * - tags:          { manage }
 * - custom_fields: { manage }
 * - campaigns:     { view, read, create, update, delete, manage, send, schedule }
 * - templates:     { view, create, update, delete }
 * - automations:   { view, create, update, delete, toggle }
 * - forms:         { view, create, update, delete, publish, submissions: { view, export } }
 * - reports:       { view, export }
 * - team:          { view, invite, updateRole, remove }
 * - organization:  { view, updateSettings, manageBilling, transferOwnership, delete }
 *
 * Rules:
 * - All 4 default roles are organization-scoped (organizationId is NEVER null)
 *   and marked with isSystem = true.
 * - Custom roles created by organizations have isSystem = false and are never
 *   overwritten by this helper.
 *
 * Note: Written in CommonJS for direct compatibility with both plain Node.js
 * (`prisma/seed.js`) and Babel-compiled NestJS modules (`dist/`).
 */
const DEFAULT_ROLE_SLUGS = Object.freeze({
  OWNER: 'owner',
  ADMIN: 'admin',
  EDITOR: 'editor',
  VIEWER: 'viewer',
});

const OWNER_PERMISSIONS = Object.freeze({
  dashboard: {
    view: true,
  },
  contacts: {
    view: true,
    read: true,
    create: true,
    update: true,
    delete: true,
    import: true,
    export: true,
  },
  contact_lists: {
    read: true,
    manage: true,
  },
  segments: {
    read: true,
    manage: true,
  },
  tags: {
    manage: true,
  },
  custom_fields: {
    manage: true,
  },
  campaigns: {
    view: true,
    read: true,
    create: true,
    update: true,
    delete: true,
    manage: true,
    send: true,
    schedule: true,
  },
  templates: {
    view: true,
    create: true,
    update: true,
    delete: true,
  },
  automations: {
    view: true,
    create: true,
    update: true,
    delete: true,
    toggle: true,
  },
  forms: {
    view: true,
    create: true,
    update: true,
    delete: true,
    publish: true,
    submissions: {
      view: true,
      export: true,
    },
  },
  developer: {
    apiKeys: {
      view: true,
      create: true,
      revoke: true,
    },
    webhooks: {
      view: true,
      manage: true,
      deliveries: true,
      replay: true,
    },
  },
  reports: {
    view: true,
    export: true,
  },
  team: {
    view: true,
    invite: true,
    updateRole: true,
    remove: true,
  },
  organization: {
    view: true,
    updateSettings: true,
    manageBilling: true,
    transferOwnership: true,
    delete: true,
  },
});

const ADMIN_PERMISSIONS = Object.freeze({
  dashboard: {
    view: true,
  },
  contacts: {
    view: true,
    read: true,
    create: true,
    update: true,
    delete: true,
    import: true,
    export: true,
  },
  contact_lists: {
    read: true,
    manage: true,
  },
  segments: {
    read: true,
    manage: true,
  },
  tags: {
    manage: true,
  },
  custom_fields: {
    manage: true,
  },
  campaigns: {
    view: true,
    read: true,
    create: true,
    update: true,
    delete: true,
    manage: true,
    send: true,
    schedule: true,
  },
  templates: {
    view: true,
    create: true,
    update: true,
    delete: true,
  },
  automations: {
    view: true,
    create: true,
    update: true,
    delete: true,
    toggle: true,
  },
  forms: {
    view: true,
    create: true,
    update: true,
    delete: true,
    publish: true,
    submissions: {
      view: true,
      export: true,
    },
  },
  developer: {
    apiKeys: {
      view: true,
      create: true,
      revoke: true,
    },
    webhooks: {
      view: true,
      manage: true,
      deliveries: true,
      replay: true,
    },
  },
  reports: {
    view: true,
    export: true,
  },
  team: {
    view: true,
    invite: true,
    updateRole: true,
    remove: true,
  },
  organization: {
    view: true,
    updateSettings: true,
    manageBilling: false,
    transferOwnership: false,
    delete: false,
  },
});

const EDITOR_PERMISSIONS = Object.freeze({
  dashboard: {
    view: true,
  },
  contacts: {
    view: true,
    read: true,
    create: true,
    update: true,
    delete: false,
    import: true,
    export: true,
  },
  contact_lists: {
    read: true,
    manage: true,
  },
  segments: {
    read: true,
    manage: true,
  },
  tags: {
    manage: true,
  },
  custom_fields: {
    manage: false,
  },
  campaigns: {
    view: true,
    read: true,
    create: true,
    update: true,
    delete: false,
    manage: true,
    send: true,
    schedule: true,
  },
  templates: {
    view: true,
    create: true,
    update: true,
    delete: false,
  },
  automations: {
    view: true,
    create: true,
    update: true,
    delete: false,
    toggle: true,
  },
  forms: {
    view: true,
    create: true,
    update: true,
    delete: false,
    publish: true,
    submissions: {
      view: true,
      export: true,
    },
  },
  developer: {
    apiKeys: {
      view: false,
      create: false,
      revoke: false,
    },
    webhooks: {
      view: false,
      manage: false,
      deliveries: false,
      replay: false,
    },
  },
  reports: {
    view: true,
    export: true,
  },
  team: {
    view: true,
    invite: false,
    updateRole: false,
    remove: false,
  },
  organization: {
    view: true,
    updateSettings: false,
    manageBilling: false,
    transferOwnership: false,
    delete: false,
  },
});

const VIEWER_PERMISSIONS = Object.freeze({
  dashboard: {
    view: true,
  },
  contacts: {
    view: true,
    read: true,
    create: false,
    update: false,
    delete: false,
    import: false,
    export: false,
  },
  contact_lists: {
    read: true,
    manage: false,
  },
  segments: {
    read: true,
    manage: false,
  },
  tags: {
    manage: false,
  },
  custom_fields: {
    manage: false,
  },
  campaigns: {
    view: true,
    read: true,
    create: false,
    update: false,
    delete: false,
    manage: false,
    send: false,
    schedule: false,
  },
  templates: {
    view: true,
    create: false,
    update: false,
    delete: false,
  },
  automations: {
    view: true,
    create: false,
    update: false,
    delete: false,
    toggle: false,
  },
  forms: {
    view: true,
    create: false,
    update: false,
    delete: false,
    publish: false,
    submissions: {
      view: true,
      export: false,
    },
  },
  developer: {
    apiKeys: {
      view: false,
      create: false,
      revoke: false,
    },
    webhooks: {
      view: false,
      manage: false,
      deliveries: false,
      replay: false,
    },
  },
  reports: {
    view: true,
    export: false,
  },
  team: {
    view: true,
    invite: false,
    updateRole: false,
    remove: false,
  },
  organization: {
    view: true,
    updateSettings: false,
    manageBilling: false,
    transferOwnership: false,
    delete: false,
  },
});

const DEFAULT_ORGANIZATION_ROLES = Object.freeze([
  {
    slug: DEFAULT_ROLE_SLUGS.OWNER,
    name: 'Owner',
    description: 'Full organization ownership and administrative control.',
    isSystem: true,
    permissions: OWNER_PERMISSIONS,
  },
  {
    slug: DEFAULT_ROLE_SLUGS.ADMIN,
    name: 'Admin',
    description:
      'Manages organization settings, team members, and all marketing operations excluding owner-only actions.',
    isSystem: true,
    permissions: ADMIN_PERMISSIONS,
  },
  {
    slug: DEFAULT_ROLE_SLUGS.EDITOR,
    name: 'Editor',
    description:
      'Creates, edits, and operates campaigns, contacts, templates, automations, and reports.',
    isSystem: true,
    permissions: EDITOR_PERMISSIONS,
  },
  {
    slug: DEFAULT_ROLE_SLUGS.VIEWER,
    name: 'Viewer',
    description: 'Read-only access to dashboards, marketing assets, reports, and organization info.',
    isSystem: true,
    permissions: VIEWER_PERMISSIONS,
  },
]);

/**
 * Seeds the four default system roles for a single organization.
 * Accepts either a PrismaClient or a Prisma transaction client (`tx`).
 * Does not create or disconnect PrismaClient, and never overwrites custom roles.
 *
 * @param {import('@prisma/client').PrismaClient} db - PrismaClient or transaction client.
 * @param {string} organizationId - Non-null UUID of the target organization.
 * @returns {Promise<{ created: number, updated: number, skippedCustom: number, roles: Record<string, object> }>}
 */
async function seedDefaultRolesForOrganization(db, organizationId) {
  if (!db || !db.role) {
    throw new Error('A valid PrismaClient or transaction client must be provided.');
  }

  if (!organizationId || typeof organizationId !== 'string') {
    throw new Error('organizationId must be a non-empty string when seeding default roles.');
  }

  let created = 0;
  let updated = 0;
  let skippedCustom = 0;
  const roles = {};

  for (const roleDef of DEFAULT_ORGANIZATION_ROLES) {
    const uniqueKey = {
      organizationId_slug: {
        organizationId,
        slug: roleDef.slug,
      },
    };

    const existingRole = await db.role.findUnique({
      where: uniqueKey,
      select: { id: true, slug: true, isSystem: true },
    });

    // Preserve any organization-defined custom role that shares a default slug.
    if (existingRole && !existingRole.isSystem) {
      skippedCustom += 1;
      roles[roleDef.slug] = existingRole;
      continue;
    }

    const savedRole = await db.role.upsert({
      where: uniqueKey,
      update: {
        name: roleDef.name,
        description: roleDef.description,
        permissions: roleDef.permissions,
        isSystem: true,
      },
      create: {
        organizationId,
        name: roleDef.name,
        slug: roleDef.slug,
        description: roleDef.description,
        permissions: roleDef.permissions,
        isSystem: true,
      },
    });

    if (existingRole) {
      updated += 1;
    } else {
      created += 1;
    }

    roles[roleDef.slug] = savedRole;
  }

  return { created, updated, skippedCustom, roles };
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
