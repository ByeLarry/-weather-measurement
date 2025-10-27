import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayInit,
  OnGatewayDisconnect,
  OnGatewayConnection,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { MeasurementsService } from '../services/measurements.service';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  namespace: '/sensors',
})
export class VisualizationGateway
  implements OnGatewayInit, OnGatewayDisconnect, OnGatewayConnection
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(VisualizationGateway.name);
  private connectedClients: Map<string, string[]> = new Map();

  constructor(private readonly measurementsService: MeasurementsService) {}

  afterInit() {
    this.logger.log('WebSocket Gateway initialized');
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    this.connectedClients.set(client.id, []);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    this.connectedClients.delete(client.id);
  }

  @SubscribeMessage('subscribe_sensor')
  async handleSubscribeToSensor(
    @MessageBody() data: { sensorId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { sensorId } = data;

    try {
      await client.join(`sensor_${sensorId}`);

      const clientSensors = this.connectedClients.get(client.id) || [];
      if (!clientSensors.includes(sensorId)) {
        clientSensors.push(sensorId);
        this.connectedClients.set(client.id, clientSensors);
      }

      const latestMeasurements =
        await this.measurementsService.getLatestBySensor(sensorId, 50);

      client.emit('historical_data', {
        sensorId,
        data: latestMeasurements,
        timestamp: new Date().toISOString(),
      });

      this.logger.log(`Client ${client.id} subscribed to sensor ${sensorId}`);

      return {
        status: 'subscribed',
        sensorId,
        dataCount: latestMeasurements.length,
      };
    } catch (error) {
      this.logger.error(
        `Error subscribing to sensor ${sensorId}:`,
        error.message,
      );
      return {
        status: 'error',
        message: error.message,
        sensorId,
      };
    }
  }

  @SubscribeMessage('unsubscribe_sensor')
  async handleUnsubscribeFromSensor(
    @MessageBody() data: { sensorId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { sensorId } = data;

    try {
      await client.leave(`sensor_${sensorId}`);

      const clientSensors = this.connectedClients.get(client.id) || [];
      const updatedSensors = clientSensors.filter((id) => id !== sensorId);
      this.connectedClients.set(client.id, updatedSensors);

      this.logger.log(
        `Client ${client.id} unsubscribed from sensor ${sensorId}`,
      );

      return { status: 'unsubscribed', sensorId };
    } catch (error) {
      this.logger.error(
        `Error unsubscribing from sensor ${sensorId}:`,
        error.message,
      );
      return {
        status: 'error',
        message: error.message,
        sensorId,
      };
    }
  }

  @SubscribeMessage('get_sensors_list')
  async handleGetSensorsList(@ConnectedSocket() client: Socket) {
    try {
      const sensors = await this.measurementsService.getSensorList();

      client.emit('sensors_list', {
        data: sensors,
        count: sensors.length,
        timestamp: new Date().toISOString(),
      });

      this.logger.debug(
        `Sent sensors list to client ${client.id}: ${sensors.length} sensors`,
      );
    } catch (error) {
      this.logger.error(`Error getting sensors list:`, error.message);
      client.emit('error', {
        message: 'Failed to get sensors list',
        error: error.message,
      });
    }
  }

  @SubscribeMessage('get_aggregated')
  async handleGetAggregated(
    @MessageBody()
    data: { sensorId: string; field: string; granularity?: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { sensorId, field, granularity = 'hour' } = data;

    try {
      const aggregatedData = await this.measurementsService.getAggregatedData(
        sensorId,
        field,
        granularity as 'minute' | 'hour' | 'day',
      );

      client.emit('aggregated_data', {
        sensorId,
        field,
        granularity,
        data: aggregatedData,
        timestamp: new Date().toISOString(),
      });

      this.logger.debug(`Sent aggregated data to client ${client.id}`);
    } catch (error) {
      this.logger.error(`Error getting aggregated data:`, error.message);
      client.emit('error', {
        message: 'Failed to get aggregated data',
        error: error.message,
        sensorId,
        field,
      });
    }
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: Socket) {
    client.emit('pong', {
      timestamp: new Date().toISOString(),
      clientId: client.id,
    });
  }

  broadcastMeasurement(measurement: any) {
    try {
      const sensorId = measurement.metadata?.sensorId;

      if (!sensorId) {
        this.logger.warn('Measurement without sensorId received');
        return;
      }

      this.server.to(`sensor_${sensorId}`).emit('new_measurement', {
        sensorId,
        data: measurement,
        timestamp: new Date().toISOString(),
      });

      this.server.emit('global_measurement', {
        sensorId,
        data: measurement,
        timestamp: new Date().toISOString(),
      });

      this.logger.debug(`Broadcasted measurement from sensor ${sensorId}`);
    } catch (error) {
      this.logger.error(`Error broadcasting measurement:`, error.message);
    }
  }

  getConnectionStats() {
    const totalClients = this.connectedClients.size;
    const sensorsWithSubscribers = new Set();

    for (const sensorIds of this.connectedClients.values()) {
      sensorIds.forEach((id) => sensorsWithSubscribers.add(id));
    }

    return {
      totalClients,
      activeSensors: sensorsWithSubscribers.size,
      timestamp: new Date().toISOString(),
    };
  }

  @SubscribeMessage('get_connection_stats')
  handleGetConnectionStats(@ConnectedSocket() client: Socket) {
    const stats = this.getConnectionStats();
    client.emit('connection_stats', stats);
    return stats;
  }

  broadcastToAll(event: string, data: any) {
    this.server.emit(event, {
      ...data,
      timestamp: new Date().toISOString(),
    });
  }

  broadcastToSensor(sensorId: string, event: string, data: any) {
    this.server.to(`sensor_${sensorId}`).emit(event, {
      ...data,
      sensorId,
      timestamp: new Date().toISOString(),
    });
  }
}
