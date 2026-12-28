import {
  ConflictException,
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

const TAG_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  name: true,
  color: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      assignments: {
        where: {
          contact: { deletedAt: null },
        },
      },
    },
  },
});

function formatTag(row) {
  if (!row) return row;
  const { _count, ...base } = row;
  return {
    ...base,
    contactCount: _count?.assignments ?? 0,
  };
}

@Injectable()
@Dependencies(PrismaService)
export class TagsService {
  constructor(prismaService) {
    this.prisma = prismaService;
  }

  async listTags(organizationId) {
    const rows = await this.prisma.tag.findMany({
      where: { organizationId },
      select: TAG_SELECT,
      orderBy: [{ name: 'asc' }],
    });

    return {
      items: rows.map(formatTag),
    };
  }

  async createTag(organizationId, dto) {
    const existing = await this.prisma.tag.findFirst({
      where: { organizationId, name: dto.name },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('A tag with this name already exists in this organization.');
    }

    const created = await this.prisma.tag.create({
      data: {
        organizationId,
        name: dto.name,
        color: dto.color || '#4F46E5',
      },
      select: TAG_SELECT,
    });

    return formatTag(created);
  }

  async updateTag(organizationId, tagId, dto) {
    const existing = await this.prisma.tag.findFirst({
      where: { id: tagId, organizationId },
      select: { id: true, name: true },
    });

    if (!existing) {
      throw new NotFoundException('Tag not found.');
    }

    if (dto.name !== undefined && dto.name !== existing.name) {
      const duplicate = await this.prisma.tag.findFirst({
        where: {
          organizationId,
          name: dto.name,
          NOT: { id: tagId },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException('Another tag with this name already exists.');
      }
    }

    const data = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.color !== undefined) data.color = dto.color;

    const updated = await this.prisma.tag.update({
      where: { id: existing.id },
      data,
      select: TAG_SELECT,
    });

    return formatTag(updated);
  }

  async deleteTag(organizationId, tagId) {
    const existing = await this.prisma.tag.findFirst({
      where: { id: tagId, organizationId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Tag not found.');
    }

    await this.prisma.tag.delete({
      where: { id: existing.id },
    });

    return {
      deleted: true,
      tagId: existing.id,
    };
  }
}
