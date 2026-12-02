import { authChannel } from '@auth/queues/auth.queue';
import { publishDirectMessage } from '@auth/queues/auth.producer';
import {
  getAuthUserById,
  getUserByEmail,
  updateVerifyEmailField
} from '@auth/services/auth.service';
import { BadRequestError } from '@global/helpers/error-handler';
import { config } from '@root/config';
import { IAuthDocument, IEmailMessageDetails } from '@SiarhKul/jobber-shared';
import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { lowerCase } from 'lodash';
import { randomBytes } from 'crypto';

export async function read(req: Request, res: Response): Promise<void> {
  let user = null;

  const existingUser: IAuthDocument = await getAuthUserById(req.currentUser!.id);

  if (Object.keys(existingUser).length) {
    user = existingUser;
  }

  res.status(StatusCodes.OK).json({ message: 'Authenticated user', user });
}

export async function resendEmail(req: Request, res: Response): Promise<void> {
  const { email, userId } = req.body;
  const result: IAuthDocument = await getUserByEmail(lowerCase(email));

  if (!result) {
    throw new BadRequestError('Email is invalid', 'CurrentUser resendEmail() method error');
  }

  const verificationToken: string = randomBytes(20).toString('hex');
  const verificationLink = `${config.CLIENT_URL}/confirm_email?token=${verificationToken}`;
  await updateVerifyEmailField(parseInt(userId, 10), 0, verificationToken);

  const messageDetails: IEmailMessageDetails = {
    receiverEmail: result.email,
    verifyLink: verificationLink,
    template: 'verifyEmail'
  };

  await publishDirectMessage(
    authChannel,
    'jobber-email-notification',
    'auth-email',
    JSON.stringify(messageDetails),
    'Verify email message has been sent to notification service.'
  );

  const updtedUser = await getAuthUserById(parseInt(userId));

  res
    .status(StatusCodes.CREATED)
    .json({ message: 'Verification email sent successfully', user: result });
}
