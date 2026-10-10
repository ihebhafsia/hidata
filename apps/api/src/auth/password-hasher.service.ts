import { Injectable } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';

const ARGON2_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordHasherService {
  private dummyHash: Promise<string> | undefined;

  public hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  public async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  public async verifyOrDummy(passwordHash: string | undefined, password: string): Promise<boolean> {
    if (passwordHash) return this.verify(passwordHash, password);
    this.dummyHash ??= this.hash('HiData timing equalization value only');
    await this.verify(await this.dummyHash, password);
    return false;
  }
}
