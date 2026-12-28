import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
]);

/**
 * Expands any valid IPv6 address (including compressed `::` and trailing dotted-quad
 * IPv4-mapped forms) into an array of 8 unsigned 16-bit integers, or null if invalid.
 */
function parseIpv6Hextets(raw) {
  let addr = raw;
  // Convert trailing dotted-quad IPv4 (e.g. ::ffff:127.0.0.1) to two hex hextets
  const lastColon = addr.lastIndexOf(':');
  if (lastColon !== -1 && addr.includes('.')) {
    const v4Part = addr.slice(lastColon + 1);
    if (!net.isIPv4(v4Part)) return null;
    const octets = v4Part.split('.').map(Number);
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null;

  const full =
    halves.length === 2 ? [...left, ...Array(missing).fill('0'), ...right] : left;
  if (full.length !== 8) return null;

  const nums = full.map((h) => parseInt(h, 16));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

/**
 * Returns true if an IPv4 or IPv6 address falls inside any loopback, private,
 * link-local, carrier-grade NAT, multicast, unspecified, IPv4-mapped/compatible,
 * NAT64, 6to4, or cloud-metadata range.
 */
export function isBlockedIpAddress(ip) {
  if (typeof ip !== 'string' || !ip.trim()) return true;
  const normalized = ip.trim().toLowerCase().replace(/%.*$/, '');

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8 unspecified
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & AWS/GCP metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a >= 224) return true; // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)
    return false;
  }

  if (net.isIPv6(normalized)) {
    const h = parseIpv6Hextets(normalized);
    if (!h) return true;

    const allZeroPrefix = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
    // Unspecified ::/128 or loopback ::1/128
    if (allZeroPrefix && h[5] === 0 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) {
      return true;
    }

    // IPv4-mapped ::ffff:0:0/96 (covers BOTH ::ffff:127.0.0.1 and WHATWG-normalized ::ffff:7f00:1)
    if (allZeroPrefix && h[5] === 0xffff) {
      const v4 = `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
      return isBlockedIpAddress(v4);
    }

    // Deprecated IPv4-compatible ::/96
    if (allZeroPrefix && h[5] === 0) {
      const v4 = `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
      return isBlockedIpAddress(v4);
    }

    // NAT64 well-known prefix 64:ff9b::/96 (can embed private IPv4 targets)
    if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
      const v4 = `${(h[6] >> 8) & 0xff}.${h[6] & 0xff}.${(h[7] >> 8) & 0xff}.${h[7] & 0xff}`;
      return isBlockedIpAddress(v4);
    }

    // 6to4 prefix 2002::/16 (embeds an IPv4 address in h[1], h[2])
    if (h[0] === 0x2002) {
      const v4 = `${(h[1] >> 8) & 0xff}.${h[1] & 0xff}.${(h[2] >> 8) & 0xff}.${h[2] & 0xff}`;
      return isBlockedIpAddress(v4);
    }

    // Unique local fc00::/7
    if ((h[0] & 0xfe00) === 0xfc00) return true;
    // Link-local fe80::/10
    if ((h[0] & 0xffc0) === 0xfe80) return true;
    // Multicast ff00::/8
    if ((h[0] & 0xff00) === 0xff00) return true;
    // Documentation prefix 2001:db8::/32
    if (h[0] === 0x2001 && h[1] === 0x0db8) return true;

    return false;
  }

  return true;
}

/**
 * Validates a customer-supplied outbound webhook URL statically AND via DNS
 * resolution (all A and AAAA records). Returns pinned destination IP + family
 * so the actual HTTP/HTTPS socket connects ONLY to the validated IP (eliminates
 * DNS-rebinding TOCTOU attacks).
 */
export async function validateWebhookUrl(
  rawUrl,
  {
    requireHttps = true,
    lookupFn = (host) => dns.promises.lookup(host, { all: true, verbatim: true }),
  } = {},
) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, reason: 'Webhook URL is required.' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'Webhook URL is malformed.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Webhook URL must not contain embedded credentials.' };
  }

  if (requireHttps && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Webhook URL must use https://.' };
  }
  if (!requireHttps && parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Webhook URL must use https:// or http://.' };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    return { valid: false, reason: 'Webhook hostname is forbidden.' };
  }

  // Literal IP check
  if (net.isIP(hostname)) {
    if (isBlockedIpAddress(hostname)) {
      return { valid: false, reason: 'Private, loopback, or reserved IP addresses are forbidden.' };
    }
    return {
      valid: true,
      url: parsed.toString(),
      hostname,
      pinnedIp: hostname,
      family: net.isIPv6(hostname) ? 6 : 4,
      resolvedIps: [hostname],
    };
  }

  // DNS resolution check (ALL A and AAAA records must be public routable IPs)
  let records;
  try {
    records = await lookupFn(hostname);
  } catch {
    return { valid: false, reason: 'Webhook hostname could not be resolved via DNS.' };
  }

  if (!Array.isArray(records) || records.length === 0) {
    return { valid: false, reason: 'Webhook hostname resolved to no IP addresses.' };
  }

  const resolvedIps = [];
  for (const rec of records) {
    const addr = rec?.address;
    if (!addr || isBlockedIpAddress(addr)) {
      return {
        valid: false,
        reason: 'Webhook hostname resolved to a forbidden private or reserved IP address.',
      };
    }
    resolvedIps.push(addr);
  }

  const first = records[0];
  return {
    valid: true,
    url: parsed.toString(),
    hostname,
    pinnedIp: first.address,
    family: first.family || (net.isIPv6(first.address) ? 6 : 4),
    resolvedIps,
  };
}

/**
 * Sends an outbound webhook POST pinned directly to the pre-validated IP address
 * while keeping the original hostname for HTTP `Host` header, TLS SNI, and
 * certificate verification. Redirects are never followed.
 *
 * This completely eliminates DNS-rebinding TOCTOU between validation and connect.
 */
export function postWebhookPinnedIp({
  url,
  hostname,
  pinnedIp,
  family,
  headers = {},
  body = '',
  timeoutMs = 8000,
  maxResponseBytes = 2048,
}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;
    const bodyBuf = Buffer.from(String(body || ''), 'utf8');
    const resolvedFamily = family || (net.isIPv6(pinnedIp) ? 6 : 4);
    const targetHostname = hostname || parsed.hostname.replace(/^\[|\]$/g, '');

    let settled = false;
    const done = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(totalTimer);
      fn(val);
    };

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: targetHostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        headers: {
          ...headers,
          Host: parsed.host,
          'Content-Length': bodyBuf.length,
        },
        // Pin socket connection strictly to the validated IP — ZERO secondary DNS lookup!
        lookup: (_h, opts, cb) => {
          if (opts && opts.all) {
            return cb(null, [{ address: pinnedIp, family: resolvedFamily }]);
          }
          return cb(null, pinnedIp, resolvedFamily);
        },
        // Keep original hostname for TLS SNI + certificate verification
        ...(isHttps ? { servername: targetHostname, rejectUnauthorized: true } : {}),
        timeout: timeoutMs,
      },
      (res) => {
        const statusCode = Number(res.statusCode || 0);
        const chunks = [];
        let totalBytes = 0;

        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes <= maxResponseBytes) {
            chunks.push(chunk);
          } else {
            const remaining = maxResponseBytes - (totalBytes - chunk.length);
            if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
            res.destroy();
          }
        });

        res.on('end', () => {
          done(resolve, {
            status: statusCode,
            text: async () => Buffer.concat(chunks).toString('utf8'),
            connectedIp: req.socket?.remoteAddress || pinnedIp,
          });
        });

        res.on('close', () => {
          done(resolve, {
            status: statusCode,
            text: async () => Buffer.concat(chunks).toString('utf8'),
            connectedIp: req.socket?.remoteAddress || pinnedIp,
          });
        });

        res.on('error', (err) => {
          done(reject, err);
        });
      },
    );

    const totalTimer = setTimeout(() => {
      const abortErr = new Error('Webhook request timed out.');
      abortErr.name = 'AbortError';
      req.destroy(abortErr);
    }, timeoutMs);

    req.on('timeout', () => {
      const abortErr = new Error('Webhook socket timed out.');
      abortErr.name = 'AbortError';
      req.destroy(abortErr);
    });

    req.on('error', (err) => done(reject, err));
    req.write(bodyBuf);
    req.end();
  });
}
