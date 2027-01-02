import { createHash, randomBytes } from 'node:crypto';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const newInviteToken = () => randomBytes(32).toString('base64url');
export const hashInviteToken = (token) => createHash('sha256').update(token).digest('hex');
