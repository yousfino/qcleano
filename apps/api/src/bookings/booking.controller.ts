import { BadRequestException, Body, ConflictException, Controller, Get, Header, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { BookingService } from './booking.service.js';
import { QuoteError } from './quote.js';

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new BadRequestException('Expected a JSON object.');
  }
  return value as Record<string, unknown>;
}

function uuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)) {
    throw new BadRequestException(`Invalid ${field}.`);
  }
  return value.toLowerCase();
}

async function mapQuoteErrors<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    if (!(error instanceof QuoteError)) throw error;
    if (error.code === 'quote_not_found') throw new NotFoundException(error.code);
    if (error.code === 'quote_already_used' || error.code === 'quote_expired') {
      throw new ConflictException(error.code);
    }
    throw new BadRequestException(error.code);
  }
}

@Controller()
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  @Get('services')
  @Header('Cache-Control', 'no-store')
  async services(@Headers('authorization') authorization: string | undefined) {
    await this.bookings.authenticate(authorization);
    return this.bookings.listServices();
  }

  @Get('bookings/by-quote/:quoteId')
  @Header('Cache-Control', 'no-store')
  async findBooking(@Headers('authorization') authorization: string | undefined, @Param('quoteId') quoteId: string) {
    const customerId = await this.bookings.authenticate(authorization);
    return this.bookings.findByQuote(customerId, uuid(quoteId, 'quoteId'));
  }

  @Post('booking-quotes')
  @Header('Cache-Control', 'no-store')
  async quote(@Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const customerId = await this.bookings.authenticate(authorization);
    const payload = object(body);
    const propertyId = uuid(payload.propertyId, 'propertyId');
    if (!Array.isArray(payload.selections) || payload.selections.length < 1 || payload.selections.length > 100) {
      throw new BadRequestException('Expected 1 to 100 service selections.');
    }
    const selections = payload.selections.map((value: unknown) => {
      const { serviceId, roomCount } = object(value);
      if (typeof roomCount !== 'number' || !Number.isSafeInteger(roomCount) || roomCount < 0) {
        throw new BadRequestException('Invalid roomCount.');
      }
      return { serviceId: uuid(serviceId, 'serviceId'), roomCount };
    });
    return mapQuoteErrors(this.bookings.createQuote(customerId, propertyId, selections));
  }

  @Post('bookings')
  @Header('Cache-Control', 'no-store')
  async book(@Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const customerId = await this.bookings.authenticate(authorization);
    const payload = object(body);
    if (Object.keys(payload).some((key) => key !== 'propertyId' && key !== 'quoteId')) {
      throw new BadRequestException('Only propertyId and quoteId are supported.');
    }
    return mapQuoteErrors(this.bookings.createBooking(
      customerId, uuid(payload.propertyId, 'propertyId'), uuid(payload.quoteId, 'quoteId'),
    ));
  }
}
