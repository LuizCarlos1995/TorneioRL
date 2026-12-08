const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });

/** "agora", "há 5 min", "há 3 h", "ontem"... e a data depois de uma semana. */
export function timeAgo(iso: string, now = Date.now()) {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return 'agora';
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (abs < 7 * 86_400) return rtf.format(Math.round(seconds / 86_400), 'day');
  return dateFmt.format(new Date(iso));
}

const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** "11/12/2026, 16:24" (sem segundos). */
export function formatDateTime(iso: string) {
  return dateTimeFmt.format(new Date(iso));
}
