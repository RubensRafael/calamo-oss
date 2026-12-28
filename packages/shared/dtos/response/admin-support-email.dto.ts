import type {
  ConversationStatus,
  EmailConversation,
  EmailMessage,
  MessageDirection,
} from "@calamo/db";

export class EmailMessageResponseDto {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  fromEmail: string;
  fromName: string | null;
  toEmail: string;
  subject: string;
  htmlBody: string | null;
  sentAt: string;
  adminUserId: string | null;

  constructor(message: EmailMessage) {
    this.id = message.id;
    this.conversationId = message.conversationId;
    this.direction = message.direction;
    this.fromEmail = message.fromEmail;
    this.fromName = message.fromName;
    this.toEmail = message.toEmail;
    this.subject = message.subject;
    this.htmlBody = message.htmlBody;
    this.sentAt = message.sentAt.toISOString();
    this.adminUserId = message.adminUserId;
  }
}

export class EmailConversationResponseDto {
  id: string;
  fromEmail: string;
  fromName: string | null;
  subject: string;
  status: ConversationStatus;
  createdAt: string;
  updatedAt: string;

  constructor(conversation: EmailConversation) {
    this.id = conversation.id;
    this.fromEmail = conversation.fromEmail;
    this.fromName = conversation.fromName;
    this.subject = conversation.subject;
    this.status = conversation.status;
    this.createdAt = conversation.createdAt.toISOString();
    this.updatedAt = conversation.updatedAt.toISOString();
  }
}

export class EmailConversationDetailResponseDto extends EmailConversationResponseDto {
  messages: EmailMessageResponseDto[];

  constructor(
    conversation: EmailConversation & { messages: EmailMessage[] },
  ) {
    super(conversation);
    this.messages = conversation.messages.map(
      (message) => new EmailMessageResponseDto(message),
    );
  }
}
