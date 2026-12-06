import crypto from 'crypto';

import { changePasswordSchema, emailSchema, passwordSchema } from '@auth/schemas/password';
import {
  getAuthUserByPasswordToken,
  getUserByEmail,
  updatePassword,
  updatePasswordToken
} from '@auth/services/auth.service';
import { publishDirectMessage } from '@auth/queues/auth.producer';
import { BadRequestError, IEmailMessageDetails, NotAuthorizedError } from '@SiarhKul/jobber-shared';
import { Request, Response } from 'express';
import { authChannel } from '@auth/server';
import { StatusCodes } from 'http-status-codes';

import { config } from '../configuration';
import { AuthModel } from '@auth/models/auth.schema';

export async function createForgotpassword(req: Request, res: Response): Promise<void> {
  const { error } = await Promise.resolve(emailSchema.validate(req.body));
  if (error?.details) {
    throw new BadRequestError(error.details[0].message, 'Password create() method error');
  }

  const { email } = req.body;

  const existingUser = await getUserByEmail(email);

  if (existingUser?.id == null) {
    throw new BadRequestError('Invalid credentials', 'Password create() method error');
  }

  const randomBytes: Buffer = await Promise.resolve(crypto.randomBytes(20));
  const randomCharacters: string = randomBytes.toString('hex');
  const date: Date = new Date();
  date.setHours(date.getHours() + 1);

  await updatePasswordToken(existingUser.id, randomCharacters, date);

  const resetLink = `${config.CLIENT_URL}/reset_password?token=${randomCharacters}`;

  const messageDetails: IEmailMessageDetails = {
    receiverEmail: existingUser.email,
    resetLink,
    username: existingUser.username,
    template: 'forgotPassword'
  };

  await publishDirectMessage(
    authChannel,
    'jobber-email-notification',
    'auth-email',
    JSON.stringify(messageDetails),
    'Forgot password message sent to notification service'
  );
  res.status(StatusCodes.OK).json({ message: 'Password reset email sent.' });
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const { error } = await Promise.resolve(passwordSchema.validate(req.body));
  if (error?.details) {
    throw new BadRequestError(error.details[0].message, 'Password resetPassword() method error');
  }

  const { password, confirmPassword } = req.body;
  const { token } = req.params;

  if (password !== confirmPassword) {
    throw new BadRequestError('Passwords do not match', 'Password resetPassword() method error');
  }

  const existingUser = await getAuthUserByPasswordToken(token);
  const id = existingUser?.getDataValue('id');
  if (!existingUser || id == null) {
    throw new BadRequestError('Reset token has expired', 'Password resetPassword() method error');
  }

  const hashedPassword = await existingUser.hashPassword(password);
  if (!(await updatePassword(id, hashedPassword, { resetToken: token }))) {
    throw new BadRequestError('Reset token has expired', 'Password resetPassword() method error');
  }

  const messageDetails: IEmailMessageDetails = {
    receiverEmail: existingUser.getDataValue('email'),
    username: existingUser.getDataValue('username'),
    template: 'resetPasswordSuccess'
  };

  await publishDirectMessage(
    authChannel,
    'jobber-email-notification',
    'auth-email',
    JSON.stringify(messageDetails),
    'Reset password success message sent to notification service.'
  );

  res.status(StatusCodes.OK).json({ message: 'Password successfully updated.' });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const id = req.currentUser?.id;
  if (id == null) {
    throw new NotAuthorizedError('Authentication is required', 'Password changePassword() method');
  }

  const { error } = await Promise.resolve(changePasswordSchema.validate(req.body));
  if (error?.details) {
    throw new BadRequestError(error.details[0].message, 'Password changePassword() method error');
  }

  const { currentPassword, newPassword } = req.body;
  const existingUser = await AuthModel.findByPk(id);
  if (!existingUser) {
    throw new BadRequestError('Invalid password', 'Password changePassword() method error');
  }

  const password = existingUser.getDataValue('password');
  if (!(await existingUser.comparePassword(currentPassword, password))) {
    throw new BadRequestError('Invalid password', 'Password changePassword() method error');
  }

  const hashedPassword = await existingUser.hashPassword(newPassword);
  if (!(await updatePassword(id, hashedPassword, { currentHash: password }))) {
    throw new BadRequestError('Invalid password', 'Password changePassword() method error');
  }

  const messageDetails: IEmailMessageDetails = {
    receiverEmail: existingUser.getDataValue('email'),
    username: existingUser.getDataValue('username'),
    template: 'resetPasswordSuccess'
  };

  await publishDirectMessage(
    authChannel,
    'jobber-email-notification',
    'auth-email',
    JSON.stringify(messageDetails),
    'Password change success message sent to notification service.'
  );

  res.status(StatusCodes.OK).json({ message: 'Password successfully updated.' });
}
