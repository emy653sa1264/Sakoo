import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class RefDto {
  @ApiProperty({ description: '24-hex id' }) id!: string;
  @ApiProperty() name!: string;
}

export class SportDto {
  @ApiProperty({ description: '24-hex id' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'Latin lower-case identifier, unique' }) slug!: string;
  @ApiProperty() active!: boolean;
  @ApiProperty({ type: Number }) order!: number;
}

export class CityDto {
  @ApiProperty({ description: '24-hex id' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: '24-hex id of the province' }) provinceId!: string;
}

export class CreateSportDto {
  @ApiProperty({ maxLength: 200 }) @IsString() @MaxLength(200) name!: string;
  @ApiPropertyOptional({ description: 'Latin lower-case with hyphens; generated when omitted' }) @IsOptional() @IsString() @MaxLength(80) slug?: string;
}

export class UpdateSportDto {
  @ApiPropertyOptional({ maxLength: 200 }) @IsOptional() @IsString() @MaxLength(200) name?: string;
  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 9999 }) @IsOptional() @IsInt() @Min(0) @Max(9999) order?: number;
}

export class SetActiveDto {
  @ApiProperty() @IsBoolean() active!: boolean;
}

export class CreateCityDto {
  @ApiProperty({ description: '24-hex id of the province' }) @IsString() @MaxLength(64) provinceId!: string;
  @ApiProperty({ maxLength: 200 }) @IsString() @MaxLength(200) name!: string;
}

export class RenameCityDto {
  @ApiProperty({ maxLength: 200 }) @IsString() @MaxLength(200) name!: string;
}
