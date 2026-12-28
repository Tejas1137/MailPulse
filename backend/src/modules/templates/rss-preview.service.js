import dns from 'dns/promises';
import net from 'net';
import { BadRequestException, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import sanitizeHtml from 'sanitize-html';
import { isSafeUrl } from './compiler/html-sanitizer.util';

const MAX_RSS_BYTES = 512 * 1024;
const RSS_TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 3;
const MAX_ARTICLES = 15;

function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // loopback 127.0.0.0/8
  if (a === 169 && b === 254) return true; // link-local 169.254.0.0/16 (AWS/GCP metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  const normalized = ip.trim().toLowerCase();

  // IPv4-mapped IPv6 address (e.g. ::ffff:127.0.0.1)
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) {
      return isPrivateOrReservedIpv4(v4);
    }
    return true;
  }

  if (net.isIPv4(normalized)) {
    return isPrivateOrReservedIpv4(normalized);
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (/^fe[89ab]/.test(normalized)) return true; // link-local fe80::/10
    if (normalized.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export async function validateSafePublicFeedUrl(rawUrl, resolver = dns.lookup) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new BadRequestException('A valid RSS feed URL is required.');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new BadRequestException('Invalid RSS feed URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('RSS feed URL must use http:// or https://.');
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestException('RSS feed URL must not contain embedded credentials.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new BadRequestException('Private or local network feed URLs are not allowed.');
  }

  const bareHost = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;

  if (net.isIP(bareHost)) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new BadRequestException('Private or reserved IP feed URLs are not allowed.');
    }
    return parsed.toString();
  }

  let records;
  try {
    records = await resolver(bareHost, { all: true, verbatim: true });
  } catch {
    throw new BadRequestException('Could not resolve the RSS feed hostname.');
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new BadRequestException('Could not resolve the RSS feed hostname.');
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new BadRequestException('Feed URL resolves to a private or restricted IP address.');
    }
  }

  return parsed.toString();
}

function stripCdata(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').trim();
}

function stripAllHtml(value) {
  if (typeof value !== 'string') return '';
  const unescaped = stripCdata(value)
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
  return sanitizeHtml(unescaped, { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTagText(xml, tagName) {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = xml.match(regex);
  return match ? match[1] : '';
}

function extractAttr(xml, tagName, attrName) {
  const regex = new RegExp(`<${tagName}\\b[^>]*\\b${attrName}\\s*=\\s*["']([^"']+)["']`, 'i');
  const match = xml.match(regex);
  return match ? match[1].trim() : '';
}

function extractImageFromItem(itemXml) {
  const enclosureType = extractAttr(itemXml, 'enclosure', 'type');
  const enclosureUrl = extractAttr(itemXml, 'enclosure', 'url');
  if (enclosureUrl && (!enclosureType || enclosureType.toLowerCase().startsWith('image/'))) {
    if (isSafeUrl(enclosureUrl, { allowMailto: false })) return enclosureUrl;
  }

  const mediaUrl =
    extractAttr(itemXml, 'media:content', 'url') ||
    extractAttr(itemXml, 'media:thumbnail', 'url');
  if (mediaUrl && isSafeUrl(mediaUrl, { allowMailto: false })) {
    return mediaUrl;
  }

  const rawDesc = stripCdata(extractTagText(itemXml, 'description') || extractTagText(itemXml, 'content:encoded'));
  const imgMatch = rawDesc.match(/<img\b[^>]*src\s*=\s*["']([^"']+)["']/i);
  if (imgMatch && isSafeUrl(imgMatch[1].trim(), { allowMailto: false })) {
    return imgMatch[1].trim();
  }

  return null;
}

export function parseAndSanitizeFeedXml(xmlText, feedUrl) {
  if (typeof xmlText !== 'string' || xmlText.trim().length === 0) {
    throw new UnprocessableEntityException('Feed response is empty.');
  }

  if (Buffer.byteLength(xmlText, 'utf8') > MAX_RSS_BYTES) {
    throw new BadRequestException('RSS feed exceeds the maximum allowed size of 512 KB.');
  }

  // Block XXE / XML entity expansion vectors outright.
  if (/<!\s*DOCTYPE/i.test(xmlText) || /<!\s*ENTITY/i.test(xmlText)) {
    throw new BadRequestException('Feed contains disallowed XML declarations.');
  }

  const isRss = /<rss\b/i.test(xmlText) || /<channel\b/i.test(xmlText);
  const isAtom = /<feed\b/i.test(xmlText);

  if (!isRss && !isAtom) {
    throw new UnprocessableEntityException('The URL did not return a valid RSS 2.0 or Atom XML feed.');
  }

  if (isRss) {
    const channelMatch = xmlText.match(/<channel\b[^>]*>([\s\S]*?)<\/channel>/i);
    const channelXml = channelMatch ? channelMatch[1] : xmlText;
    const withoutItems = channelXml.replace(/<item\b[^>]*>[\s\S]*?<\/item>/gi, '');

    const feedTitle = stripAllHtml(extractTagText(withoutItems, 'title')).slice(0, 200) || 'RSS Feed';
    const feedDescription = stripAllHtml(extractTagText(withoutItems, 'description')).slice(0, 500);

    const itemMatches = channelXml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
    const items = itemMatches.slice(0, MAX_ARTICLES).map((itemXml) => {
      const rawLink = stripCdata(extractTagText(itemXml, 'link'));
      const link = isSafeUrl(rawLink, { allowMailto: false }) ? rawLink : null;
      const publishedRaw = stripAllHtml(extractTagText(itemXml, 'pubDate'));
      const parsedDate = publishedRaw && !Number.isNaN(Date.parse(publishedRaw))
        ? new Date(publishedRaw).toISOString()
        : null;

      return {
        title: stripAllHtml(extractTagText(itemXml, 'title')).slice(0, 200) || 'Untitled article',
        excerpt: stripAllHtml(
          extractTagText(itemXml, 'description') || extractTagText(itemXml, 'content:encoded'),
        ).slice(0, 400),
        link,
        imageUrl: extractImageFromItem(itemXml),
        publishedAt: parsedDate,
      };
    });

    return { feedUrl, feedTitle, feedDescription, items };
  }

  // Atom feed
  const withoutEntries = xmlText.replace(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi, '');
  const feedTitle = stripAllHtml(extractTagText(withoutEntries, 'title')).slice(0, 200) || 'Atom Feed';
  const feedDescription = stripAllHtml(extractTagText(withoutEntries, 'subtitle')).slice(0, 500);

  const entryMatches = xmlText.match(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi) || [];
  const items = entryMatches.slice(0, MAX_ARTICLES).map((entryXml) => {
    const rawLink = extractAttr(entryXml, 'link', 'href');
    const link = isSafeUrl(rawLink, { allowMailto: false }) ? rawLink : null;
    const publishedRaw = stripAllHtml(
      extractTagText(entryXml, 'published') || extractTagText(entryXml, 'updated'),
    );
    const parsedDate = publishedRaw && !Number.isNaN(Date.parse(publishedRaw))
      ? new Date(publishedRaw).toISOString()
      : null;

    return {
      title: stripAllHtml(extractTagText(entryXml, 'title')).slice(0, 200) || 'Untitled article',
      excerpt: stripAllHtml(
        extractTagText(entryXml, 'summary') || extractTagText(entryXml, 'content'),
      ).slice(0, 400),
      link,
      imageUrl: extractImageFromItem(entryXml),
      publishedAt: parsedDate,
    };
  });

  return { feedUrl, feedTitle, feedDescription, items };
}

async function readResponseWithLimit(response, maxBytes) {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (!Number.isNaN(declared) && declared > maxBytes) {
      throw new BadRequestException('RSS feed exceeds the maximum allowed size of 512 KB.');
    }
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new BadRequestException('RSS feed exceeds the maximum allowed size of 512 KB.');
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      throw new BadRequestException('RSS feed exceeds the maximum allowed size of 512 KB.');
    }
    chunks.push(Buffer.from(value));
  }

  return Buffer.concat(chunks).toString('utf8');
}

@Injectable()
export class RssPreviewService {
  constructor() {
    this.logger = new Logger(RssPreviewService.name);
  }

  async previewFeed(rawUrl) {
    let currentUrl = await validateSafePublicFeedUrl(rawUrl);

    for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), RSS_TIMEOUT_MS);

      let response;
      try {
        response = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
            'User-Agent': 'MailPulse-RSS-Validator/1.0',
          },
        });
      } catch (error) {
        if (error?.name === 'AbortError') {
          throw new BadRequestException('Timed out while fetching the RSS feed.');
        }
        throw new BadRequestException('Unable to fetch the RSS feed URL.');
      } finally {
        clearTimeout(timeout);
      }

      if (response.status >= 300 && response.status < 400) {
        if (redirectCount >= MAX_REDIRECTS) {
          throw new BadRequestException('RSS feed exceeded the maximum number of redirects.');
        }
        const location = response.headers.get('location');
        if (!location) {
          throw new BadRequestException('Invalid redirect response from RSS feed.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validateSafePublicFeedUrl(nextUrl);
        continue;
      }

      if (!response.ok) {
        throw new BadRequestException(
          `RSS feed server responded with HTTP ${response.status}.`,
        );
      }

      const xmlText = await readResponseWithLimit(response, MAX_RSS_BYTES);
      return parseAndSanitizeFeedXml(xmlText, currentUrl);
    }

    throw new BadRequestException('Unable to validate RSS feed.');
  }
}

export { isPrivateOrReservedIp };
