import { Body, Controller, Post } from '@nestjs/common';
import { Role } from '@calamo/db';
import type { AiChatResponseDto } from '@calamo/shared';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { ResourceContext } from 'src/modules/auth/resource-context.decorator';
import type { ProjectResourceContext } from 'src/modules/auth/resource-resolvers';
import { AiChatSchema } from './ai.types';
import type { AiChatDto } from './ai.types';
import { AiService } from './ai.service';

@Controller()
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('projects/:projectId/ai/chat')
  @ResourceAuth('project', Role.MEMBER)
  chat(
    @ResourceContext() ctx: ProjectResourceContext,
    @Body(new ZodValidationPipe(AiChatSchema)) dto: AiChatDto,
  ): Promise<AiChatResponseDto> {
    return this.ai.chat(ctx, dto);
  }
}
