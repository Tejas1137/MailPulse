import {
  Bind,
  Body,
  Controller,
  Delete,
  Dependencies,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ZodValidationPipe } from '../../common/utils/zod-validation.pipe';
import {
  createCustomFieldSchema,
  updateCustomFieldSchema,
  uuidParamSchema,
} from './contacts.schemas';
import { CustomFieldsService } from './custom-fields.service';

@ApiTags('Custom Fields')
@ApiBearerAuth('bearer')
@Controller('custom-fields')
@UseGuards(PermissionsGuard)
@Dependencies(CustomFieldsService)
export class CustomFieldsController {
  constructor(customFieldsService) {
    this.customFieldsService = customFieldsService;
  }

  @Get()
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List custom field definitions for the authenticated organization' })
  @ApiResponse({ status: 200, description: 'Custom field definitions list' })
  @Bind(CurrentUser())
  listCustomFields(currentUser) {
    return this.customFieldsService.listCustomFields(currentUser.organizationId);
  }

  @Post()
  @RequirePermissions('custom_fields.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a custom field definition' })
  @ApiResponse({ status: 201, description: 'Custom field definition created' })
  @ApiResponse({ status: 409, description: 'Field key already exists' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createCustomFieldSchema)))
  createCustomField(currentUser, body) {
    return this.customFieldsService.createCustomField(currentUser.organizationId, body);
  }

  @Patch(':fieldId')
  @RequirePermissions('custom_fields.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a custom field definition' })
  @ApiParam({ name: 'fieldId', description: 'UUID of the custom field definition' })
  @ApiResponse({ status: 200, description: 'Custom field updated' })
  @ApiResponse({ status: 404, description: 'Custom field not found' })
  @Bind(
    CurrentUser(),
    Param('fieldId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateCustomFieldSchema)),
  )
  updateCustomField(currentUser, fieldId, body) {
    return this.customFieldsService.updateCustomField(
      currentUser.organizationId,
      fieldId,
      body,
    );
  }

  @Delete(':fieldId')
  @RequirePermissions('custom_fields.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a custom field definition' })
  @ApiParam({ name: 'fieldId', description: 'UUID of the custom field definition' })
  @ApiResponse({ status: 200, description: 'Custom field deleted' })
  @ApiResponse({ status: 404, description: 'Custom field not found' })
  @Bind(CurrentUser(), Param('fieldId', new ZodValidationPipe(uuidParamSchema)))
  deleteCustomField(currentUser, fieldId) {
    return this.customFieldsService.deleteCustomField(
      currentUser.organizationId,
      fieldId,
    );
  }
}
