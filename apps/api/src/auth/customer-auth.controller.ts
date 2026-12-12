import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { BookingService } from '../bookings/booking.service.js';
import { CustomerAuthService } from './customer-auth.service.js';

function readPayload(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestException('Expected a JSON object.');
  }
  return body as Record<string, unknown>;
}

function readPhone(value: unknown): string {
  if (typeof value !== 'string' || value.length > 40) throw new BadRequestException('Invalid phone number.');
  const compact = value.replace(/[\s().-]/g, '');
  const phone = /^04\d{8}$/.test(compact) ? `+61${compact.slice(1)}` : compact;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new BadRequestException('Invalid phone number.');
  return phone;
}

@Controller('auth')
export class CustomerAuthController {
  constructor(private readonly auth: CustomerAuthService, private readonly bookings: BookingService) {}

  @Get('session')
  @Header('Cache-Control', 'no-store')
  async session(@Headers('authorization') authorization: string | undefined) {
    return { customerId: await this.bookings.authenticate(authorization) };
  }

  @Post('otp/request')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  request(@Body() body: unknown, @Req() req: { socket: { remoteAddress?: string } }) {
    return this.auth.request(readPhone(readPayload(body).phone), req.socket.remoteAddress ?? 'unknown');
  }

  @Post('otp/verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  verify(@Body() body: unknown) {
    const { phone, code } = readPayload(body);
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw new BadRequestException('Invalid code format.');
    return this.auth.verify(readPhone(phone), code);
  }

  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  logout(@Headers('authorization') authorization: string | undefined) {
    return this.auth.logout(authorization);
  }
}
