import {repository} from '@loopback/repository';
import {HttpErrors, post, requestBody} from '@loopback/rest';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import {UserRepository} from '../repositories';

export class AuthController {
  constructor(
    @repository(UserRepository)
    public userRepo: UserRepository,
  ) {}

  @post('/login')
  async login(
    @requestBody() data: {email: string; password: string},
  ) {

    const user = await this.userRepo.findOne({
      where: {email: data.email},
    });

    if (!user) {
      throw new HttpErrors.Unauthorized('User not found');
    }

    const match = await bcrypt.compare(data.password, user.password!);

    if (!match) {
      throw new HttpErrors.Unauthorized('Invalid password');
    }

    const token = jwt.sign(
      {
        id: user.userId,
        role: user.fkroleId
      },
      'secretkey',
      {expiresIn: '1h'}
    );

    return {
      token,
      role: user.fkroleId,
    };
  }
}
