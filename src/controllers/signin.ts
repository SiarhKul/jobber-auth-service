import { signinSchema } from './../schemas/signin';

import { AuthModel } from '@auth/models/auth.schema';
import { signToken } from '@auth/services/auth.service';
import { Request, Response } from 'express';
import { isEmail } from 'validator';
import { BadRequestError, firstLetterUppercase, lowerCase } from '@SiarhKul/jobber-shared';
import { StatusCodes } from 'http-status-codes';

export async function read(req: Request, res: Response): Promise<void> {
  const { error } = await signinSchema.validate(req.body);
  if (error?.details) {
    throw new BadRequestError(error.details[0].message, 'Signin read() method error');
  }

  const { username, password } = req.body;

  const existingUser = await AuthModel.findOne({
    where: isEmail(username)
      ? { email: lowerCase(username) }
      : { username: firstLetterUppercase(username) }
  });

  if (!existingUser) {
    throw new BadRequestError('Invalid credentials', 'Signin read() method error');
  }

  const { id, username: userName, email, password: hashedPassword } = existingUser.dataValues;

  if (id == null || !(await existingUser.comparePassword(password, hashedPassword))) {
    throw new BadRequestError('Invalid credentials', 'Signin read() method error');
  }

  const userJWT = signToken(id, email, userName);

  res.status(StatusCodes.OK).json({
    message: 'User login successful',
    user: {
      id,
      username: userName,
      email
    },
    token: userJWT
  });
}
