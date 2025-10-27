/* eslint-disable prettier/prettier */
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { MeasurementsService } from './services/measurements.service';

import { VisualizationGateway } from './gateways/visualization.gateway';

import { Measurement, MeasurementSchema } from './schemas/measurement.schema';
import { ArduinoMeasurementsController } from './controllers/arduino-measurements.controller';

@Module({
  imports: [
    MongooseModule.forRoot('mongodb://localhost:27017/sensor_dashboard', {
      retryWrites: true,
      w: 'majority',
    }),
    MongooseModule.forFeature([
      { name: Measurement.name, schema: MeasurementSchema },
    ]),
  ],
  controllers: [ArduinoMeasurementsController],
  providers: [MeasurementsService, VisualizationGateway],
})
export class AppModule {}
