import {
  IsNumber,
  IsString,
  IsOptional,
  IsObject,
  ValidateNested,
  IsDateString,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

export class MetadataDto {
  @IsString()
  sensorId: string;

  @IsString()
  @IsOptional()
  deviceType?: string;

  @IsString()
  @IsOptional()
  location?: string;
}

export class CreateMeasurementDto {
  @IsOptional()
  @Transform(({ value }) => {
    if (value instanceof Date) {
      return value.toISOString();
    }
    return value;
  })
  @IsDateString()
  timestamp?: string;

  @ValidateNested()
  @Type(() => MetadataDto)
  metadata: MetadataDto;

  @IsNumber()
  @IsOptional()
  temperature?: number;

  @IsNumber()
  @IsOptional()
  humidity?: number;

  @IsNumber()
  @IsOptional()
  illuminance?: number;

  @IsNumber()
  @IsOptional()
  pressure?: number;

  @IsObject()
  @IsOptional()
  additionalData?: Record<string, any>;
}

export class BulkMeasurementDto {
  @ValidateNested({ each: true })
  @Type(() => CreateMeasurementDto)
  measurements: CreateMeasurementDto[];
}
