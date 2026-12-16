import type { AuthError, Session } from "@supabase/supabase-js";

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

const EXPIRED_SESSION_CODES: ReadonlySet<string> = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_not_found",
  "session_expired",
  "user_not_found",
  "bad_jwt",
]);

export const SESSION_EXPIRED_MESSAGE =
  "Your sync session has expired. Run `npx fixmind login` again.";

export class SessionExpiredError extends Error {
  constructor(readonly code: string) {
    super(SESSION_EXPIRED_MESSAGE);
    this.name = "SessionExpiredError";
  }
}

export function toTokens(session: Session): SessionTokens {
  return { accessToken: session.access_token, refreshToken: session.refresh_token };
}

export function throwAuthError(error: AuthError | null): void {
  if (error?.code && EXPIRED_SESSION_CODES.has(error.code)) {
    throw new SessionExpiredError(error.code);
  }
  if (error) throw new Error(`Sync auth error: ${error.message}`);
}
