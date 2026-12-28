import axiosInstance from './axiosInstance';
import { API_ENDPOINTS } from './apiEndpoints';

/**
 * Lists email templates for the authenticated organization.
 * Supports pagination, search, status filtering, and starter filtering.
 */
export async function listTemplates({ page = 1, limit = 12, search, status, isStarter } = {}) {
  const params = { page, limit };

  if (typeof search === 'string' && search.trim().length > 0) {
    params.search = search.trim();
  }

  if (status === 'DRAFT' || status === 'PUBLISHED' || status === 'ARCHIVED') {
    params.status = status;
  }

  if (typeof isStarter === 'boolean') {
    params.isStarter = isStarter;
  }

  const response = await axiosInstance.get(API_ENDPOINTS.TEMPLATES.LIST, { params });
  return response.data?.data || {
    items: [],
    pagination: { page: 1, limit, total: 0, totalPages: 0 },
  };
}

/**
 * Creates a new email template with server-side MJML compilation.
 * Strictly sends only backend-supported fields; never sends organizationId or compiledHtml.
 */
export async function createTemplate({
  name,
  subject,
  previewText,
  status = 'DRAFT',
  designJson,
  thumbnailUrl,
}) {
  const payload = {
    name: typeof name === 'string' ? name.trim() : '',
    status,
    designJson,
  };

  if (subject !== undefined) {
    payload.subject =
      typeof subject === 'string' && subject.trim().length > 0 ? subject.trim() : null;
  }

  if (previewText !== undefined) {
    payload.previewText =
      typeof previewText === 'string' && previewText.trim().length > 0
        ? previewText.trim()
        : null;
  }

  if (thumbnailUrl !== undefined) {
    payload.thumbnailUrl =
      typeof thumbnailUrl === 'string' && thumbnailUrl.trim().length > 0
        ? thumbnailUrl.trim()
        : null;
  }

  const response = await axiosInstance.post(API_ENDPOINTS.TEMPLATES.CREATE, payload);
  return response.data?.data;
}

/**
 * Retrieves a single email template including designJson, compiledHtml, and plainText.
 */
export async function getTemplateById(templateId) {
  const response = await axiosInstance.get(API_ENDPOINTS.TEMPLATES.DETAIL(templateId));
  return response.data?.data;
}

/**
 * Updates an existing email template.
 * Strictly sends only backend-supported fields; never sends organizationId or compiledHtml.
 */
export async function updateTemplate(
  templateId,
  { name, subject, previewText, status, designJson, thumbnailUrl } = {},
) {
  const payload = {};

  if (name !== undefined) {
    payload.name = typeof name === 'string' ? name.trim() : name;
  }

  if (subject !== undefined) {
    payload.subject =
      typeof subject === 'string' && subject.trim().length > 0 ? subject.trim() : null;
  }

  if (previewText !== undefined) {
    payload.previewText =
      typeof previewText === 'string' && previewText.trim().length > 0
        ? previewText.trim()
        : null;
  }

  if (status !== undefined) {
    payload.status = status;
  }

  if (designJson !== undefined) {
    payload.designJson = designJson;
  }

  if (thumbnailUrl !== undefined) {
    payload.thumbnailUrl =
      typeof thumbnailUrl === 'string' && thumbnailUrl.trim().length > 0
        ? thumbnailUrl.trim()
        : null;
  }

  const response = await axiosInstance.patch(API_ENDPOINTS.TEMPLATES.UPDATE(templateId), payload);
  return response.data?.data;
}

/**
 * Duplicates an existing template inside the authenticated organization as DRAFT.
 */
export async function duplicateTemplate(templateId) {
  const response = await axiosInstance.post(API_ENDPOINTS.TEMPLATES.DUPLICATE(templateId));
  return response.data?.data;
}

/**
 * Soft deletes an email template inside the authenticated organization.
 */
export async function deleteTemplate(templateId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.TEMPLATES.DELETE(templateId));
  return response.data?.data;
}

/**
 * Compiles saved or draft designJson into responsive email HTML and plain text.
 */
export async function compileTemplate(templateId, { designJson, subject, previewText } = {}) {
  const payload = {};

  if (designJson !== undefined) {
    payload.designJson = designJson;
  }

  if (subject !== undefined) {
    payload.subject =
      typeof subject === 'string' && subject.trim().length > 0 ? subject.trim() : null;
  }

  if (previewText !== undefined) {
    payload.previewText =
      typeof previewText === 'string' && previewText.trim().length > 0
        ? previewText.trim()
        : null;
  }

  const response = await axiosInstance.post(API_ENDPOINTS.TEMPLATES.COMPILE(templateId), payload);
  return response.data?.data;
}

/**
 * Validates and previews a public RSS/Atom feed via the SSRF-protected backend endpoint.
 */
export async function previewRssFeed(feedUrl) {
  const response = await axiosInstance.post(API_ENDPOINTS.TEMPLATES.RSS_PREVIEW, {
    feedUrl: typeof feedUrl === 'string' ? feedUrl.trim() : '',
  });
  return response.data?.data;
}

/**
 * Lists uploaded image asset metadata belonging to the authenticated organization.
 */
export async function listTemplateAssets({ page = 1, limit = 12, search, mimeType } = {}) {
  const params = { page, limit };
  if (typeof search === 'string' && search.trim().length > 0) {
    params.search = search.trim();
  }
  if (
    mimeType === 'image/jpeg' ||
    mimeType === 'image/png' ||
    mimeType === 'image/gif' ||
    mimeType === 'image/webp'
  ) {
    params.mimeType = mimeType;
  }

  const response = await axiosInstance.get(API_ENDPOINTS.ASSETS.LIST, { params });
  return response.data?.data || {
    items: [],
    pagination: { page: 1, limit, total: 0, totalPages: 0 },
  };
}

/**
 * Retrieves metadata for a single image asset belonging to the authenticated organization.
 */
export async function getTemplateAssetById(assetId) {
  const response = await axiosInstance.get(API_ENDPOINTS.ASSETS.DETAIL(assetId));
  return response.data?.data;
}

/**
 * Uploads a single raster image file (JPEG, PNG, GIF, WebP <= 5 MB) into MySQL storage.
 */
export async function uploadTemplateAsset(file, { altText, onUploadProgress } = {}) {
  const formData = new FormData();
  formData.append('file', file);
  if (typeof altText === 'string' && altText.trim().length > 0) {
    formData.append('altText', altText.trim().slice(0, 300));
  }

  const response = await axiosInstance.post(API_ENDPOINTS.ASSETS.UPLOAD, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 30000,
    onUploadProgress: (progressEvent) => {
      if (typeof onUploadProgress === 'function' && progressEvent?.total) {
        const percent = Math.min(
          100,
          Math.round((progressEvent.loaded * 100) / progressEvent.total),
        );
        onUploadProgress(percent);
      }
    },
  });
  return response.data?.data;
}

/**
 * Soft-deletes an uploaded image asset and revokes its public delivery URL.
 */
export async function deleteTemplateAsset(assetId) {
  const response = await axiosInstance.delete(API_ENDPOINTS.ASSETS.DELETE(assetId));
  return response.data?.data;
}
