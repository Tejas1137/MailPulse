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
  assignContactsToListSchema,
  createContactListSchema,
  listContactListsQuerySchema,
  updateContactListSchema,
  uuidParamSchema,
} from './contacts.schemas';
import { ContactListsService } from './contact-lists.service';

@ApiTags('Contact Lists')
@ApiBearerAuth('bearer')
@Controller('contact-lists')
@UseGuards(PermissionsGuard)
@Dependencies(ContactListsService)
export class ContactListsController {
  constructor(contactListsService) {
    this.contactListsService = contactListsService;
  }

  @Get()
  @RequirePermissions('contact_lists.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List contact lists for the authenticated organization' })
  @ApiResponse({ status: 200, description: 'Paginated contact lists' })
  @Bind(CurrentUser(), Query(new ZodValidationPipe(listContactListsQuerySchema)))
  listContactLists(currentUser, query) {
    return this.contactListsService.listContactLists(currentUser.organizationId, query);
  }

  @Post()
  @RequirePermissions('contact_lists.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a contact list' })
  @ApiResponse({ status: 201, description: 'Contact list created' })
  @Bind(CurrentUser(), Body(new ZodValidationPipe(createContactListSchema)))
  createContactList(currentUser, body) {
    return this.contactListsService.createContactList(currentUser.organizationId, body);
  }

  @Get(':listId')
  @RequirePermissions('contact_lists.read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a single contact list by ID' })
  @ApiParam({ name: 'listId', description: 'UUID of the contact list' })
  @ApiResponse({ status: 200, description: 'Contact list details' })
  @ApiResponse({ status: 404, description: 'Contact list not found' })
  @Bind(CurrentUser(), Param('listId', new ZodValidationPipe(uuidParamSchema)))
  getContactListById(currentUser, listId) {
    return this.contactListsService.getContactListById(currentUser.organizationId, listId);
  }

  @Patch(':listId')
  @RequirePermissions('contact_lists.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a contact list' })
  @ApiParam({ name: 'listId', description: 'UUID of the contact list' })
  @ApiResponse({ status: 200, description: 'Contact list updated' })
  @ApiResponse({ status: 404, description: 'Contact list not found' })
  @Bind(
    CurrentUser(),
    Param('listId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(updateContactListSchema)),
  )
  updateContactList(currentUser, listId, body) {
    return this.contactListsService.updateContactList(
      currentUser.organizationId,
      listId,
      body,
    );
  }

  @Delete(':listId')
  @RequirePermissions('contact_lists.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a contact list' })
  @ApiParam({ name: 'listId', description: 'UUID of the contact list' })
  @ApiResponse({ status: 200, description: 'Contact list soft-deleted' })
  @ApiResponse({ status: 404, description: 'Contact list not found' })
  @Bind(CurrentUser(), Param('listId', new ZodValidationPipe(uuidParamSchema)))
  deleteContactList(currentUser, listId) {
    return this.contactListsService.deleteContactList(currentUser.organizationId, listId);
  }

  @Post(':listId/contacts')
  @RequirePermissions('contact_lists.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Assign one or more contacts to a list' })
  @ApiParam({ name: 'listId', description: 'UUID of the contact list' })
  @ApiResponse({ status: 200, description: 'Contacts assigned to list' })
  @ApiResponse({ status: 404, description: 'List or contact not found' })
  @Bind(
    CurrentUser(),
    Param('listId', new ZodValidationPipe(uuidParamSchema)),
    Body(new ZodValidationPipe(assignContactsToListSchema)),
  )
  assignContacts(currentUser, listId, body) {
    return this.contactListsService.assignContactsToList(
      currentUser.organizationId,
      listId,
      body,
    );
  }

  @Delete(':listId/contacts/:contactId')
  @RequirePermissions('contact_lists.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a contact from a list' })
  @ApiParam({ name: 'listId', description: 'UUID of the contact list' })
  @ApiParam({ name: 'contactId', description: 'UUID of the contact' })
  @ApiResponse({ status: 200, description: 'Contact removed from list' })
  @ApiResponse({ status: 404, description: 'List or membership not found' })
  @Bind(
    CurrentUser(),
    Param('listId', new ZodValidationPipe(uuidParamSchema)),
    Param('contactId', new ZodValidationPipe(uuidParamSchema)),
  )
  removeContact(currentUser, listId, contactId) {
    return this.contactListsService.removeContactFromList(
      currentUser.organizationId,
      listId,
      contactId,
    );
  }
}
