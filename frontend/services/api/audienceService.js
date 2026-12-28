import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

function cleanOptionalString(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function buildContactPayload(input = {}, { isUpdate = false } = {}) {
  const payload = {};

  if (input.email !== undefined) {
    payload.email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : input.email;
  }

  for (const field of [
    'firstName',
    'lastName',
    'phone',
    'company',
    'jobTitle',
    'country',
    'timezone',
    'consentSource',
  ]) {
    if (input[field] !== undefined) {
      payload[field] = cleanOptionalString(input[field]);
    }
  }

  if (input.status !== undefined && input.status !== '') {
    payload.status = input.status;
  }

  if (input.consentStatus !== undefined && input.consentStatus !== '') {
    payload.consentStatus = input.consentStatus;
  }

  if (input.consentedAt !== undefined) {
    payload.consentedAt = input.consentedAt || null;
  }

  if (input.customFields !== undefined) {
    if (input.customFields === null) {
      payload.customFields = null;
    } else if (typeof input.customFields === 'object') {
      const cleaned = {};
      for (const [k, v] of Object.entries(input.customFields)) {
        if (v === undefined || (isUpdate && v === '')) {
          cleaned[k] = v === '' ? null : v;
        } else if (v !== '') {
          cleaned[k] = v;
        }
      }
      if (Object.keys(cleaned).length > 0 || isUpdate) {
        payload.customFields = Object.keys(cleaned).length > 0 ? cleaned : null;
      }
    }
  }

  return payload;
}

/* -------------------------------------------------------------------------- */
/* Contacts                                                                   */
/* -------------------------------------------------------------------------- */

export async function listContacts({
  page = 1,
  limit = 20,
  search,
  status,
  consentStatus,
  listId,
  tagId,
  sortBy = 'createdAt',
  sortOrder = 'desc',
} = {}) {
  const params = { page, limit, sortBy, sortOrder };

  if (typeof search === 'string' && search.trim().length > 0) {
    params.search = search.trim();
  }
  if (status && status !== 'ALL') {
    params.status = status;
  }
  if (consentStatus && consentStatus !== 'ALL') {
    params.consentStatus = consentStatus;
  }
  if (listId && listId !== 'ALL') {
    params.listId = listId;
  }
  if (tagId && tagId !== 'ALL') {
    params.tagId = tagId;
  }

  const response = await axiosInstance.get(API_ENDPOINTS.CONTACTS.LIST, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit, total: 0, totalPages: 0 },
    }
  );
}

export async function getContactById(contactId) {
  const response = await axiosInstance.get(API_ENDPOINTS.CONTACTS.DETAIL(contactId));
  return response.data?.data;
}

export async function createContact(input) {
  const payload = buildContactPayload(input, { isUpdate: false });
  const response = await axiosInstance.post(API_ENDPOINTS.CONTACTS.CREATE, payload);
  return response.data?.data;
}

export async function updateContact(contactId, input) {
  const payload = buildContactPayload(input, { isUpdate: true });
  const response = await axiosInstance.patch(API_ENDPOINTS.CONTACTS.UPDATE(contactId), payload);
  return response.data?.data;
}

export async function deleteContact(contactId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.CONTACTS.DELETE(contactId));
  return response.data?.data;
}

export async function assignTagsToContact(contactId, { tagId, tagIds } = {}) {
  const payload = {};
  if (tagId) payload.tagId = tagId;
  if (Array.isArray(tagIds) && tagIds.length > 0) payload.tagIds = tagIds;
  const response = await axiosInstance.post(API_ENDPOINTS.CONTACTS.ASSIGN_TAGS(contactId), payload);
  return response.data?.data;
}

export async function removeTagFromContact(contactId, tagId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.CONTACTS.REMOVE_TAG(contactId, tagId));
  return response.data?.data;
}

/* -------------------------------------------------------------------------- */
/* Contact Lists                                                              */
/* -------------------------------------------------------------------------- */

export async function listContactLists({ page = 1, limit = 20, search } = {}) {
  const params = { page, limit };
  if (typeof search === 'string' && search.trim().length > 0) {
    params.search = search.trim();
  }
  const response = await axiosInstance.get(API_ENDPOINTS.CONTACT_LISTS.LIST, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit, total: 0, totalPages: 0 },
    }
  );
}

export async function getContactListById(listId) {
  const response = await axiosInstance.get(API_ENDPOINTS.CONTACT_LISTS.DETAIL(listId));
  return response.data?.data;
}

export async function createContactList({ name, description }) {
  const payload = {
    name: typeof name === 'string' ? name.trim() : name,
  };
  if (description !== undefined) {
    payload.description = cleanOptionalString(description);
  }
  const response = await axiosInstance.post(API_ENDPOINTS.CONTACT_LISTS.CREATE, payload);
  return response.data?.data;
}

export async function updateContactList(listId, { name, description }) {
  const payload = {};
  if (name !== undefined) {
    payload.name = typeof name === 'string' ? name.trim() : name;
  }
  if (description !== undefined) {
    payload.description = cleanOptionalString(description);
  }
  const response = await axiosInstance.patch(API_ENDPOINTS.CONTACT_LISTS.UPDATE(listId), payload);
  return response.data?.data;
}

export async function deleteContactList(listId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.CONTACT_LISTS.DELETE(listId));
  return response.data?.data;
}

export async function assignContactsToList(listId, { contactId, contactIds } = {}) {
  const payload = {};
  if (contactId) payload.contactId = contactId;
  if (Array.isArray(contactIds) && contactIds.length > 0) payload.contactIds = contactIds;
  const response = await axiosInstance.post(
    API_ENDPOINTS.CONTACT_LISTS.ASSIGN_CONTACTS(listId),
    payload,
  );
  return response.data?.data;
}

export async function removeContactFromList(listId, contactId) {
  const response = await axiosInstance.delete(
    API_ENDPOINTS.CONTACT_LISTS.REMOVE_CONTACT(listId, contactId),
  );
  return response.data?.data;
}

/* -------------------------------------------------------------------------- */
/* Tags                                                                       */
/* -------------------------------------------------------------------------- */

export async function listTags() {
  const response = await axiosInstance.get(API_ENDPOINTS.TAGS.LIST);
  return response.data?.data || { items: [] };
}

export async function createTag({ name, color = '#4F46E5' }) {
  const response = await axiosInstance.post(API_ENDPOINTS.TAGS.CREATE, {
    name: typeof name === 'string' ? name.trim() : name,
    color,
  });
  return response.data?.data;
}

export async function updateTag(tagId, { name, color }) {
  const payload = {};
  if (name !== undefined) payload.name = typeof name === 'string' ? name.trim() : name;
  if (color !== undefined) payload.color = color;
  const response = await axiosInstance.patch(API_ENDPOINTS.TAGS.UPDATE(tagId), payload);
  return response.data?.data;
}

export async function deleteTag(tagId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.TAGS.DELETE(tagId));
  return response.data?.data;
}

/* -------------------------------------------------------------------------- */
/* Custom Fields                                                              */
/* -------------------------------------------------------------------------- */

export async function listCustomFields() {
  const response = await axiosInstance.get(API_ENDPOINTS.CUSTOM_FIELDS.LIST);
  return response.data?.data || { items: [] };
}

export async function createCustomField({ name, key, fieldType, options, isRequired = false }) {
  const payload = {
    name: typeof name === 'string' ? name.trim() : name,
    key: typeof key === 'string' ? key.trim().toLowerCase() : key,
    fieldType,
    isRequired: Boolean(isRequired),
  };
  if (fieldType === 'DROPDOWN') {
    payload.options = Array.isArray(options)
      ? options.map((o) => String(o).trim()).filter(Boolean)
      : [];
  }
  const response = await axiosInstance.post(API_ENDPOINTS.CUSTOM_FIELDS.CREATE, payload);
  return response.data?.data;
}

export async function updateCustomField(fieldId, { name, options, isRequired }) {
  const payload = {};
  if (name !== undefined) payload.name = typeof name === 'string' ? name.trim() : name;
  if (options !== undefined) {
    payload.options = Array.isArray(options)
      ? options.map((o) => String(o).trim()).filter(Boolean)
      : options;
  }
  if (isRequired !== undefined) payload.isRequired = Boolean(isRequired);
  const response = await axiosInstance.patch(API_ENDPOINTS.CUSTOM_FIELDS.UPDATE(fieldId), payload);
  return response.data?.data;
}

export async function deleteCustomField(fieldId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.CUSTOM_FIELDS.DELETE(fieldId));
  return response.data?.data;
}

/* -------------------------------------------------------------------------- */
/* Audience Overview Live Aggregates (server-backed counts, no fake numbers)  */
/* -------------------------------------------------------------------------- */

export async function fetchAudienceOverviewStats() {
  const [
    totalContactsRes,
    subscribedRes,
    pendingRes,
    unsubscribedRes,
    withdrawnRes,
    listsRes,
    tagsRes,
    customFieldsRes,
  ] = await Promise.all([
    listContacts({ page: 1, limit: 1 }),
    listContacts({ page: 1, limit: 1, status: 'SUBSCRIBED' }),
    listContacts({ page: 1, limit: 1, status: 'PENDING' }),
    listContacts({ page: 1, limit: 1, status: 'UNSUBSCRIBED' }),
    listContacts({ page: 1, limit: 1, consentStatus: 'WITHDRAWN' }),
    listContactLists({ page: 1, limit: 1 }),
    listTags(),
    listCustomFields(),
  ]);

  return {
    totalContacts: totalContactsRes.pagination?.total ?? 0,
    subscribedContacts: subscribedRes.pagination?.total ?? 0,
    pendingContacts: pendingRes.pagination?.total ?? 0,
    unsubscribedContacts: unsubscribedRes.pagination?.total ?? 0,
    withdrawnConsentContacts: withdrawnRes.pagination?.total ?? 0,
    totalLists: listsRes.pagination?.total ?? 0,
    totalTags: Array.isArray(tagsRes.items) ? tagsRes.items.length : 0,
    totalCustomFields: Array.isArray(customFieldsRes.items) ? customFieldsRes.items.length : 0,
  };
}
