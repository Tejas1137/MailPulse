import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

export async function getSegmentFields() {
  const response = await axiosInstance.get(API_ENDPOINTS.SEGMENTS.FIELDS);
  return response.data?.data || { fields: [], engagementAvailable: false };
}

export async function listSegments({ page = 1, limit = 20, search, matchType } = {}) {
  const params = { page, limit };
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  if (matchType && matchType !== 'ALL_TYPES') params.matchType = matchType;

  const response = await axiosInstance.get(API_ENDPOINTS.SEGMENTS.LIST, { params });
  return (
    response.data?.data || {
      items: [],
      pagination: { page: 1, limit, total: 0, totalPages: 0 },
    }
  );
}

export async function getSegmentById(segmentId) {
  const response = await axiosInstance.get(API_ENDPOINTS.SEGMENTS.DETAIL(segmentId));
  return response.data?.data;
}

export async function createSegment(payload) {
  const response = await axiosInstance.post(API_ENDPOINTS.SEGMENTS.CREATE, payload);
  return response.data?.data;
}

export async function updateSegment(segmentId, payload) {
  const response = await axiosInstance.patch(API_ENDPOINTS.SEGMENTS.UPDATE(segmentId), payload);
  return response.data?.data;
}

export async function duplicateSegment(segmentId) {
  const response = await axiosInstance.post(API_ENDPOINTS.SEGMENTS.DUPLICATE(segmentId));
  return response.data?.data;
}

export async function deleteSegment(segmentId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.SEGMENTS.DELETE(segmentId));
  return response.data?.data;
}

export async function previewSegment({
  filterConfig,
  page = 1,
  limit = 10,
  search,
  eligibleOnly = false,
  includeCatchAll = true,
}) {
  const payload = {
    filterConfig,
    page,
    limit,
    eligibleOnly: Boolean(eligibleOnly),
    includeCatchAll: Boolean(includeCatchAll),
  };
  if (typeof search === 'string' && search.trim()) {
    payload.search = search.trim();
  }
  const response = await axiosInstance.post(API_ENDPOINTS.SEGMENTS.PREVIEW, payload);
  return response.data?.data;
}

export async function getSegmentCount(segmentId) {
  const response = await axiosInstance.get(API_ENDPOINTS.SEGMENTS.COUNT(segmentId));
  return response.data?.data;
}

export async function getSegmentContacts(
  segmentId,
  { page = 1, limit = 20, search, eligibleOnly = false, includeCatchAll = true } = {},
) {
  const params = {
    page,
    limit,
    eligibleOnly: Boolean(eligibleOnly),
    includeCatchAll: Boolean(includeCatchAll),
  };
  if (typeof search === 'string' && search.trim()) params.search = search.trim();
  const response = await axiosInstance.get(API_ENDPOINTS.SEGMENTS.CONTACTS(segmentId), { params });
  return response.data?.data;
}
