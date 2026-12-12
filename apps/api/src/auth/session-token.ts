import { createHash } from 'node:crypto';

export function sessionTokenHash(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

export function bearerTokenHash(authorization: string | undefined): Buffer | undefined {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1];
  return token ? sessionTokenHash(token) : undefined;
}
