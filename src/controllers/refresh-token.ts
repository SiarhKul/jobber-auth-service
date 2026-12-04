import { getUserByUsername } from '@auth/services/auth.service';
import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { IAuthDocument } from '@SiarhKul/jobber-shared';
import { signToken } from '../services/auth.service';

export async function token(req: Request, res: Response): Promise<void> {
  const existingUser: IAuthDocument = await getUserByUsername(req.params.username);
  const userJWT: string = signToken(existingUser.id!, existingUser.email!, existingUser.username!);
  res.status(StatusCodes.OK).json({ message: 'Refresh token', user: existingUser, token: userJWT });
}
