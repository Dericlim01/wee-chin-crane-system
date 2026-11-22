export type Reminder = {
  id: string;
  vehicleId: string;
  assetCode: string;
  registrationNumber: string | null;
  typeName: string;
  documentNumber: string | null;
  expiryDate: string;
  daysRemaining: number;
  kind: string;
  readAt: string | null;
};

export type Page = {
  items: Reminder[];
  total: number;
  page: number;
  pageSize: number;
  today: string;
  personal: boolean;
};
