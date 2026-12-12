import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SmsDelivery } from './sms.js';

test('local delivery prints the code only in development on loopback', async (context) => {
  const keys = ['CUSTOMER_SMS_DELIVERY', 'NODE_ENV', 'API_HOST'] as const;
  const previous = keys.map((key) => process.env[key]);
  try {
    const sms = new SmsDelivery();
    const log = context.mock.method(console, 'info', () => {});
    const http = context.mock.method(globalThis, 'fetch', () => {
      throw new Error('Unexpected network request');
    });
    process.env.CUSTOMER_SMS_DELIVERY = 'local';
    process.env.NODE_ENV = 'production';
    process.env.API_HOST = '127.0.0.1';
    assert.throws(() => sms.assertConfigured(), /requires development/);
    process.env.NODE_ENV = 'development';
    process.env.API_HOST = '0.0.0.0';
    await assert.rejects(sms.sendCode('+61400000000', '012345'), /loopback/);
    process.env.API_HOST = '127.0.0.1';
    assert.doesNotThrow(() => sms.assertConfigured());
    await sms.sendCode('+61400000000', '012345');
    assert.deepEqual(log.mock.calls.map((call) => call.arguments), [
      ['[Local Qcleano SMS] Number ending in 0000: 012345'],
    ]);
    assert.equal(http.mock.callCount(), 0);
  } finally {
    keys.forEach((key, index) => {
      const value = previous[index];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
});
