import type { Application } from 'express';
import { authRoutes } from './routes/auth';
import { verifyGatewayRequest } from '@SiarhKul/jobber-shared';
import { currentUserRoutes } from './routes/current-user';
import { healthRoutes } from './routes/health';
import { searchRoutes } from './routes/search';
import { seedRoutes } from './routes/seed';

const BASE_PATH = '/api/v1/auth';

export function appRoutes(app: Application): void {
  app.use('', healthRoutes()); //not-protected
  app.use(BASE_PATH, searchRoutes()); //not-protected
  app.use(BASE_PATH, seedRoutes());

  app.use(BASE_PATH, verifyGatewayRequest, authRoutes()); //not-protected
  app.use(BASE_PATH, verifyGatewayRequest, currentUserRoutes()); //protected
}
