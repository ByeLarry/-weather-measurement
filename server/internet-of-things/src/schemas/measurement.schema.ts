import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type MeasurementDocument = Measurement & Document;

@Schema({
  timeseries: {
    timeField: 'timestamp',
    metaField: 'metadata',
    granularity: 'minutes',
  },
  collection: 'sensor_measurements',
  timestamps: true,
})
export class Measurement {
  @Prop({
    required: false,
    type: Date,
    default: Date.now,
    index: true,
  })
  timestamp: Date;

  @Prop({
    type: {
      sensorId: { type: String, required: false, index: true },
      location: { type: String },
      deviceType: { type: String },
    },
    required: false,
    _id: false,
  })
  metadata: {
    sensorId: string;
    location?: string;
    deviceType?: string;
  };

  @Prop({ type: Number, min: -50, max: 100 })
  temperature?: number;

  @Prop({ type: Number, min: 0, max: 100 })
  humidity?: number;

  @Prop({ type: Number, min: 0 })
  illuminance?: number;

  @Prop({ type: Number, min: 0 })
  pressure?: number;

  @Prop({ type: Object, default: {} })
  additionalData?: Record<string, any>;
}

export const MeasurementSchema = SchemaFactory.createForClass(Measurement);

MeasurementSchema.index({ 'metadata.sensorId': 1, timestamp: -1 });
MeasurementSchema.index({ timestamp: -1 });
MeasurementSchema.index({ 'metadata.sensorId': 1, 'metadata.deviceType': 1 });
