import {
  Controller,
  Post,
  Body,
  Get,
  Query,
  HttpCode,
  HttpStatus,
  Logger,
  BadRequestException,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import { MeasurementsService } from '../services/measurements.service';
import { ArduinoSimpleDto } from '../dtos/arduino-simple.dto';
import { CreateMeasurementDto } from '../dtos/create-measurement.dto';
import { VisualizationGateway } from '../gateways/visualization.gateway';

@Controller('api/measurements')
export class ArduinoMeasurementsController {
  private readonly logger = new Logger(ArduinoMeasurementsController.name);

  constructor(
    private readonly measurementsService: MeasurementsService,
    private readonly visualizationGateway: VisualizationGateway,
  ) {}

  @Get('test-connection')
  async testConnection() {
    return {
      success: true,
      message: 'Server is ready to receive Arduino data',
      server: {
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      },
      expectedFormat: {
        method: 'POST',
        endpoint: '/api/measurements',
        contentType: 'application/json',
        body: {
          valueA: 'temperature (number)',
          valueB: 'humidity (number)',
          valueC: 'light (number)',
        },
        example: {
          valueA: 25,
          valueB: 60,
          valueC: 512,
        },
      },
    };
  }

  @Get('sensors')
  async getSensors() {
    try {
      const sensors = await this.measurementsService.getSensorList();

      return {
        success: true,
        data: sensors,
        count: sensors.length,
      };
    } catch (error) {
      this.logger.error(`Error fetching sensors: ${error.message}`);
      return {
        success: false,
        data: [],
        count: 0,
        error: error.message,
      };
    }
  }

  @Get('latest')
  async getLatestData(@Query('sensorId') sensorId?: string) {
    const id = sensorId || 'ESP8266_Arduino_001';

    const latestData = await this.measurementsService.getLatestBySensor(id, 1);

    if (latestData.length === 0) {
      return {
        success: false,
        message: `No data found for sensor ${id}`,
        sensorId: id,
      };
    }

    const measurement = latestData[0];

    return {
      success: true,
      sensorId: id,
      data: {
        timestamp: measurement.timestamp,
        valueA: measurement.temperature,
        valueB: measurement.humidity,
        valueC: measurement.illuminance,
        originalData: {
          temperature: measurement.temperature,
          humidity: measurement.humidity,
          illuminance: measurement.illuminance,
        },
      },
    };
  }

  @Get('stats')
  async getSensorStats(@Query('sensorId') sensorId?: string) {
    const id = sensorId || 'ESP8266_Arduino_001';

    const stats = await this.measurementsService.getSensorStats(id);

    if (!stats) {
      return {
        success: false,
        message: `No statistics found for sensor ${id}`,
        sensorId: id,
      };
    }

    return {
      success: true,
      sensorId: id,
      stats,
    };
  }

  @Get()
  async getMeasurements(
    @Query('sensorId') sensorId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit', new DefaultValuePipe(5000), ParseIntPipe) limit?: number,
  ) {
    try {
      const measurements = await this.measurementsService.findFiltered(
        sensorId,
        from,
        to,
        limit,
      );

      return {
        success: true,
        data: measurements,
        count: measurements.length,
      };
    } catch (error) {
      this.logger.error(`Error fetching measurements: ${error.message}`);
      return {
        success: false,
        data: [],
        count: 0,
        error: error.message,
      };
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async receiveArduinoData(@Body() arduinoData: ArduinoSimpleDto) {
    try {
      this.logger.log(
        `Received Arduino data: A=${arduinoData.valueA}, B=${arduinoData.valueB}, C=${arduinoData.valueC}`,
      );

      if (
        arduinoData.valueA === undefined &&
        arduinoData.valueB === undefined &&
        arduinoData.valueC === undefined
      ) {
        throw new BadRequestException('No sensor data provided');
      }

      const measurementData: CreateMeasurementDto = {
        timestamp: new Date().toISOString(),
        metadata: {
          sensorId: 'ESP8266_Arduino_001',
          deviceType: 'Arduino/ESP8266',
          location: 'Kirov, Russia',
        },
        temperature: arduinoData.valueA,
        humidity: arduinoData.valueB,
        illuminance: arduinoData.valueC,
        additionalData: {
          source: 'Arduino Direct POST',
          receivedAt: new Date().toISOString(),
          rawData: {
            valueA: arduinoData.valueA,
            valueB: arduinoData.valueB,
            valueC: arduinoData.valueC,
          },
        },
      };

      const savedMeasurement =
        await this.measurementsService.create(measurementData);

      this.visualizationGateway.broadcastMeasurement(
        savedMeasurement.toObject(),
      );

      this.logger.log(
        `✅ Data saved: Temp=${arduinoData.valueA}°C, ` +
          `Humidity=${arduinoData.valueB}%, ` +
          `Light=${arduinoData.valueC}`,
      );

      return {
        success: true,
        message: 'Data received successfully',
        timestamp: savedMeasurement.timestamp,
        dataId: savedMeasurement._id,
      };
    } catch (error) {
      this.logger.error(
        `❌ Error processing Arduino data: ${error.message}`,
        error.stack,
      );

      return {
        success: false,
        message: 'Failed to process sensor data',
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }
}
