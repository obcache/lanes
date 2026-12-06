import { z } from "zod";
export const AccountSchema = z.object({
  id: z.string().min(1).max(80),
  displayName: z.string().min(1).max(200),
  role: z.enum(["player", "admin"]),
});
export type Account = z.infer<typeof AccountSchema>;
export type AuthStatus = {
  connected: boolean;
  user?: Account;
  remembered?: boolean;
  message?: string;
};
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
