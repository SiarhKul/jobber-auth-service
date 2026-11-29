import express, { Express } from 'express';

import 'express-async-errors';
import { start } from './server';
import { databaseConnection } from './database';
import { config } from './configuration';
import { initializeAuthModel } from './models/auth.schema';

const initialize = async (): Promise<void> => {
  const app: Express = express();

  config.cloudinaryConfig();

  await databaseConnection();
  await initializeAuthModel();
  start(app);
};

initialize();
