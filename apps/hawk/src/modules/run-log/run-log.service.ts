import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  RunLogListResponseDto,
  RunLogResponseDto,
  type RunLogQueryDto,
} from '@calamo/shared';
import type { RunLogDocument } from 'src/modules/mongo/mongo.service';
import { MongoService } from 'src/modules/mongo/mongo.service';

@Injectable()
export class RunLogService {
  constructor(private readonly mongo: MongoService) {}

  async listForProject(
    projectId: string,
    query: RunLogQueryDto,
  ): Promise<RunLogListResponseDto> {
    const filter = this.buildFilter(projectId, query);
    const skip = (query.page - 1) * query.pageSize;

    const [items, total] = await Promise.all([
      this.mongo.runLogs
        .find(filter, { projection: { internalError: 0, teamId: 0 } })
        .sort({ startedAt: -1 })
        .skip(skip)
        .limit(query.pageSize)
        .toArray(),
      this.mongo.runLogs.countDocuments(filter),
    ]);

    return new RunLogListResponseDto({
      items: items.map((item) => new RunLogResponseDto(item)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  private buildFilter(
    projectId: string,
    query: RunLogQueryDto,
  ): Filter<RunLogDocument> {
    const filter: Filter<RunLogDocument> = { projectId };
    if (query.actionId) filter.actionId = { $eq: query.actionId };
    if (query.status) filter.status = { $eq: query.status };
    if (query.source) filter.source = { $eq: query.source };
    if (query.from ?? query.to) {
      filter.startedAt = {
        ...(query.from && { $gte: query.from }),
        ...(query.to && { $lte: query.to }),
      };
    }
    return filter;
  }
}
