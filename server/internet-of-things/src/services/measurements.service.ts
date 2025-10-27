import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Measurement,
  MeasurementDocument,
} from '../schemas/measurement.schema';
import { CreateMeasurementDto } from '../dtos/create-measurement.dto';

@Injectable()
export class MeasurementsService {
  private readonly logger = new Logger(MeasurementsService.name);

  constructor(
    @InjectModel(Measurement.name)
    private measurementModel: Model<MeasurementDocument>,
  ) {}

  async create(
    createMeasurementDto: CreateMeasurementDto,
  ): Promise<MeasurementDocument> {
    try {
      const measurementData = {
        ...createMeasurementDto,
        timestamp: createMeasurementDto.timestamp
          ? new Date(createMeasurementDto.timestamp)
          : new Date(),
      };

      const measurement = new this.measurementModel(measurementData);
      const savedMeasurement = await measurement.save();

      this.logger.debug(`Measurement saved with ID: ${savedMeasurement._id}`);
      return savedMeasurement;
    } catch (error) {
      this.logger.error(
        `Error creating measurement: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async createBulk(
    measurements: CreateMeasurementDto[],
  ): Promise<MeasurementDocument[]> {
    try {
      const docs = measurements.map((measurement) => ({
        ...measurement,
        timestamp: measurement.timestamp
          ? new Date(measurement.timestamp)
          : new Date(),
      }));

      const savedMeasurements = await this.measurementModel.insertMany(docs);

      this.logger.debug(
        `Bulk insert completed: ${savedMeasurements.length} measurements`,
      );
      return savedMeasurements;
    } catch (error) {
      this.logger.error(
        `Error creating bulk measurements: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async findFiltered(
    sensorId?: string,
    from?: string,
    to?: string,
    limit: number = 1000,
  ): Promise<MeasurementDocument[]> {
    try {
      const query: any = {};

      if (sensorId) {
        query['metadata.sensorId'] = sensorId;
      }

      if (from && to) {
        query.timestamp = {
          $gte: new Date(from),
          $lte: new Date(to),
        };
      } else if (from) {
        query.timestamp = { $gte: new Date(from) };
      } else if (to) {
        query.timestamp = { $lte: new Date(to) };
      }

      const measurements = await this.measurementModel
        .find(query)
        .sort({ timestamp: -1 })
        .limit(limit)
        .exec();

      this.logger.debug(
        `Found ${measurements.length} measurements with filters`,
      );
      return measurements;
    } catch (error) {
      this.logger.error(
        `Error finding filtered measurements: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async getLatestBySensor(
    sensorId: string,
    limit: number = 100,
  ): Promise<MeasurementDocument[]> {
    try {
      const measurements = await this.measurementModel
        .find({ 'metadata.sensorId': sensorId })
        .sort({ timestamp: -1 })
        .limit(limit)
        .exec();

      this.logger.debug(
        `Found ${measurements.length} latest measurements for sensor ${sensorId}`,
      );
      return measurements;
    } catch (error) {
      this.logger.error(
        `Error getting latest measurements for sensor ${sensorId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async getAggregatedData(
    sensorId: string,
    field: string,
    granularity: 'minute' | 'hour' | 'day' = 'hour',
  ) {
    try {
      const groupBy = {
        minute: {
          year: { $year: '$timestamp' },
          month: { $month: '$timestamp' },
          day: { $dayOfMonth: '$timestamp' },
          hour: { $hour: '$timestamp' },
          minute: { $minute: '$timestamp' },
        },
        hour: {
          year: { $year: '$timestamp' },
          month: { $month: '$timestamp' },
          day: { $dayOfMonth: '$timestamp' },
          hour: { $hour: '$timestamp' },
        },
        day: {
          year: { $year: '$timestamp' },
          month: { $month: '$timestamp' },
          day: { $dayOfMonth: '$timestamp' },
        },
      };

      const aggregatedData = await this.measurementModel.aggregate([
        {
          $match: {
            'metadata.sensorId': sensorId,
            [field]: { $exists: true, $ne: null },
          },
        },
        {
          $group: {
            _id: groupBy[granularity],
            avgValue: { $avg: `$${field}` },
            minValue: { $min: `$${field}` },
            maxValue: { $max: `$${field}` },
            count: { $sum: 1 },
            timestamp: { $first: '$timestamp' },
          },
        },
        {
          $sort: { timestamp: 1 },
        },
      ]);

      this.logger.debug(
        `Aggregated ${aggregatedData.length} data points for ${field}`,
      );
      return aggregatedData;
    } catch (error) {
      this.logger.error(
        `Error getting aggregated data: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async getSensorList(): Promise<
    Array<{
      sensorId: string;
      lastSeen: Date;
      deviceType?: string;
      location?: string;
    }>
  > {
    try {
      const sensors = await this.measurementModel.aggregate([
        {
          $group: {
            _id: '$metadata.sensorId',
            lastSeen: { $max: '$timestamp' },
            deviceType: { $first: '$metadata.deviceType' },
            location: { $first: '$metadata.location' },
            measurementCount: { $sum: 1 },
          },
        },
        {
          $project: {
            sensorId: '$_id',
            lastSeen: 1,
            deviceType: 1,
            location: 1,
            measurementCount: 1,
            _id: 0,
          },
        },
        {
          $sort: { lastSeen: -1 },
        },
      ]);

      this.logger.debug(`Found ${sensors.length} active sensors`);
      return sensors;
    } catch (error) {
      this.logger.error(
        `Error getting sensor list: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async getSensorStats(sensorId: string): Promise<any> {
    try {
      const stats = await this.measurementModel.aggregate([
        {
          $match: { 'metadata.sensorId': sensorId },
        },
        {
          $group: {
            _id: '$metadata.sensorId',
            totalMeasurements: { $sum: 1 },
            firstMeasurement: { $min: '$timestamp' },
            lastMeasurement: { $max: '$timestamp' },
            avgTemperature: { $avg: '$temperature' },
            avgHumidity: { $avg: '$humidity' },
            avgIlluminance: { $avg: '$illuminance' },
            avgPressure: { $avg: '$pressure' },
            minTemperature: { $min: '$temperature' },
            maxTemperature: { $max: '$temperature' },
            minHumidity: { $min: '$humidity' },
            maxHumidity: { $max: '$humidity' },
            minIlluminance: { $min: '$illuminance' },
            maxIlluminance: { $max: '$illuminance' },
            minPressure: { $min: '$pressure' },
            maxPressure: { $max: '$pressure' },
          },
        },
      ]);

      return stats.length > 0 ? stats[0] : null;
    } catch (error) {
      this.logger.error(
        `Error getting sensor stats for ${sensorId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async deleteMeasurements(
    sensorId?: string,
    olderThan?: Date,
  ): Promise<{ deletedCount: number }> {
    try {
      const query: any = {};

      if (sensorId) {
        query['metadata.sensorId'] = sensorId;
      }

      if (olderThan) {
        query.timestamp = { $lt: olderThan };
      }

      const result = await this.measurementModel.deleteMany(query);

      this.logger.log(`Deleted ${result.deletedCount} measurements`);
      return { deletedCount: result.deletedCount };
    } catch (error) {
      this.logger.error(
        `Error deleting measurements: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async getRecentMeasurements(
    limit: number = 50,
  ): Promise<MeasurementDocument[]> {
    try {
      const measurements = await this.measurementModel
        .find()
        .sort({ timestamp: -1 })
        .limit(limit)
        .populate('metadata')
        .exec();

      return measurements;
    } catch (error) {
      this.logger.error(
        `Error getting recent measurements: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async getMeasurementById(id: string): Promise<MeasurementDocument | null> {
    try {
      const measurement = await this.measurementModel.findById(id).exec();
      return measurement;
    } catch (error) {
      this.logger.error(
        `Error getting measurement by ID ${id}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  async updateMeasurement(
    id: string,
    updateData: Partial<CreateMeasurementDto>,
  ): Promise<MeasurementDocument | null> {
    try {
      const updatedMeasurement = await this.measurementModel
        .findByIdAndUpdate(id, updateData, { new: true })
        .exec();

      if (updatedMeasurement) {
        this.logger.debug(`Measurement ${id} updated successfully`);
      }

      return updatedMeasurement;
    } catch (error) {
      this.logger.error(
        `Error updating measurement ${id}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
