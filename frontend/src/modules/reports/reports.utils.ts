export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

export const time = (s: string | null) =>
  s ? new Date(s).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }) : 'Running';
