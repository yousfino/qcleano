import { Controller, Get, Module } from '@nestjs/common';
import { CustomerAuthController } from './auth/customer-auth.controller.js';
import { CustomerAuthService } from './auth/customer-auth.service.js';
import { SmsDelivery } from './auth/sms.js';
import { BookingController } from './bookings/booking.controller.js';
import { BookingDatabase } from './bookings/database.js';
import { BookingService } from './bookings/booking.service.js';
import { PropertiesController } from './properties/properties.controller.js';

@Controller()
class HealthController {
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}

@Module({
  controllers: [HealthController, BookingController, CustomerAuthController, PropertiesController],
  providers: [BookingDatabase, BookingService, CustomerAuthService, SmsDelivery],
})
export class AppModule {}
