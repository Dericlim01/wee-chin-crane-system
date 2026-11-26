export const caseStages = {
  reported: 'Reported',
  awaiting_repair: 'Awaiting repair',
  under_repair: 'Under repair',
  completed: 'Completed',
  dismissed: 'Dismissed',
  cancelled: 'Repair cancelled',
} as const;
export function caseStage(report: { state: string; repairState: string | null }) {
  if (report.state === 'dismissed') return 'dismissed';
  if (report.repairState === 'completed') return 'completed';
  if (report.repairState === 'cancelled') return 'cancelled';
  if (report.repairState === 'in_progress') return 'under_repair';
  return report.state === 'linked' ? 'awaiting_repair' : 'reported';
}
export type BreakdownCaseRow = {
  source: 'breakdown' | 'repair';
  id: string;
  vehicleId: string;
  reference: string;
  registrationNumber: string | null;
  problemSummary: string;
  site: string | null;
  latitude?: number | null;
  longitude?: number | null;
  occurredAt: string | null;
  reportedAt: string;
  reporterName: string | null;
  actorType: string | null;
  stage: keyof typeof caseStages;
  repairId: string | null;
  repairReference: string | null;
  vehicleArchivedAt: string | null;
};
