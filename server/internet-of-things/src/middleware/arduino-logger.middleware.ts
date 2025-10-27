import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class ArduinoLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('ArduinoLogger');

  use(req: Request, res: Response, next: NextFunction) {
    const { method, originalUrl, body, headers } = req;
    const userAgent = headers['user-agent'] || '';

    const isArduinoRequest =
      userAgent.includes('ESP8266') ||
      userAgent.includes('Arduino') ||
      originalUrl.includes('/api/measurements');

    if (isArduinoRequest) {
      const startTime = Date.now();

      this.logger.log(
        `📡 ${method} ${originalUrl} - User-Agent: ${userAgent} - IP: ${req.ip}`,
      );

      if (method === 'POST' && body) {
        const sensorId = body.metadata?.sensorId || 'unknown';
        this.logger.debug(
          `📊 Sensor Data from ${sensorId}:`,
          JSON.stringify(body, null, 2),
        );
      }

      const originalSend = res.send;
      res.send = function (data) {
        const duration = Date.now() - startTime;
        const logger = new Logger('ArduinoLogger');

        logger.log(`📤 Response ${res.statusCode} in ${duration}ms`);

        if (res.statusCode >= 400) {
          logger.error(`❌ Error response: ${data}`);
        }

        return originalSend.call(this, data);
      };
    }

    next();
  }
}
