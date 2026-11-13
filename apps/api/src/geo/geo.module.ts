import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { City, CitySchema } from './city.schema';
import { CatalogAdminController, GeoController } from './geo.controller';
import { GeoService } from './geo.service';
import { Province, ProvinceSchema } from './province.schema';
import { Sport, SportSchema } from './sport.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Province.name, schema: ProvinceSchema },
      { name: City.name, schema: CitySchema },
      { name: Sport.name, schema: SportSchema },
    ]),
  ],
  controllers: [GeoController, CatalogAdminController],
  providers: [GeoService],
  exports: [GeoService],
})
export class GeoModule {}
