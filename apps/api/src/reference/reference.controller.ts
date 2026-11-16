import { Controller, Get, Global, Module, Param } from '@nestjs/common';
import { Public } from '../auth/public.decorator.js';
import { ReferenceService } from './reference.service.js';
import { AppException } from '../common/errors.js';

@Public()
@Controller('reference')
export class ReferenceController {
  constructor(private readonly ref: ReferenceService) {}

  @Get('provinces')
  provinces() {
    return this.ref.provinces;
  }

  @Get('provinces/:id/cities')
  cities(@Param('id') id: string) {
    const cities = this.ref.citiesOf(id);
    if (!cities) throw new AppException('PROVINCE_NOT_FOUND', 'استان یافت نشد.', 404);
    return cities;
  }

  @Get('disciplines')
  disciplines() {
    return this.ref.disciplines;
  }
}

@Global()
@Module({ providers: [ReferenceService], controllers: [ReferenceController], exports: [ReferenceService] })
export class ReferenceModule {}
