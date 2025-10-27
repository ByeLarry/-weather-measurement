export interface MeasurementData {
  timestamp?: string | Date;
  metadata: {
    sensorId: string;
    deviceType?: string;
    location?: string;
  };
  temperature?: number;
  humidity?: number;
  illuminance?: number;
  pressure?: number;
  additionalData?: Record<string, any>;
}

export function normalizeMeasurementData(data: any): MeasurementData {
  return {
    timestamp:
      data.timestamp instanceof Date
        ? data.timestamp.toISOString()
        : data.timestamp,
    metadata: {
      sensorId: data.metadata.sensorId,
      deviceType: data.metadata.deviceType,
      location: data.metadata.location,
    },
    temperature:
      typeof data.temperature === 'number' ? data.temperature : undefined,
    humidity: typeof data.humidity === 'number' ? data.humidity : undefined,
    illuminance:
      typeof data.illuminance === 'number' ? data.illuminance : undefined,
    pressure: typeof data.pressure === 'number' ? data.pressure : undefined,
    additionalData: data.additionalData || {},
  };
}
