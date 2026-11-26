import type { AssignmentPeriod } from '../jobs/jobs.types';

export type OverviewData = {
  today: string;
  tomorrow: string;
  date: string;
  month: string;
  jobs: null | {
    summary: { today: number; tomorrow: number };
    days: { date: string; count: number }[];
    total: number;
    page: number;
    pageSize: number;
    items: {
      id: string;
      reference: string;
      title: string;
      site: string;
      hireType: 'daily' | 'monthly';
      plannedStart: string;
      plannedEnd: string;
      assignments: AssignmentPeriod[];
    }[];
  };
  documents: null | {
    upcoming: number;
    overdue: number;
    total: number;
    page: number;
    pageSize: number;
    state: 'upcoming' | 'overdue';
    items: {
      vehicleId: string;
      registrationNumber: string | null;
      brand: string;
      model: string;
      typeCode: string;
      typeName: string;
      expiryDate: string;
      daysRemaining: number;
    }[];
  };
};
