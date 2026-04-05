import {HttpErrors} from '@loopback/rest';
import * as jwt from 'jsonwebtoken';
import {UserRepository} from './repositories';


const SECRET_KEY = 'secretkey';

//  Generate token
export function generateToken(user: { userId: number; fkroleId: number; password: string }, expiresIn: string = '1h') {
  return jwt.sign(
    {
      id: user.userId,
      role: user.fkroleId,
      pwdHash: user.password,
    },
    SECRET_KEY as unknown as jwt.Secret,
    { expiresIn } as jwt.SignOptions
  );
}

// 🔹 Verify token
export async function verifyToken(token: string, userRepo?: UserRepository): Promise<any> {
  let decoded: any;

  try {
    decoded = jwt.verify(token, SECRET_KEY as unknown as jwt.Secret);
  } catch (err) {
    throw new HttpErrors.Unauthorized('Invalid token');
  }

  if (userRepo) {
    const user = await userRepo.findById(decoded.id);
    if (!user) throw new HttpErrors.Unauthorized('User not found');

    if (decoded.pwdHash && decoded.pwdHash !== user.password) {
      throw new HttpErrors.Unauthorized('Token invalid due to password change');
    }
  }

  return decoded;
}
