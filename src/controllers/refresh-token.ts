import { getUserByUsername } from '@auth/services/auth.service';
import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { NotAuthorizedError } from '@SiarhKul/jobber-shared';
import { signToken } from '../services/auth.service';

export async function token(req: Request, res: Response): Promise<void> {
  const existingUser = await getUserByUsername(req.params.username);
  if (existingUser?.id == null || existingUser.id !== req.currentUser?.id) {
    throw new NotAuthorizedError('Authentication is required', 'RefreshToken token() method');
  }

  const userJWT = signToken(existingUser.id, existingUser.email, existingUser.username);
  res.status(StatusCodes.OK).json({ message: 'Refresh token', user: existingUser, token: userJWT });
}
