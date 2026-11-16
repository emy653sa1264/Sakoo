import { Body, Controller, Get, Global, Module, Param, Post } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { z } from 'zod';
import { Public } from '../auth/public.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { ReferenceService } from './reference.service.js';
import { Discipline, DisciplineSchema } from './discipline.schema.js';
import { AppException } from '../common/errors.js';

/** Letters (Persian or Latin), spaces, ZWNJ, hyphen and tatweel; 2–40 characters. */
const SuggestDisciplineInput = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'نام رشته دست‌کم ۲ حرف است.')
    .max(40, 'نام رشته حداکثر ۴۰ حرف است.')
    .regex(/^[\p{L}\p{M}\s\u200c\u0640-]+$/u, 'نام رشته فقط می‌تواند حروف داشته باشد.'),
});

@Controller('reference')
export class ReferenceController {
  constructor(private readonly ref: ReferenceService) {}

  @Public()
  @Get('provinces')
  provinces() {
    return this.ref.provinces;
  }

  @Public()
  @Get('provinces/:id/cities')
  cities(@Param('id') id: string) {
    const cities = this.ref.citiesOf(id);
    if (!cities) throw new AppException('PROVINCE_NOT_FOUND', 'استان یافت نشد.', 404);
    return cities;
  }

  @Public()
  @Get('disciplines')
  disciplines() {
    return this.ref.disciplines;
  }

  /** «رشتهٔ من در فهرست نیست» (signed-in applicants): the matching sport, or a new pending suggestion. */
  @Post('disciplines')
  suggest(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.ref.suggestDiscipline(user._id, parse(SuggestDisciplineInput, body).name);
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: Discipline.name, schema: DisciplineSchema }])],
  providers: [ReferenceService],
  controllers: [ReferenceController],
  exports: [ReferenceService],
})
export class ReferenceModule {}
