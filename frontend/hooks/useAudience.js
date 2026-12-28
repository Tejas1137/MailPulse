'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  assignContactsToList,
  assignTagsToContact,
  createContact,
  createContactList,
  createCustomField,
  createTag,
  deleteContact,
  deleteContactList,
  deleteCustomField,
  deleteTag,
  fetchAudienceOverviewStats,
  getContactById,
  getContactListById,
  listContactLists,
  listContacts,
  listCustomFields,
  listTags,
  removeContactFromList,
  removeTagFromContact,
  updateContact,
  updateContactList,
  updateCustomField,
  updateTag,
} from '@/services/api/audienceService';

export const AUDIENCE_QUERY_KEYS = {
  overview: ['audience', 'overview'],
  contacts: ['contacts'],
  contactsList: (filters) => ['contacts', 'list', filters],
  contactDetail: (contactId) => ['contacts', 'detail', contactId],
  lists: ['contact-lists'],
  listsList: (filters) => ['contact-lists', 'list', filters],
  listDetail: (listId) => ['contact-lists', 'detail', listId],
  tags: ['tags'],
  customFields: ['custom-fields'],
};

/* -------------------------------------------------------------------------- */
/* Overview                                                                   */
/* -------------------------------------------------------------------------- */

export function useAudienceOverviewStats(options = {}) {
  return useQuery({
    queryKey: AUDIENCE_QUERY_KEYS.overview,
    queryFn: fetchAudienceOverviewStats,
    staleTime: 30000,
    ...options,
  });
}

/* -------------------------------------------------------------------------- */
/* Contacts                                                                   */
/* -------------------------------------------------------------------------- */

export function useContactsList(filters = {}, options = {}) {
  return useQuery({
    queryKey: AUDIENCE_QUERY_KEYS.contactsList(filters),
    queryFn: () => listContacts(filters),
    placeholderData: (previousData) => previousData,
    ...options,
  });
}

export function useContactDetail(contactId, options = {}) {
  return useQuery({
    queryKey: AUDIENCE_QUERY_KEYS.contactDetail(contactId),
    queryFn: () => getContactById(contactId),
    enabled: Boolean(contactId),
    ...options,
  });
}

export function useCreateContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => createContact(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.lists });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}

export function useUpdateContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contactId, payload }) => updateContact(contactId, payload),
    onSuccess: (updated, variables) => {
      const id = updated?.id || variables?.contactId;
      if (id && updated) {
        queryClient.setQueryData(AUDIENCE_QUERY_KEYS.contactDetail(id), updated);
      }
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}

export function useDeleteContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contactId) => deleteContact(contactId),
    onSuccess: (_data, contactId) => {
      queryClient.removeQueries({ queryKey: AUDIENCE_QUERY_KEYS.contactDetail(contactId) });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.lists });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.tags });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}

export function useAssignTagsToContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contactId, tagId, tagIds }) =>
      assignTagsToContact(contactId, { tagId, tagIds }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: AUDIENCE_QUERY_KEYS.contactDetail(variables.contactId),
      });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.tags });
    },
  });
}

export function useRemoveTagFromContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contactId, tagId }) => removeTagFromContact(contactId, tagId),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: AUDIENCE_QUERY_KEYS.contactDetail(variables.contactId),
      });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.tags });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Contact Lists                                                              */
/* -------------------------------------------------------------------------- */

export function useContactLists(filters = {}, options = {}) {
  return useQuery({
    queryKey: AUDIENCE_QUERY_KEYS.listsList(filters),
    queryFn: () => listContactLists(filters),
    placeholderData: (previousData) => previousData,
    ...options,
  });
}

export function useContactListDetail(listId, options = {}) {
  return useQuery({
    queryKey: AUDIENCE_QUERY_KEYS.listDetail(listId),
    queryFn: () => getContactListById(listId),
    enabled: Boolean(listId),
    ...options,
  });
}

export function useCreateContactList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => createContactList(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.lists });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}

export function useUpdateContactList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, payload }) => updateContactList(listId, payload),
    onSuccess: (updated, variables) => {
      const id = updated?.id || variables?.listId;
      if (id && updated) {
        queryClient.setQueryData(AUDIENCE_QUERY_KEYS.listDetail(id), updated);
      }
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.lists });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
    },
  });
}

export function useDeleteContactList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (listId) => deleteContactList(listId),
    onSuccess: (_data, listId) => {
      queryClient.removeQueries({ queryKey: AUDIENCE_QUERY_KEYS.listDetail(listId) });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.lists });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}

export function useAssignContactsToList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, contactId, contactIds }) =>
      assignContactsToList(listId, { contactId, contactIds }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.lists });
      queryClient.invalidateQueries({
        queryKey: AUDIENCE_QUERY_KEYS.listDetail(variables.listId),
      });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
    },
  });
}

export function useRemoveContactFromList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, contactId }) => removeContactFromList(listId, contactId),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.lists });
      queryClient.invalidateQueries({
        queryKey: AUDIENCE_QUERY_KEYS.listDetail(variables.listId),
      });
      queryClient.invalidateQueries({
        queryKey: AUDIENCE_QUERY_KEYS.contactDetail(variables.contactId),
      });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Tags                                                                       */
/* -------------------------------------------------------------------------- */

export function useTagsList(options = {}) {
  return useQuery({
    queryKey: AUDIENCE_QUERY_KEYS.tags,
    queryFn: listTags,
    ...options,
  });
}

export function useCreateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => createTag(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.tags });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}

export function useUpdateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ tagId, payload }) => updateTag(tagId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.tags });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
    },
  });
}

export function useDeleteTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tagId) => deleteTag(tagId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.tags });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.contacts });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Custom Fields                                                              */
/* -------------------------------------------------------------------------- */

export function useCustomFieldsList(options = {}) {
  return useQuery({
    queryKey: AUDIENCE_QUERY_KEYS.customFields,
    queryFn: listCustomFields,
    ...options,
  });
}

export function useCreateCustomField() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload) => createCustomField(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.customFields });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}

export function useUpdateCustomField() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ fieldId, payload }) => updateCustomField(fieldId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.customFields });
    },
  });
}

export function useDeleteCustomField() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fieldId) => deleteCustomField(fieldId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.customFields });
      queryClient.invalidateQueries({ queryKey: AUDIENCE_QUERY_KEYS.overview });
    },
  });
}
