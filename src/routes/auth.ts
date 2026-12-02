import {
  changePassword,
  createForgotpassword as forgotpassword,
  resetPassword
} from '@auth/controllers/password';
import { read } from '@auth/controllers/signin';
import { create } from '@auth/controllers/signup';
import { update } from '@auth/controllers/veryfy-email';
import express, { Router } from 'express';

const router: Router = express.Router();

export function authRoutes(): Router {
  router.post('/signup', create);
  router.post('/signin', read);
  router.post('/verify-email', update);
  router.post('/forgot-password', forgotpassword);
  router.post('/reset-password/:token', resetPassword);
  router.post('/change-password', changePassword);

  return router;
}
