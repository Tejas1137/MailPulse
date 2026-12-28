import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

export function formatDateTime(value, format = 'YYYY-MM-DD HH:mm:ss') {
  if (!value) return 'N/A';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format(format) : 'N/A';
}

export function formatRelativeTime(value) {
  if (!value) return 'N/A';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.fromNow() : 'N/A';
}
