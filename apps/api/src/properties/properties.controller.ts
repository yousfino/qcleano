import {
  BadRequestException, Body, Controller, Get, Header, Headers, NotFoundException, Param, ParseUUIDPipe, Post,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BookingService } from '../bookings/booking.service.js';
import { BookingDatabase } from '../bookings/database.js';

const propertyTypes = ['HOUSE', 'UNIT', 'TOWNHOUSE', 'APARTMENT', 'OTHER'];
const states = ['ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA'];
const columns = `id, label, property_type AS "propertyType", active,
  street_address AS "streetAddress", suburb, state, postcode,
  latitude::float8, longitude::float8`;

interface PropertyRow {
  id: string;
  label: string;
  propertyType: string;
  active: boolean;
  streetAddress: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
  latitude: number | null;
  longitude: number | null;
}

function response(row: PropertyRow) {
  const { id, label, propertyType, active, streetAddress, suburb, state, postcode, latitude, longitude } = row;
  return {
    id, label, propertyType, active,
    address: streetAddress === null ? null : { streetAddress, suburb, state, postcode, country: 'AU', latitude, longitude },
  };
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || !value || Array.isArray(value)) {
    throw new BadRequestException('Expected a JSON object.');
  }
  return value as Record<string, unknown>;
}

function field(value: unknown, name: string, max: number, min = 1): string {
  if (typeof value !== 'string') throw new BadRequestException(`Invalid ${name}.`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max || [...trimmed].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
    throw new BadRequestException(`Invalid ${name}.`);
  }
  return trimmed;
}

function coordinate(value: unknown, max: number): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > max) {
    throw new BadRequestException('Invalid coordinates.');
  }
  return value;
}

@Controller('properties')
export class PropertiesController {
  constructor(private readonly bookings: BookingService, private readonly database: BookingDatabase) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Headers('authorization') authorization: string | undefined) {
    const customerId = await this.bookings.authenticate(authorization);
    const { rows } = await this.database.connection.query<PropertyRow>(
      `SELECT ${columns} FROM properties WHERE customer_id = $1 ORDER BY id`, [customerId],
    );
    return rows.map(response);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  async get(@Headers('authorization') authorization: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    const customerId = await this.bookings.authenticate(authorization);
    const { rows: [property] } = await this.database.connection.query<PropertyRow>(
      `SELECT ${columns} FROM properties WHERE id = $1 AND customer_id = $2`, [id, customerId],
    );
    if (!property) throw new NotFoundException('Property not found.');
    return response(property);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  async create(@Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const customerId = await this.bookings.authenticate(authorization);
    const payload = object(body);
    const address = object(payload.address);
    const label = field(payload.label ?? '', 'label', 100, 0);
    const type = field(payload.propertyType ?? 'HOUSE', 'propertyType', 16);
    const street = field(address.streetAddress, 'streetAddress', 255);
    const suburb = field(address.suburb, 'suburb', 120);
    const state = field(address.state, 'state', 3);
    const postcode = field(address.postcode, 'postcode', 4);
    const latitude = coordinate(address.latitude, 90);
    const longitude = coordinate(address.longitude, 180);
    if (!propertyTypes.includes(type)) throw new BadRequestException('Invalid propertyType.');
    if (!states.includes(state)) throw new BadRequestException('Invalid state.');
    if (!/^\d{4}$/.test(postcode)) throw new BadRequestException('Invalid postcode.');
    if ((latitude === null) !== (longitude === null)) {
      throw new BadRequestException('Provide latitude and longitude together.');
    }

    const { rows: [property] } = await this.database.connection.query<PropertyRow>(
      `INSERT INTO properties (id, customer_id, label, property_type,
         street_address, suburb, state, postcode, latitude, longitude)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${columns}`,
      [randomUUID(), customerId, label, type, street, suburb, state, postcode, latitude, longitude],
    );
    return response(property);
  }
}
