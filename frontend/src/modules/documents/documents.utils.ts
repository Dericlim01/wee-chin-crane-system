export const statusLabels: Record<string, string> = {
  not_configured: 'Applicability not configured',
  not_applicable: 'Not applicable',
  missing: 'Missing',
  expired: 'Expired',
  expires_today: 'Expires today',
  due_7: 'Due within 7 days',
  due_14: 'Due within 14 days',
  valid: 'Valid (more than 14 days)',
};

export function calendarLabel(value: string | null) {
  if (!value) return 'Not recorded';
  const [year, month, day] = value.split('-');
  return `${day} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(month) - 1]} ${year}`;
}

export const caution =
  'Date indicators do not establish legal compliance or authorization to operate.';
