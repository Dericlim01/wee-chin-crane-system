export const states: Record<string, string> = {
  submitted: 'Submitted · awaiting review',
  acknowledged: 'Acknowledged · awaiting triage',
  linked: 'Linked to repair',
  dismissed: 'Dismissed with reason',
};

export const status: Record<string, string> = {
  available: 'Available',
  working: 'Working',
  under_repair: 'Under repair',
  out_of_service: 'Out of service',
};

export const time = (v: string) =>
  new Date(v).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' });
