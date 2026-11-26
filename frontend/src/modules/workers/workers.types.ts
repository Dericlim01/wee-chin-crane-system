export type Worker = {
  id: string;
  code: string;
  displayName: string;
  active: boolean;
  accountId: string | null;
  version: number;
};

export type WorkerAccount = { id: string; displayName: string; username: string; active: boolean };
