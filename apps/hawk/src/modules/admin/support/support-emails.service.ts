import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Resend } from 'resend';
import type { EmailReceivedEvent } from 'resend';
import type { ConversationStatus } from '@calamo/db';
import {
  EmailConversationDetailResponseDto,
  EmailConversationResponseDto,
} from '@calamo/shared';
import { appEnv } from 'src/config/env';
import { SUPPORT_EMAIL, SUPPORT_FROM } from 'src/modules/email/email.constants';
import { EmailService } from 'src/modules/email/email.service';
import { PrismaService } from 'src/modules/shared/prisma.service';

type ReceivedEmailEventData = EmailReceivedEvent['data'];

@Injectable()
export class SupportEmailsService {
  private readonly logger = new Logger(SupportEmailsService.name);
  private readonly resend = new Resend(appEnv.RESEND_API_KEY);

  constructor(
    private prisma: PrismaService,
    private emailService: EmailService,
  ) {}

  async handleInbound(data: ReceivedEmailEventData): Promise<void> {
    if (!data.to.some((addr) => addr.toLowerCase() === SUPPORT_EMAIL)) {
      this.logger.log(
        `Ignoring email ${data.email_id} — not addressed to support (to: ${data.to.join(', ')})`,
      );
      return;
    }

    const existingMessage = await this.prisma.emailMessage.findFirst({
      where: { resendId: data.email_id },
      select: { id: true },
    });
    if (existingMessage) {
      this.logger.log(
        `Ignoring duplicate webhook for email_id ${data.email_id}`,
      );
      return;
    }

    const { email, name } = parseFrom(data.from);
    const normalizedSubject = normalizeSubject(data.subject);
    const toEmail = data.to[0] ?? '';

    const existing = await this.prisma.emailConversation.findFirst({
      where: { fromEmail: email, subject: normalizedSubject, status: 'OPEN' },
      select: { id: true },
    });

    const conversationId = existing
      ? existing.id
      : (
          await this.prisma.emailConversation.create({
            data: {
              fromEmail: email,
              fromName: name,
              subject: normalizedSubject,
            },
            select: { id: true },
          })
        ).id;

    if (existing) {
      this.logger.log(
        `Threaded inbound message from ${email} into conversation ${conversationId} (subject: "${normalizedSubject}")`,
      );
    } else {
      this.logger.log(
        `New conversation ${conversationId} from ${email} (subject: "${normalizedSubject}")`,
      );
    }

    await this.prisma.emailMessage.create({
      data: {
        conversationId,
        direction: 'INBOUND',
        messageId: data.message_id,
        resendId: data.email_id,
        fromEmail: email,
        fromName: name,
        toEmail,
        subject: data.subject,
      },
    });
  }

  async listConversations(
    status?: ConversationStatus,
  ): Promise<EmailConversationResponseDto[]> {
    const conversations = await this.prisma.emailConversation.findMany({
      where: status ? { status } : undefined,
      orderBy: { updatedAt: 'desc' },
    });
    return conversations.map(
      (conversation) => new EmailConversationResponseDto(conversation),
    );
  }

  async getConversation(
    id: string,
  ): Promise<EmailConversationDetailResponseDto> {
    const conversation = await this.prisma.emailConversation.findUnique({
      where: { id },
      include: { messages: { orderBy: { sentAt: 'asc' } } },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    const messagesWithBody = await Promise.all(
      conversation.messages.map(async (message) => {
        if (message.direction === 'OUTBOUND' || message.htmlBody !== null) {
          return message;
        }
        if (!message.resendId) return message;

        try {
          this.logger.log(
            `Fetching body for message ${message.id} (resendId: ${message.resendId}, from: ${message.fromEmail}, subject: "${message.subject}")`,
          );
          const { data, error } = await this.resend.emails.receiving.get(
            message.resendId,
          );
          if (error) {
            this.logger.warn(
              `Resend returned error for message ${message.id}: ${JSON.stringify(error)}`,
            );
            return message;
          }
          const bodyPreview = (data?.html ?? data?.text ?? '').slice(0, 200);
          this.logger.log(
            `Resend response for message ${message.id} — html: ${!!data?.html}, text: ${!!data?.text} | preview: ${bodyPreview}`,
          );
          const html = data?.html ?? data?.text ?? null;
          if (html) {
            await this.prisma.emailMessage.update({
              where: { id: message.id },
              data: { htmlBody: html },
            });
            this.logger.log(`Body persisted for message ${message.id}`);
            return { ...message, htmlBody: html };
          }
          this.logger.warn(
            `No body content returned by Resend for message ${message.id}`,
          );
        } catch (error) {
          this.logger.warn(
            `Failed to fetch body for message ${message.id}: ${String(error)}`,
          );
        }
        return message;
      }),
    );

    return new EmailConversationDetailResponseDto({
      ...conversation,
      messages: messagesWithBody,
    });
  }

  async reply(
    conversationId: string,
    adminUserId: string,
    bodyContent: string,
  ) {
    const conversation = await this.prisma.emailConversation.findUnique({
      where: { id: conversationId },
      include: {
        messages: {
          orderBy: { sentAt: 'asc' },
          select: { messageId: true },
        },
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    const toEmail = conversation.fromEmail;
    const subject = `Re: ${conversation.subject}`;

    this.logger.log(
      `Sending reply to ${toEmail} for conversation ${conversationId} by admin ${adminUserId}`,
    );
    await this.emailService.sendSupportReply(toEmail, subject, bodyContent);
    this.logger.log(
      `Reply sent to ${toEmail} (conversation ${conversationId})`,
    );

    await this.prisma.emailMessage.create({
      data: {
        conversationId,
        direction: 'OUTBOUND',
        fromEmail: SUPPORT_FROM,
        toEmail,
        subject,
        htmlBody: bodyContent,
        adminUserId,
      },
    });

    await this.prisma.emailConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });
  }

  async resolve(conversationId: string): Promise<EmailConversationResponseDto> {
    const conversation = await this.prisma.emailConversation.findUnique({
      where: { id: conversationId },
      select: { id: true },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    this.logger.log(`Resolving conversation ${conversationId}`);
    const updated = await this.prisma.emailConversation.update({
      where: { id: conversationId },
      data: { status: 'RESOLVED' },
    });
    this.logger.log(`Conversation ${conversationId} resolved`);
    return new EmailConversationResponseDto(updated);
  }
}

function parseFrom(from: string): { email: string; name: string | null } {
  const bracket = from.indexOf('<');
  if (bracket !== -1) {
    return {
      name: from.slice(0, bracket).trim() || null,
      email: from
        .slice(bracket + 1)
        .replace('>', '')
        .trim(),
    };
  }
  return { name: null, email: from.trim() };
}

/**
 * Strips Re:/Fwd: prefixes (including numbered variants like Re[2]:) so that
 * inbound replies thread into the same conversation as the original email.
 */
function normalizeSubject(subject: string): string {
  return subject.replace(/^(re|fwd?)(\[\d+\])?:\s*/gi, '').trim();
}
