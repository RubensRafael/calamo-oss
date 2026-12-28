import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Resend } from 'resend';
import type { EmailReceivedEvent } from 'resend';
import { AdminReplySchema } from '@calamo/shared';
import type {
  AdminReplyDto,
  EmailConversationDetailResponseDto,
  EmailConversationResponseDto,
} from '@calamo/shared';
import { Public } from 'src/app.decorators';
import { appEnv } from 'src/config/env';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { CurrentAdminId } from '../admin-auth/current-admin-id.decorator';
import { AdminAuthGuard } from '../admin-auth/admin-auth.guard';
import { SupportEmailsService } from './support-emails.service';

@Public()
@Controller('admin')
export class SupportEmailsController {
  private readonly resend = new Resend(appEnv.RESEND_API_KEY);

  constructor(private supportEmailsService: SupportEmailsService) {}

  @Post('webhooks/email')
  @HttpCode(HttpStatus.OK)
  async webhook(@Req() req: RawBodyRequest<Request>) {
    const rawBody = req.rawBody?.toString();
    if (!rawBody) throw new UnauthorizedException();

    let event: EmailReceivedEvent;
    try {
      event = this.resend.webhooks.verify({
        payload: rawBody,
        headers: {
          id: req.headers['svix-id'] as string,
          timestamp: req.headers['svix-timestamp'] as string,
          signature: req.headers['svix-signature'] as string,
        },
        webhookSecret: appEnv.RESEND_WEBHOOK_SECRET,
      }) as EmailReceivedEvent;
    } catch {
      throw new UnauthorizedException();
    }

    if (event.type === 'email.received') {
      await this.supportEmailsService.handleInbound(event.data);
    }
    return {};
  }

  @UseGuards(AdminAuthGuard)
  @Get('emails/conversations')
  async listConversations(
    @Query('status') status?: string,
  ): Promise<EmailConversationResponseDto[]> {
    const validStatus =
      status === 'OPEN' || status === 'RESOLVED' ? status : undefined;
    return this.supportEmailsService.listConversations(validStatus);
  }

  @UseGuards(AdminAuthGuard)
  @Get('emails/conversations/:id')
  async getConversation(
    @Param('id') id: string,
  ): Promise<EmailConversationDetailResponseDto> {
    return this.supportEmailsService.getConversation(id);
  }

  @UseGuards(AdminAuthGuard)
  @Post('emails/conversations/:id/reply')
  @HttpCode(HttpStatus.OK)
  async reply(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdminReplySchema)) dto: AdminReplyDto,
    @CurrentAdminId() adminId: string,
  ) {
    await this.supportEmailsService.reply(id, adminId, dto.bodyContent);
    return {};
  }

  @UseGuards(AdminAuthGuard)
  @Patch('emails/conversations/:id/resolve')
  async resolve(
    @Param('id') id: string,
  ): Promise<EmailConversationResponseDto> {
    return this.supportEmailsService.resolve(id);
  }
}
