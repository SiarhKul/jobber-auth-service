import {
  getAuthUserById,
  getAuthUserByVerificationToken,
  updateVerifyEmailField
} from '@auth/services/auth.service';
import { BadRequestError } from '@SiarhKul/jobber-shared';
import { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';

export async function update(req: Request, res: Response): Promise<void> {
  const { token } = req.body;
  const user =
    typeof token === 'string' && token.length > 0
      ? await getAuthUserByVerificationToken(token)
      : null;

  if (!user?.id || !(await updateVerifyEmailField(user.id, token))) {
    throw new BadRequestError(
      'Verification token is either invalid or is already used.',
      'VerifyEmail update() method'
    );
  }

  const updatedUser = await getAuthUserById(user.id);

  res.status(StatusCodes.OK).json({
    message: 'Email verified successfully',
    user: updatedUser
  });
}
