import {
  Controller,
  Post,
  Get,
  HttpCode,
  Req,
  Res,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from 'src/app.decorators';
import { DynamicApiAuthGuard } from 'src/modules/router/dynamic-api-auth.guard';
import type { ReqWithDynamicAuth } from 'src/modules/router/dynamic-api-auth.guard';
import { DynamicApiExceptionFilter } from 'src/modules/router/dynamic-api.exception-filter';
import { McpService } from './mcp.service';

@Controller('mcp')
@Public()
@UseGuards(DynamicApiAuthGuard)
@UseFilters(DynamicApiExceptionFilter)
export class McpController {
  constructor(private readonly mcpService: McpService) {}

  @Post()
  @HttpCode(200)
  async post(@Req() req: ReqWithDynamicAuth): Promise<unknown> {
    return this.mcpService.handle(
      req.projectId,
      req.body,
      req.scopeGroupActionIds ?? null,
    );
  }

  @Get()
  sse(@Res() res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
  }
}
