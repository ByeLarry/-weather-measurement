import { IsNumber, IsOptional } from 'class-validator';

export class ArduinoSimpleDto {
  @IsNumber()
  @IsOptional()
  valueA?: number;

  @IsNumber()
  @IsOptional()
  valueB?: number;

  @IsNumber()
  @IsOptional()
  valueC?: number;
}
