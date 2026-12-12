import { Injectable, ServiceUnavailableException } from '@nestjs/common';

@Injectable()
export class SmsDelivery {
  assertConfigured(): void {
    if (this.useLocalDelivery()) return;
    if (!this.configuration()) throw new ServiceUnavailableException('SMS sign-in is unavailable.');
  }

  async sendCode(phone: string, code: string): Promise<void> {
    if (this.useLocalDelivery()) {
      console.info(`[Local Qcleano SMS] Number ending in ${phone.slice(-4)}: ${code}`);
      return;
    }
    const config = this.configuration();
    if (!config) throw new ServiceUnavailableException('SMS sign-in is unavailable.');
    const { account, key, secret, service } = config;
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`, {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}` },
      body: new URLSearchParams({
        To: phone,
        MessagingServiceSid: service,
        Body: `Your Qcleano verification code is ${code}. It expires in 5 minutes.`,
      }),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    const accepted = response.status === 201;
    await response.body?.cancel();
    if (!accepted) throw new ServiceUnavailableException('SMS delivery is unavailable.');
  }

  private useLocalDelivery(): boolean {
    if (process.env.CUSTOMER_SMS_DELIVERY !== 'local') return false;
    if (process.env.NODE_ENV !== 'development' ||
        (process.env.API_HOST ?? '127.0.0.1') !== '127.0.0.1') {
      throw new ServiceUnavailableException('Local SMS requires development mode and a loopback API.');
    }
    return true;
  }

  private configuration() {
    const {
      TWILIO_ACCOUNT_SID: account, TWILIO_API_KEY_SID: key,
      TWILIO_API_KEY_SECRET: secret, TWILIO_MESSAGING_SERVICE_SID: service,
    } = process.env;
    if (!account || !/^AC[0-9a-f]{32}$/i.test(account) ||
        !key || !/^SK[0-9a-f]{32}$/i.test(key) || !secret ||
        !service || !/^MG[0-9a-f]{32}$/i.test(service)) return undefined;
    return { account, key, secret, service };
  }
}
