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
  Query,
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
  assignTagsToContactSchema,
  createContactSchema,
  listContactsQuerySchema,
  updateContactSchema,
  uuidParamSchema,
} from './contacts.schemas';
import { ContactsService } from './contacts.service';

@ApiTags('Contacts')
@ApiBearerAuth('bearer')
@Controller('contacts')
@UseGuards(PermissionsGuard)
@Dependencies(ContactsService)
export class ContactsController {
  constructor(contactsService) {
    this.contactsService = contactsService;
  }

  @Get()
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List contacts for the authenticated organization' })
  @ApiResponse({ status: 200, description: 'Paginated contacts list' })
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listContactsQuerySchema)))
  listContacts(currentUser, query) {
    return this.contactsService.listContacts(currentUser.organizationId, query);
  }

  @Post()
  @RequirePermissions('contacts.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a contact in the authenticated organization' })
  @ApiResponse({ status: 201, description: 'Contact created' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 409, description: 'Duplicate active contact email' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createContactSchema)))
  createContact(currentUser, body) {
    return this.contactsService.createContact(currentUser.organizationId, body);
  }

  @Get(':contactId')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a single contact with assigned lists and tags' })
  @ApiParam({ name: 'contactId', description: 'UUID of the contact' })
  @ApiResponse({ status: 200, description: 'Contact details' })
  @ApiResponse({ status: 404, description: 'Contact not found' })
  @Bind(CurrentUser(), Param('contactId', new ZodValidationPipe(uuidParamSchema)))
  getContactById(currentUser, contactId) {
    return this.contactsService.getContactById(currentUser.organizationId, contactId);
  }

  @Get(':contactId/activity')
  @RequirePermissions('contacts.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List paginated campaign engagement timeline for a contact' })
  @ApiParam({ name: 'contactId', description: 'UUID of the contact' })
  @Bind(
    CurrentUser(),
    Param('contactId', new ZodValidationPipe(uuidParamSchema)),
    Query(),
  )
  getContactActivity(currentUser, contactId, query) {
    return this.contactsService.getContactActivity(
      currentUser.organizationId,
      contactId,
      query || {},
    );
  }

  @Patch(':contactId')
  @RequirePermissions('contacts.update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a contact in the authenticated organization' })
  @ApiParam({ name: 'contactId', description: 'UUID of the contact' })
  @ApiResponse({ status: 200, description: 'Contact updated' })
  @ApiResponse({ status: 404, description: 'Contact not found' })
  @ApiResponse({ status: 409, description: 'Duplicate active contact email' })
  @Bind(
    CurrentUser(),
    Param('contactId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateContactSchema)),
  )
  updateContact(currentUser, contactId, body) {
    return this.contactsService.updateContact(
      currentUser.organizationId,
      contactId,
      body,
    );
  }

  @Delete(':contactId')
  @RequirePermissions('contacts.delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a contact in the authenticated organization' })
  @ApiParam({ name: 'contactId', description: 'UUID of the contact' })
  @ApiResponse({ status: 200, description: 'Contact soft-deleted' })
  @ApiResponse({ status: 404, description: 'Contact not found' })
  @Bind(CurrentUser(), Param('contactId', new ZodValidationPipe(uuidParamSchema)))
  deleteContact(currentUser, contactId) {
    return this.contactsService.deleteContact(currentUser.organizationId, contactId);
  }

  @Post(':contactId/tags')
  @RequirePermissions('tags.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Assign one or more tags to a contact' })
  @ApiParam({ name: 'contactId', description: 'UUID of the contact' })
  @ApiResponse({ status: 200, description: 'Tags assigned' })
  @ApiResponse({ status: 404, description: 'Contact or tag not found' })
  @Bind(
    CurrentUser(),
    Param('contactId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(assignTagsToContactSchema)),
  )
  assignTags(currentUser, contactId, body) {
    return this.contactsService.assignTagsToContact(
      currentUser.organizationId,
      contactId,
      body,
    );
  }

  @Delete(':contactId/tags/:tagId')
  @RequirePermissions('tags.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a tag from a contact' })
  @ApiParam({ name: 'contactId', description: 'UUID of the contact' })
  @ApiParam({ name: 'tagId', description: 'UUID of the tag' })
  @ApiResponse({ status: 200, description: 'Tag removed from contact' })
  @ApiResponse({ status: 404, description: 'Contact or tag assignment not found' })
  @Bind(
    CurrentUser(),
    Param('contactId', new ZodValidationPipe(uuidParamSchema)),
    Param('tagId', new ZodValidationPipe(uuidParamSchema)),
  )
  removeTag(currentUser, contactId, tagId) {
    return this.contactsService.removeTagFromContact(
      currentUser.organizationId,
      contactId,
      tagId,
    );
  }
}
