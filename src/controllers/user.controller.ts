import {inject} from '@loopback/core';
import {
  Filter,
  FilterExcludingWhere,
  repository
} from '@loopback/repository';
import {
  del,
  get,
  getModelSchemaRef,
  HttpErrors,
  param,
  patch,
  post,
  Request,
  requestBody,
  response,
  RestBindings
} from '@loopback/rest';
import * as bcrypt from 'bcrypt';
import {verifyToken} from '../auth';
import {User} from '../models';
import {RoleRepository, UserRepository} from '../repositories';

export class UserController {
  constructor(
    @repository(UserRepository)
    public userRepository: UserRepository,
    @repository(RoleRepository) public roleRepository: RoleRepository,
  ) {}

  // Helper to decode token
  private async getDecodedToken(req: Request) {
    const token = req.headers.authorization;
    if (!token) throw new HttpErrors.Unauthorized('Token missing');
    const decoded: any = await verifyToken(token, this.userRepository);
    return decoded;
  }

  // CREATE USER (Admin only)
  @post('/users')
  @response(200, {
    description: 'Create new user (admin only)',
    content: {'application/json': {schema: getModelSchemaRef(User)}},
  })
  async create(
    @requestBody({
      content: {
        'application/json': {
          schema: getModelSchemaRef(User, {title: 'NewUser', exclude: ['userId']}),
        },
      },
    })
    user: Omit<User, 'userId'>,
    @inject(RestBindings.Http.REQUEST) req: Request,
  ): Promise<Partial<User>> {
    const decoded = await this.getDecodedToken(req);
    if (decoded.role !== 1) throw new HttpErrors.Forbidden('Only admin allowed');

    // Hash password
    if (user.password) user.password = await bcrypt.hash(user.password, 10);

    // Set dates
    const now = new Date().toISOString();
    user.createdDate = now;
    user.lastChanged = now;

    // Create user
    const createdUser = await this.userRepository.create(user);

    // Prepare result
    const result: Partial<User> = {...createdUser};
    delete result.password;

    // Fetch roleName
    if(result.fkroleId) {
      const role = await this.roleRepository.findById(result.fkroleId);
      result.roleName = role?.roleName;
    }

    return result;
  }

  // GET USERS (Admin + Analyst)
  @get('/users')
  async find(
    @param.filter(User) filter?: Filter<User>,
    @inject(RestBindings.Http.REQUEST) req?: Request
  ): Promise<Partial<User>[]> {
    if (!req) throw new HttpErrors.Unauthorized('Token missing');
    const decoded = await this.getDecodedToken(req);
    if (![1, 2].includes(decoded.role)) throw new HttpErrors.Forbidden('Access denied');

    const users = await this.userRepository.find(filter);

    return Promise.all(users.map(async u => {
      const user: Partial<User> = {...u};
      delete user.password;

      if(user.fkroleId) {
        const role = await this.roleRepository.findById(user.fkroleId);
        user.roleName = role?.roleName;
      }

      return user;
    }));
  }

  // GET USER BY ID (Admin + Analyst)
  @get('/users/{id}')
  async findById(
    @param.path.number('id') id: number,
    @param.filter(User, {exclude: 'where'}) filter?: FilterExcludingWhere<User>,
    @inject(RestBindings.Http.REQUEST) req?: Request,
  ): Promise<Partial<User>> {
    if (!req) throw new HttpErrors.Unauthorized('Token missing');
    const decoded = await this.getDecodedToken(req);
    if (![1, 2].includes(decoded.role)) throw new HttpErrors.Forbidden('Access denied');

    const user = await this.userRepository.findById(id, filter);
    const result: Partial<User> = {...user};
    delete result.password;

    if(result.fkroleId) {
      const role = await this.roleRepository.findById(result.fkroleId);
      result.roleName = role?.roleName;
    }

    return result;
  }

  // UPDATE USER BY ID (Admin only)
  @patch('/users/{id}')
  async updateById(
    @param.path.number('id') id: number,
    @requestBody({content: {'application/json': {schema: getModelSchemaRef(User, {partial: true})}}})
    user: Partial<User>,
    @inject(RestBindings.Http.REQUEST) req?: Request,
  ): Promise<Partial<User>> {
    if (!req) throw new HttpErrors.Unauthorized('Token missing');
    const decoded = await this.getDecodedToken(req);
    if (decoded.role !== 1) throw new HttpErrors.Forbidden('Only admin allowed');

    // Hash password if provided
    if (user.password) user.password = await bcrypt.hash(user.password, 10);

    // Set dates
    const now = new Date().toISOString();
    user.modifiedDate = now;
    user.lastChanged = now;

    // Update user
    await this.userRepository.updateById(id, user);

    // Fetch updated user
    const updatedUser = await this.userRepository.findById(id);
    const result: Partial<User> = {...updatedUser};
    delete result.password;

    // Add roleName
    if(result.fkroleId) {
      const role = await this.roleRepository.findById(result.fkroleId);
      result.roleName = role?.roleName;
    }

    return result;
  }

  // DELETE USER (Admin only)
  @del('/users/{id}')
  async deleteById(@param.path.number('id') id: number, @inject(RestBindings.Http.REQUEST) req?: Request): Promise<void> {
    if (!req) throw new HttpErrors.Unauthorized('Token missing');
    const decoded = await this.getDecodedToken(req);
    if (decoded.role !== 1) throw new HttpErrors.Forbidden('Only admin allowed');

    // Soft delete - update deletedDate + lastChanged
    const deletedUser = await this.userRepository.findById(id);
    const now = new Date().toISOString();
    deletedUser.deletedDate = now;
    deletedUser.lastChanged = now;

    await this.userRepository.updateById(id, deletedUser);
  }
}
