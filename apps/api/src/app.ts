import { Controller, Get, Module } from '@nestjs/common';
import { BookingController } from './bookings/booking.controller.js';
import { BookingDatabase } from './bookings/database.js';
import { BookingService } from './bookings/booking.service.js';

@Controller()
class HealthController {
  @Get('health')
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}

@Module({
  controllers: [HealthController, BookingController],
  providers: [BookingDatabase, BookingService],
})
export class AppModule {}
