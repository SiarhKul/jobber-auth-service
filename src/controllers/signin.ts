import { loginSchema } from '@auth/schemes/signin';
import { getUserByEmail, getUserByUsername } from '@auth/services/auth.service';
import { BadRequestError, IAuthDocument, StatusCodes } from '@jobber/shared';
import { Request, Response } from 'express';
import { isEmail } from 'validator';

export async function read(req: Request, res: Response): Promise<void> {
  const { error, details } = await loginSchema.validate(req.body);
  if (error?.details) {
    throw new BadRequestError(details[0].message, 'Signin read() method error');
  }

  const { username, password } = req.body;
  const isValidEmail = isEmail(username);
  let existingUser: IAuthDocument;

  if (isValidEmail) {
    existingUser = await getUserByEmail(username);
  } else {
    existingUser = await getUserByUsername(username);
  }

  if (!existingUser) {
    throw new BadRequestError('Invalid credentials', 'Signin read() method error');
  }

  const passwordsMatch = await existingUser.comparePassword(password);
  if (!passwordsMatch) {
    throw new BadRequestError('Invalid credentials', 'Signin read() method error');
  }

  const userJWT = existingUser.createJWT();
  const { _id, username: userName, email, isSeller, role } = existingUser;

  res.status(StatusCodes.OK).json({
    message: 'User login successful',
    user: {
      id: _id,
      username: userName,
      email,
      isSeller,
      role
    },
    token: userJWT
  });
}
