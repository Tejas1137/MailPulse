import {
  BadRequestException,
  ConflictException,
  Dependencies,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

const CUSTOM_FIELD_SELECT = Object.freeze({
  id: true,
  organizationId: true,
  name: true,
  key: true,
  fieldType: true,
  options: true,
  isRequired: true,
  createdAt: true,
  updatedAt: true,
});

@Injectable()
@Dependencies(PrismaService)
export class CustomFieldsService {
  constructor(prismaService) {
    this.prisma = prismaService;
  }

  async listCustomFields(organizationId) {
    const items = await this.prisma.customFieldDefinition.findMany({
      where: { organizationId },
      select: CUSTOM_FIELD_SELECT,
      orderBy: [{ createdAt: 'asc' }],
    });

    return { items };
  }

  async createCustomField(organizationId, dto) {
    const existing = await this.prisma.customFieldDefinition.findFirst({
      where: { organizationId, key: dto.key },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(
        'A custom field with this key already exists in this organization.',
      );
    }

    return this.prisma.customFieldDefinition.create({
      data: {
        organizationId,
        name: dto.name,
        key: dto.key,
        fieldType: dto.fieldType,
        options: dto.fieldType === 'DROPDOWN' ? dto.options : null,
        isRequired: Boolean(dto.isRequired),
      },
      select: CUSTOM_FIELD_SELECT,
    });
  }

  async updateCustomField(organizationId, fieldId, dto) {
    const existing = await this.prisma.customFieldDefinition.findFirst({
      where: { id: fieldId, organizationId },
      select: { id: true, fieldType: true },
    });

    if (!existing) {
      throw new NotFoundException('Custom field not found.');
    }

    if (dto.options !== undefined) {
      if (existing.fieldType !== 'DROPDOWN' && dto.options && dto.options.length > 0) {
        throw new BadRequestException('Options can only be configured for DROPDOWN fields.');
      }
      if (existing.fieldType === 'DROPDOWN' && (!dto.options || dto.options.length === 0)) {
        throw new BadRequestException('Dropdown fields must define at least one option.');
      }
    }

    const data = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.options !== undefined) {
      data.options = existing.fieldType === 'DROPDOWN' ? dto.options : null;
    }
    if (dto.isRequired !== undefined) data.isRequired = dto.isRequired;

    return this.prisma.customFieldDefinition.update({
      where: { id: existing.id },
      data,
      select: CUSTOM_FIELD_SELECT,
    });
  }

  async deleteCustomField(organizationId, fieldId) {
    const existing = await this.prisma.customFieldDefinition.findFirst({
      where: { id: fieldId, organizationId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Custom field not found.');
    }

    await this.prisma.customFieldDefinition.delete({
      where: { id: existing.id },
    });

    return {
      deleted: true,
      fieldId: existing.id,
    };
  }
}
