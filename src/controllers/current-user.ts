import { authChannel } from '@auth/server';
import { publishDirectMessage } from '@auth/queues/auth.producer';
import { getAuthUserById, updateVerificationField } from '@auth/services/auth.service';
import { config } from '@auth/configuration';
import { BadRequestError, IEmailMessageDetails, NotAuthorizedError } from '@SiarhKul/jobber-shared';
import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { randomBytes } from 'crypto';

export async function read(req: Request, res: Response): Promise<void> {
  const id = req.currentUser?.id;
  if (id == null) {
    throw new NotAuthorizedError('Authentication is required', 'CurrentUser read() method');
  }
  const user = await getAuthUserById(id);

  res.status(StatusCodes.OK).json({ message: 'Authenticated user', user });
}

export async function resendEmail(req: Request, res: Response): Promise<void> {
  const id = req.currentUser?.id;
  if (id == null) {
    throw new NotAuthorizedError('Authentication is required', 'CurrentUser resendEmail() method');
  }

  const { email, userId } = req.body;
  const user = await getAuthUserById(id);
  if (
    !user ||
    String(userId) !== String(id) ||
    typeof email !== 'string' ||
    email.toLowerCase() !== user.email
  ) {
    throw new BadRequestError(
      'Account details are invalid',
      'CurrentUser resendEmail() method error'
    );
  }

  const verificationToken: string = randomBytes(20).toString('hex');
  const verificationLink = `${config.CLIENT_URL}/confirm_email?v_token=${verificationToken}`;
  await updateVerificationField(id, 0, verificationToken);

  const messageDetails: IEmailMessageDetails = {
    receiverEmail: user.email,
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

  res.status(StatusCodes.CREATED).json({ message: 'Verification email sent successfully', user });
}
