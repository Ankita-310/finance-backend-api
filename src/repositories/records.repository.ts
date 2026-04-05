import {inject} from '@loopback/core';
import {DefaultCrudRepository} from '@loopback/repository';
import {DbDataSource} from '../datasources';
import {Records, RecordsRelations} from '../models';

export class RecordsRepository extends DefaultCrudRepository<
  Records,
  typeof Records.prototype.recordId,
  RecordsRelations
> {
  constructor(
    @inject('datasources.db') dataSource: DbDataSource,
  ) {
    super(Records, dataSource);
  }
}
