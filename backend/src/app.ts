import cors from 'cors';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pingDatabase } from './config/db.js';

import authRouter from './modules/auth/index.js';
import adminRouter from './modules/admin/index.js';
import catalogRouter from './modules/catalog/index.js';
import inboundRouter from './modules/inbound/index.js';
import inventoryRouter from './modules/inventory/index.js';
import ordersRouter from './modules/orders/index.js';
import returnsRouter from './modules/returns/index.js';
import debtRouter from './modules/debt/index.js';
import reportsRouter from './modules/reports/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
  details?: unknown;
}

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const dbOk = await pingDatabase();
      res.json({
        success: true,
        data: {
          service: 'kinetic-erp-backend',
          status: dbOk ? 'ok' : 'degraded',
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/catalog', catalogRouter);
  app.use('/api/inbound', inboundRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/returns', returnsRouter);
  app.use('/api/debt', debtRouter);
  app.use('/api/reports', reportsRouter);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Endpoint không tồn tại.',
      },
    });
  });

  app.use((err: AppError, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    const code = err.code || (status === 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR');
    if (status >= 500) {
      console.error('[API Error]', err);
    }
    res.status(status).json({
      success: false,
      error: {
        code,
        message: err.message || 'Đã xảy ra lỗi hệ thống.',
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
  });

  return app;
}

const app = createApp();
export default app;
