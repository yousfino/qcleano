import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { HttpException, HttpStatus, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { BookingDatabase } from '../bookings/database.js';
import { bearerTokenHash, sessionTokenHash } from './session-token.js';
import { SmsDelivery } from './sms.js';

const sessionSeconds = 24 * 60 * 60;

interface Challenge {
  id: string;
  code_hash: Buffer;
  attempts: number;
}

@Injectable()
export class CustomerAuthService {
  constructor(private readonly database: BookingDatabase, private readonly sms: SmsDelivery) {}

  async request(phone: string, source: string) {
    const secret = this.secret();
    this.sms.assertConfigured();
    const id = randomUUID();
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const sourceHash = createHmac('sha256', secret).update(`source:${source}`).digest();
    await this.database.transaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(12520, hashtext($1))", [sourceHash.toString('hex')]);
      await client.query("SELECT pg_advisory_xact_lock(12521, hashtext($1))", [phone]);
      const { rows: [limits] } = await client.query<{ recent: boolean; daily: number; hourly: number }>(
        `SELECT
          EXISTS (SELECT 1 FROM customer_otp_challenges WHERE phone = $1
            AND created_at > clock_timestamp() - interval '60 seconds') AS recent,
          (SELECT count(*)::int FROM customer_otp_challenges WHERE phone = $1
            AND created_at > clock_timestamp() - interval '1 day') AS daily,
          (SELECT count(*)::int FROM customer_otp_challenges WHERE source_hash = $2
            AND created_at > clock_timestamp() - interval '1 hour') AS hourly`,
        [phone, sourceHash],
      );
      if (limits.recent || limits.daily >= 10 || limits.hourly >= 20) {
        throw new HttpException('Verification request limit reached.', HttpStatus.TOO_MANY_REQUESTS);
      }
      await client.query(
        'UPDATE customer_otp_challenges SET retired_at = clock_timestamp() WHERE phone = $1 AND retired_at IS NULL',
        [phone],
      );
      await client.query(
        'INSERT INTO customer_otp_challenges (id, phone, source_hash, code_hash) VALUES ($1, $2, $3, $4)',
        [id, phone, sourceHash, this.codeHash(secret, id, code)],
      );
    });

    try {
      await this.sms.sendCode(phone, code);
    } catch {
      await this.database.connection.query(
        'UPDATE customer_otp_challenges SET retired_at = clock_timestamp() WHERE id = $1',
        [id],
      );
      throw new ServiceUnavailableException('SMS delivery is unavailable.');
    }
    return { expiresInSeconds: 300, resendAfterSeconds: 60 };
  }

  async verify(phone: string, code: string) {
    const secret = this.secret();
    const result = await this.database.transaction(async (client) => {
      const { rows: [challenge] } = await client.query<Challenge>(
        `SELECT id, code_hash, attempts FROM customer_otp_challenges
         WHERE phone = $1 AND retired_at IS NULL AND expires_at > clock_timestamp()
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [phone],
      );
      if (!challenge || challenge.attempts >= 5) return undefined;
      if (!timingSafeEqual(challenge.code_hash, this.codeHash(secret, challenge.id, code))) {
        await client.query('UPDATE customer_otp_challenges SET attempts = attempts + 1 WHERE id = $1', [challenge.id]);
        return undefined;
      }
      const retired = await client.query(
        `UPDATE customer_otp_challenges SET retired_at = clock_timestamp()
         WHERE id = $1 AND expires_at > clock_timestamp()`,
        [challenge.id],
      );
      if (!retired.rowCount) return undefined;
      await client.query(
        "INSERT INTO accounts (id, role, phone) VALUES ($1, 'customer', $2) ON CONFLICT (phone) DO NOTHING",
        [randomUUID(), phone],
      );
      const { rows: [account] } = await client.query<{ id: string; role: string }>(
        'SELECT id, role FROM accounts WHERE phone = $1', [phone],
      );
      if (account.role !== 'customer') return undefined;
      const accessToken = randomBytes(32).toString('base64url');
      await client.query(
        "INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, clock_timestamp() + $3 * interval '1 second')",
        [sessionTokenHash(accessToken), account.id, sessionSeconds],
      );
      return { accessToken, tokenType: 'Bearer', expiresInSeconds: sessionSeconds, customerId: account.id };
    });
    if (!result) throw new UnauthorizedException('Invalid or expired verification code.');
    return result;
  }

  async logout(authorization: string | undefined): Promise<void> {
    const hash = bearerTokenHash(authorization);
    if (!hash) throw new UnauthorizedException();
    await this.database.connection.query(
      "DELETE FROM sessions USING accounts WHERE sessions.token_hash = $1 AND sessions.account_id = accounts.id AND accounts.role = 'customer'",
      [hash],
    );
  }

  private secret(): Buffer {
    const value = process.env.CUSTOMER_OTP_HMAC_KEY ?? '';
    if (!/^[a-f0-9]{64}$/i.test(value)) throw new ServiceUnavailableException('SMS sign-in is unavailable.');
    return Buffer.from(value, 'hex');
  }

  private codeHash(secret: Buffer, id: string, code: string): Buffer {
    return createHmac('sha256', secret).update(`challenge:${id}:${code}`).digest();
  }
}
