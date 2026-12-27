import * as crypto from 'crypto';

export interface IceServer { urls: string | string[]; username?: string; credential?: string }

/**
 * The STUN/TURN servers a browser or the app uses to connect a call. STUN finds each side's
 * public address; TURN relays the media when a firewall blocks a direct path (most offices and
 * mobile networks need it). With TURN_SECRET (coturn's use-auth-secret) every user gets
 * credentials valid for TTL seconds; else a fixed TURN_USERNAME / TURN_CREDENTIAL is used.
 */
export function iceServers(env: Record<string, string | undefined>, userId: string, now = Date.now(), ttlSeconds = 12 * 3600): IceServer[] {
  const list = (v: string | undefined) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const stun = list(env.CALL_STUN_URLS);
  const out: IceServer[] = [{ urls: stun.length ? stun : ['stun:stun.l.google.com:19302'] }];
  const turn = list(env.TURN_URLS);
  if (!turn.length) return out;
  if (env.TURN_SECRET) {
    const username = `${Math.floor(now / 1000) + ttlSeconds}:${userId}`;
    const credential = crypto.createHmac('sha1', env.TURN_SECRET).update(username).digest('base64');
    out.push({ urls: turn, username, credential });
  } else if (env.TURN_USERNAME && env.TURN_CREDENTIAL) {
    out.push({ urls: turn, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
  }
  return out;
}
