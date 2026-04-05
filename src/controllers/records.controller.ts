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
  RestBindings
} from '@loopback/rest';
import {verifyToken} from '../auth';
import {Records} from '../models';
import {RecordsRepository} from '../repositories';
import {CategoryRepository} from '../repositories/category.repository';
import {TypeRepository} from '../repositories/type.repository';

export interface RecordsWithNames {
  recordId?: number;
  fkuserId?: number;
  amount?: number;
  fktypeId?: number;
  fkcategoryId?: number;
  date?: string;
  note?: string;
  typeName?: string;
  categoryName?: string;
  isDefault?: number;
  isOn?: number;
  isActive?: number;
  createdDate?: string;
  createdBy?: number;
  modifiedDate?: string;
  modifiedBy?: number;
  deletedDate?: string;
  deletedBy?: number;
  deleteRemark?: string;
  lastChanged?: string;
}

export class RecordsController {
  constructor(
    @repository(RecordsRepository) public recordsRepository: RecordsRepository,
    @repository(TypeRepository) public typeRepository: TypeRepository,
    @repository(CategoryRepository) public categoryRepository: CategoryRepository,
  ) {}

  //  Helper to decode token
  private async getDecodedToken(req: Request) {
    const token = req.headers.authorization;
    if (!token) throw new HttpErrors.Unauthorized('Token missing');
    const decoded = await verifyToken(token);
    return decoded;
  }

  // CREATE RECORD (Admin only)
  @post('/records')
  async create(
    @requestBody({
      content: {
        'application/json': {
          schema: getModelSchemaRef(Records, {title: 'NewRecords', exclude: ['recordId']}),
        },
      },
    })
    records: Omit<Records, 'recordId'>,
    @inject(RestBindings.Http.REQUEST) req: Request,
  ): Promise<RecordsWithNames> {
    const decoded = await this.getDecodedToken(req);
    if (decoded.role !== 1) throw new HttpErrors.Forbidden('Only admin can create records');

    const now = new Date().toISOString();
    records.createdDate = now;
    records.createdBy = decoded.userId;
    records.lastChanged = now;

    //  Create record
    const created = await this.recordsRepository.create(records);

    //  Fetch type & category names
    const type = created.fktypeId ? await this.typeRepository.findById(created.fktypeId) : null;
    const category = created.fkcategoryId ? await this.categoryRepository.findById(created.fkcategoryId) : null;

    return {
      ...created.toJSON(),
      typeName: type?.typeName,
      categoryName: category?.categoryName,
    };
  }

  //  GET RECORDS (All roles)
  @get('/records')
  async find(
    @param.filter(Records) filter?: Filter<Records>,
    @inject(RestBindings.Http.REQUEST) req?: Request
  ): Promise<RecordsWithNames[]> {
    const decoded = await this.getDecodedToken(req!);
    if (![1,2,3].includes(decoded.role)) throw new HttpErrors.Forbidden('Access denied');

    const records = await this.recordsRepository.find(filter);
    const result: RecordsWithNames[] = [];

    for (const r of records) {
      const type = r.fktypeId ? await this.typeRepository.findById(r.fktypeId) : null;
      const category = r.fkcategoryId ? await this.categoryRepository.findById(r.fkcategoryId) : null;

      result.push({
        ...r.toJSON(),
        typeName: type?.typeName,
        categoryName: category?.categoryName,
      });
    }

    return result;
  }

  //  GET RECORD BY ID
  @get('/records/{id}')
  async findById(
    @param.path.number('id') id: number,
    @param.filter(Records, {exclude: 'where'}) filter?: FilterExcludingWhere<Records>,
    @inject(RestBindings.Http.REQUEST) req?: Request
  ): Promise<RecordsWithNames> {
    const decoded = await this.getDecodedToken(req!);
    if (![1,2,3].includes(decoded.role)) throw new HttpErrors.Forbidden('Access denied');

    const r = await this.recordsRepository.findById(id, filter);
    const type = r.fktypeId ? await this.typeRepository.findById(r.fktypeId) : null;
    const category = r.fkcategoryId ? await this.categoryRepository.findById(r.fkcategoryId) : null;

    return {
      ...r.toJSON(),
      typeName: type?.typeName,
      categoryName: category?.categoryName,
    };
  }

  //  UPDATE RECORD (Admin only)
  @patch('/records/{id}')
  async updateById(
    @param.path.number('id') id: number,
    @requestBody({
      content: {
        'application/json': {
          schema: getModelSchemaRef(Records, {partial: true}),
        },
      },
    })
    records: Partial<Records>,
    @inject(RestBindings.Http.REQUEST) req?: Request
  ): Promise<RecordsWithNames> {
    const decoded = await this.getDecodedToken(req!);
    if (decoded.role !== 1) throw new HttpErrors.Forbidden('Only admin can update records');

    //  Set modified info
    records.modifiedDate = new Date().toISOString();
    records.modifiedBy = decoded.userId;
    records.lastChanged = new Date().toISOString();

    await this.recordsRepository.updateById(id, records);

    const updated = await this.recordsRepository.findById(id);
    const type = updated.fktypeId ? await this.typeRepository.findById(updated.fktypeId) : null;
    const category = updated.fkcategoryId ? await this.categoryRepository.findById(updated.fkcategoryId) : null;

    return {
      ...updated.toJSON(),
      typeName: type?.typeName,
      categoryName: category?.categoryName,
    };
  }

  //  DELETE RECORD (Admin only, soft delete)
  @del('/records/{id}')
  async deleteById(
    @param.path.number('id') id: number,
    @inject(RestBindings.Http.REQUEST) req?: Request,
    @requestBody() body?: {deleteRemark?: string}
  ): Promise<void> {
    const decoded = await this.getDecodedToken(req!);
    if (decoded.role !== 1) throw new HttpErrors.Forbidden('Only admin can delete records');

    const now = new Date().toISOString();
    await this.recordsRepository.updateById(id, {
      deletedDate: now,
      deletedBy: decoded.userId,
      deleteRemark: body?.deleteRemark,
      lastChanged: now,
      isActive: 0,
    });
  }
@get('filter/record')
async filter(
  @param.query.string('type') typeName?: string,
  @param.query.number('categoryId') categoryId?: number,
  @param.query.string('fromDate') fromDate?: string,
  @param.query.string('toDate') toDate?: string,
  @inject(RestBindings.Http.REQUEST) req?: Request
): Promise<RecordsWithNames[]> {
  const decoded = await this.getDecodedToken(req!);
  if (![1,2,3].includes(decoded.role)) throw new HttpErrors.Forbidden('Access denied');

  //  Build filter dynamically
  const where: any = {};

  if (typeName) {
    // Find type ID from typeName
    const type = await this.typeRepository.findOne({where: {typeName}});
    if (type) where.fktypeId = type.typeId;
    else where.fktypeId = -1; // no match
  }

  if (categoryId) {
    where.fkcategoryId = categoryId;
  }

  if (fromDate || toDate) {
    where.date = {};
    if (fromDate) where.date.gte = new Date(fromDate);
    if (toDate) where.date.lte = new Date(toDate);
  }

  const records = await this.recordsRepository.find({where});
  const result: RecordsWithNames[] = [];

  for (const r of records) {
    const type = r.fktypeId ? await this.typeRepository.findById(r.fktypeId) : null;
    const category = r.fkcategoryId ? await this.categoryRepository.findById(r.fkcategoryId) : null;

    result.push({
      ...r.toJSON(),
      typeName: type?.typeName,
      categoryName: category?.categoryName,
    });
  }

  return result;
}
  //  Dashboard Summary API
  @get('/records/summary')
  async summary(@inject(RestBindings.Http.REQUEST) req: Request): Promise<any> {
    const decoded = await this.getDecodedToken(req);
    if (![1,2,3].includes(decoded.role)) throw new HttpErrors.Forbidden('Access denied');

    const records = await this.recordsRepository.find();

    let totalIncome = 0;
    let totalExpense = 0;
    const categoryTotals: {[key: string]: number} = {};

    for (const r of records) {
      const type = r.fktypeId ? await this.typeRepository.findById(r.fktypeId) : null;
      const category = r.fkcategoryId ? await this.categoryRepository.findById(r.fkcategoryId) : null;

      if (type?.typeName?.toLowerCase() === 'income') totalIncome += r.amount ?? 0;
      else if (type?.typeName?.toLowerCase() === 'expense') totalExpense += r.amount ?? 0;

      const categoryName = category?.categoryName ?? 'Uncategorized';
      categoryTotals[categoryName] = (categoryTotals[categoryName] ?? 0) + (r.amount ?? 0);
    }

    const recentActivity: RecordsWithNames[] = [];
    const last5Records = records.slice(-5);

    for (const r of last5Records) {
      const type = r.fktypeId ? await this.typeRepository.findById(r.fktypeId) : null;
      const category = r.fkcategoryId ? await this.categoryRepository.findById(r.fkcategoryId) : null;

      recentActivity.push({
        ...r.toJSON(),
        typeName: type?.typeName,
        categoryName: category?.categoryName,
      });
    }

    const netBalance = totalIncome - totalExpense;
    return {totalIncome, totalExpense, netBalance, categoryTotals, recentActivity};
  }
}
