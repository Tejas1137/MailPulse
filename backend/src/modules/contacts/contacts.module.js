import { Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ContactListsController } from './contact-lists.controller';
import { ContactListsService } from './contact-lists.service';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';
import { CustomFieldsController } from './custom-fields.controller';
import { CustomFieldsService } from './custom-fields.service';
import { TagsController } from './tags.controller';
import { TagsService } from './tags.service';

@Module({
  controllers: [
    ContactsController,
    ContactListsController,
    TagsController,
    CustomFieldsController,
  ],
  providers: [
    ContactsService,
    ContactListsService,
    TagsService,
    CustomFieldsService,
    PermissionsGuard,
  ],
  exports: [
    ContactsService,
    ContactListsService,
    TagsService,
    CustomFieldsService,
  ],
})
export class ContactsModule {}
