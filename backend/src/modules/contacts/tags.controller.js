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
  createTagSchema,
  updateTagSchema,
  uuidParamSchema,
} from './contacts.schemas';
import { TagsService } from './tags.service';

@ApiTags('Tags')
@ApiBearerAuth('bearer')
@Controller('tags')
@UseGuards(PermissionsGuard)
@Dependencies(TagsService)
export class TagsController {
  constructor(tagsService) {
    this.tagsService = tagsService;
  }

  @Get()
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List tags for the authenticated organization' })
  @ApiResponse({ status: 200, description: 'Tags list' })
  @Bind(CurrentUser())
  listTags(currentUser) {
    return this.tagsService.listTags(currentUser.organizationId);
  }

  @Post()
  @RequirePermissions('tags.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a tag' })
  @ApiResponse({ status: 201, description: 'Tag created' })
  @ApiResponse({ status: 409, description: 'Tag name already exists' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createTagSchema)))
  createTag(currentUser, body) {
    return this.tagsService.createTag(currentUser.organizationId, body);
  }

  @Patch(':tagId')
  @RequirePermissions('tags.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a tag' })
  @ApiParam({ name: 'tagId', description: 'UUID of the tag' })
  @ApiResponse({ status: 200, description: 'Tag updated' })
  @ApiResponse({ status: 404, description: 'Tag not found' })
  @Bind(
    CurrentUser(),
    Param('tagId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateTagSchema)),
  )
  updateTag(currentUser, tagId, body) {
    return this.tagsService.updateTag(currentUser.organizationId, tagId, body);
  }

  @Delete(':tagId')
  @RequirePermissions('tags.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a tag' })
  @ApiParam({ name: 'tagId', description: 'UUID of the tag' })
  @ApiResponse({ status: 200, description: 'Tag deleted' })
  @ApiResponse({ status: 404, description: 'Tag not found' })
  @Bind(CurrentUser(), Param('tagId', new ZodValidationPipe(uuidParamSchema)))
  deleteTag(currentUser, tagId) {
    return this.tagsService.deleteTag(currentUser.organizationId, tagId);
  }
}
