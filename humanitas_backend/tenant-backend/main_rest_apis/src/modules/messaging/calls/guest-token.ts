import { createHmac } from 'crypto';

/**
 * Guest call tokens are signed with their own key, derived from JWT_SECRET, and carry their own
 * audience. Only the messaging gateway accepts them: the REST guards and every other socket gateway
 * verify with JWT_SECRET itself, so a guest token is refused there.
 */
export const GUEST_TOKEN_AUDIENCE = 'call-guest';

export function guestTokenSecret(jwtSecret: string): string {
  return createHmac('sha256', jwtSecret).update('humanitas-call-guest-token').digest('hex');
}
