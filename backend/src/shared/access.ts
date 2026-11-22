export type User = {
  id: string;
  username: string;
  display_name: string;
  role: string;
  active: boolean;
  session_version: number;
};
export type Identity = {
  user: User | null;
  role: string;
  permissions: string[];
  loginRequired: boolean;
};
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
