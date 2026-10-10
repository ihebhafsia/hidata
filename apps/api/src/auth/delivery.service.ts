import { Injectable } from '@nestjs/common';

export abstract class AccountEmailDelivery {
  public abstract sendEmailVerification(email: string, token: string): Promise<void>;
  public abstract sendPasswordReset(email: string, token: string): Promise<void>;
}

@Injectable()
export class DisabledAccountEmailDelivery implements AccountEmailDelivery {
  public async sendEmailVerification(email: string, token: string): Promise<void> {
    // Phase 02 defines the delivery boundary. A provider is intentionally not configured yet.
    void email;
    void token;
  }

  public async sendPasswordReset(email: string, token: string): Promise<void> {
    // Never log or persist the plaintext token while delivery is disabled.
    void email;
    void token;
  }
}
