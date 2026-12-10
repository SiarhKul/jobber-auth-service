import { Request, Response } from 'express';
import { faker } from '@faker-js/faker';
import { randomBytes, randomUUID } from 'crypto';
import { sample } from 'lodash';
import { createdAndPublishAuthUser } from '@auth/services/auth.service';
import { StatusCodes } from 'http-status-codes';
import { BadRequestError } from '@SiarhKul/jobber-shared';

function generateUsername(minLength: number, maxLength: number): string {
  const length = faker.number.int({ min: minLength, max: maxLength });
  return faker.string.alphanumeric(length);
}

function firstLetterUppercase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export async function create(req: Request, res: Response): Promise<void> {
  const { count } = req.params;
  const userCount = Number(count);
  if (!/^\d+$/.test(count) || !Number.isSafeInteger(userCount) || userCount < 1) {
    throw new BadRequestError('Count must be a positive integer', 'Seed create() method error');
  }
  const usernames: string[] = [];

  for (let i = 0; i < userCount; i++) {
    const username = generateUsername(1, 12);
    usernames.push(firstLetterUppercase(username));
  }

  const users = [];
  for (const username of usernames) {
    const email = faker.internet.email().toLowerCase();
    const password = 'qwerty';
    const country = faker.location.country();
    const profilePicture = faker.image.urlPicsumPhotos();
    const profilePublicId = randomUUID();
    const emailVerificationToken = randomBytes(20).toString('hex');

    const user = {
      username: firstLetterUppercase(username),
      email,
      profilePublicId,
      password,
      country,
      profilePicture,
      emailVerificationToken,
      emailVerified: sample([0, 1])
    };

    users.push(user);

    await createdAndPublishAuthUser(user);
  }

  res.status(StatusCodes.CREATED).json({ message: 'Seed users generated', users });
}
