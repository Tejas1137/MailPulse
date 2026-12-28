import { Dependencies, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { normalizeEmail } from '../contacts/contacts.schemas';

@Injectable()
@Dependencies(PrismaService)
export class SuppressionService {
  constructor(prismaService) {
    this.prisma = prismaService;
  }

  async isSuppressed(organizationId, email) {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) return null;
    return this.prisma.organizationSuppression.findUnique({
      where: {
        organizationId_normalizedEmail: {
          organizationId,
          normalizedEmail,
        },
      },
      select: {
        id: true,
        reason: true,
        source: true,
        createdAt: true,
      },
    });
  }

  async addSuppression(db, { organizationId, email, reason, source }) {
    const client = db || this.prisma;
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) return null;

    return client.organizationSuppression.upsert({
      where: {
        organizationId_normalizedEmail: {
          organizationId,
          normalizedEmail,
        },
      },
      update: {
        reason,
        source: String(source || 'system').slice(0, 120),
      },
      create: {
        organizationId,
        normalizedEmail,
        reason,
        source: String(source || 'system').slice(0, 120),
      },
    });
  }
}
