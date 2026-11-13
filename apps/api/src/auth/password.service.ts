import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { hash as argonHash, hashSync, verify as argonVerify } from '@node-rs/argon2';

// argon2id, OWASP minimum profile (m=19 MiB, t=2, p=1). Algorithm.Argon2id === 2.
const ARGON2ID = 2;
const PARAMS = { algorithm: ARGON2ID, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const MAX_PASSWORD_LENGTH = 128; // DoS guard: bounds hashing input size
const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/;

// Generated once at module init from a random throwaway password; nobody knows the preimage.
export const DUMMY_HASH = hashSync(randomBytes(24).toString('base64'), PARAMS);

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
      throw new Error('PasswordService: password length out of range');
    }
    return argonHash(password, PARAMS);
  }

  /** Never throws: malformed hashes, empty or over-long input all yield false. */
  async verify(hash: string, password: string): Promise<boolean> {
    if (typeof hash !== 'string' || typeof password !== 'string') return false;
    if (password.length === 0 || password.length > MAX_PASSWORD_LENGTH) return false;
    try {
      return await argonVerify(hash, password);
    } catch {
      return false;
    }
  }

  needsRehash(hash: string): boolean {
    const m = typeof hash === 'string' ? PHC.exec(hash) : null;
    if (!m) return true;
    return (
      Number(m[1]) !== PARAMS.memoryCost || Number(m[2]) !== PARAMS.timeCost || Number(m[3]) !== PARAMS.parallelism
    );
  }

  /** Same work as a real verify against a hash nobody can match; always false. Equalises timing for unknown users. */
  async verifyAgainstDummy(password: string): Promise<boolean> {
    await this.verify(DUMMY_HASH, password);
    return false;
  }
}
