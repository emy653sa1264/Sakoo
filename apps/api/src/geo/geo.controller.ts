import { Body, Controller, Get, Header, Param, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Can } from '../rbac/can.decorator';
import { CityDto, CreateCityDto, CreateSportDto, RefDto, RenameCityDto, SetActiveDto, SportDto, UpdateSportDto } from './geo.dto';
import { GeoService } from './geo.service';

const CACHE = 'public, max-age=300';

@ApiTags('geo')
@Controller()
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Public()
  @Get('geo/provinces')
  @Header('Cache-Control', CACHE)
  @ApiOperation({ operationId: 'listProvinces', summary: 'All provinces, alphabetical (Persian collation)' })
  @ApiResponse({ status: 200, type: [RefDto] })
  provinces(): Promise<RefDto[]> {
    return this.geo.listProvinces();
  }

  @Public()
  @Get('geo/provinces/:id/cities')
  @Header('Cache-Control', CACHE)
  @ApiOperation({ operationId: 'listProvinceCities', summary: 'Cities of one province, alphabetical; optional search' })
  @ApiQuery({ name: 'q', required: false, description: 'Substring search (normalised: ي/ك, ZWNJ, digits)' })
  @ApiResponse({ status: 200, type: [RefDto] })
  @ApiResponse({ status: 404, description: 'NOT_FOUND (malformed or unknown province id)' })
  cities(@Param('id') id: string, @Query('q') q?: string): Promise<RefDto[]> {
    return this.geo.listCities(id, typeof q === 'string' ? q.slice(0, 100) : undefined);
  }

  @Public()
  @Get('sports')
  @Header('Cache-Control', CACHE)
  @ApiOperation({ operationId: 'listSports', summary: 'Active sports, alphabetical' })
  @ApiResponse({ status: 200, type: [RefDto] })
  sports(): Promise<RefDto[]> {
    return this.geo.listActiveSports();
  }
}

@ApiTags('catalog-admin')
@Controller('admin')
export class CatalogAdminController {
  constructor(private readonly geo: GeoService) {}

  @Get('sports')
  @Can('manage_catalog')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listAdminSports', summary: 'All sports including inactive' })
  @ApiResponse({ status: 200, type: [SportDto] })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY | ACCOUNT_NOT_APPROVED' })
  list(): Promise<SportDto[]> {
    return this.geo.listAllSports();
  }

  @Post('sports')
  @Can('manage_catalog')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'createAdminSport', summary: 'Add a sport' })
  @ApiResponse({ status: 201, type: SportDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED' })
  @ApiResponse({ status: 409, description: 'SPORT_NAME_TAKEN | SPORT_SLUG_TAKEN' })
  create(@Body() body: CreateSportDto, @CurrentUser() u: AuthUser): Promise<SportDto> {
    return this.geo.createSport(body, u);
  }

  @Put('sports/:id')
  @Can('manage_catalog')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'updateAdminSport', summary: 'Rename a sport and/or change its order' })
  @ApiResponse({ status: 200, type: SportDto })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'SPORT_NAME_TAKEN' })
  update(@Param('id') id: string, @Body() body: UpdateSportDto, @CurrentUser() u: AuthUser): Promise<SportDto> {
    return this.geo.updateSport(id, body, u);
  }

  @Put('sports/:id/active')
  @Can('manage_catalog')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'setAdminSportActive', summary: 'Activate or deactivate a sport (soft; rows are never deleted)' })
  @ApiResponse({ status: 200, type: SportDto })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  setActive(@Param('id') id: string, @Body() body: SetActiveDto, @CurrentUser() u: AuthUser): Promise<SportDto> {
    return this.geo.setSportActive(id, body.active, u);
  }

  @Post('cities')
  @Can('manage_catalog')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'createAdminCity', summary: 'Add a city to a province' })
  @ApiResponse({ status: 201, type: CityDto })
  @ApiResponse({ status: 404, description: 'NOT_FOUND (unknown province)' })
  @ApiResponse({ status: 409, description: 'CITY_NAME_TAKEN' })
  createCity(@Body() body: CreateCityDto, @CurrentUser() u: AuthUser): Promise<CityDto> {
    return this.geo.createCity(body, u);
  }

  @Put('cities/:id')
  @Can('manage_catalog')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'renameAdminCity', summary: 'Rename a city' })
  @ApiResponse({ status: 200, type: CityDto })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'CITY_NAME_TAKEN' })
  renameCity(@Param('id') id: string, @Body() body: RenameCityDto, @CurrentUser() u: AuthUser): Promise<CityDto> {
    return this.geo.renameCity(id, body.name, u);
  }
}
