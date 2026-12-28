import { Injectable, Logger } from '@nestjs/common';
import { Resend } from 'resend';
import { appEnv } from 'src/config/env';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { EMAIL_FROM, SUPPORT_FROM } from './email.constants';

const RESEND_TEMPLATE_ID = 'calamo-default';

type CalamoEmailVars = {
  preview: string;
  subject: string;
  header_title: string;
  header_subtitle: string;
  body_title: string;
  body_content: string;
  button_text: string;
  button_link: string;
};

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly resend: Resend = new Resend(appEnv.RESEND_API_KEY);

  constructor(private prisma: PrismaService) {}

  async sendRowsMeterFailureAlert(
    failedCount: number,
    totalCount: number,
    firstError: unknown,
  ): Promise<void> {
    await this.send({
      preview: `${failedCount} of ${totalCount} teams failed to report row usage`,
      subject: `[Calamo] Rows meter failed for ${failedCount}/${totalCount} teams`,
      header_title: 'Calamo Alerts',
      header_subtitle: 'Rows Meter Failure',
      body_title: `${failedCount} of ${totalCount} teams failed to report row usage.`,
      body_content: toErrorMessage(firstError),
      button_text: 'Open Calamo',
      button_link: appEnv.WEB_ORIGIN,
    });
  }

  async sendStagingClearFailureAlert(
    failedCount: number,
    totalCount: number,
    firstError: unknown,
  ): Promise<void> {
    await this.send({
      preview: `${failedCount} of ${totalCount} projects failed to clear staging schema`,
      subject: `[Calamo] Staging clear failed for ${failedCount}/${totalCount} projects`,
      header_title: 'Calamo Alerts',
      header_subtitle: 'Staging Clear Failure',
      body_title: `${failedCount} of ${totalCount} projects failed to clear staging schema.`,
      body_content: toErrorMessage(firstError),
      button_text: 'Open Calamo',
      button_link: appEnv.WEB_ORIGIN,
    });
  }

  async sendStripeWebhookFailureAlert(
    eventType: string,
    error: unknown,
  ): Promise<void> {
    await this.send({
      preview: `Stripe webhook handler failed for event ${eventType}`,
      subject: `[Calamo] Stripe webhook handler failed (${eventType})`,
      header_title: 'Calamo Alerts',
      header_subtitle: 'Stripe Webhook Failure',
      body_title: `Stripe webhook handler threw for event type: ${eventType}`,
      body_content: toErrorMessage(error),
      button_text: 'Open Calamo',
      button_link: appEnv.WEB_ORIGIN,
    });
  }

  async sendNeonProvisioningFailureAlert(
    teamId: string,
    error: unknown,
  ): Promise<void> {
    await this.send({
      preview: `Neon provisioning failed for team ${teamId}`,
      subject: `[Calamo] Neon provisioning failed for team ${teamId}`,
      header_title: 'Calamo Alerts',
      header_subtitle: 'Neon Provisioning Failure',
      body_title: `Team ${teamId} upgraded to PRO but Neon database provisioning failed.`,
      body_content: toErrorMessage(error),
      button_text: 'Open Calamo',
      button_link: appEnv.WEB_ORIGIN,
    });
  }

  async sendOpenAIFailureAlert(
    phase: 'plan' | 'response' | 'ask',
    error: unknown,
  ): Promise<void> {
    await this.send({
      preview: `OpenAI ${phase} call failed`,
      subject: `[Calamo] OpenAI ${phase} call failed`,
      header_title: 'Calamo Alerts',
      header_subtitle: 'OpenAI API Failure',
      body_title: `OpenAI API call failed at phase: ${phase}`,
      body_content: toErrorMessage(error),
      button_text: 'Open Calamo',
      button_link: appEnv.WEB_ORIGIN,
    });
  }

  async sendRunMeterFailureAlert(error: unknown): Promise<void> {
    await this.send({
      preview: 'Stripe run meter event failed to report',
      subject: '[Calamo] Stripe run meter reporting failed',
      header_title: 'Calamo Alerts',
      header_subtitle: 'Run Meter Failure',
      body_title: 'Failed to report a run meter event to Stripe.',
      body_content: toErrorMessage(error),
      button_text: 'Open Calamo',
      button_link: appEnv.WEB_ORIGIN,
    });
  }

  async sendSupportReply(
    to: string,
    subject: string,
    bodyContent: string,
  ): Promise<void> {
    const { error } = await this.resend.emails.send({
      from: SUPPORT_FROM,
      to,
      subject,
      template: {
        id: RESEND_TEMPLATE_ID,
        variables: {
          preview: bodyContent.slice(0, 100),
          subject,
          header_title: 'Calamo Support',
          header_subtitle: subject,
          body_title: '',
          body_content: bodyContent,
          button_text: 'Open Calamo',
          button_link: appEnv.WEB_ORIGIN,
        } satisfies CalamoEmailVars,
      },
    });
    if (error) {
      throw new Error(`Failed to send support reply: ${JSON.stringify(error)}`);
    }
  }

  private async send(vars: CalamoEmailVars): Promise<void> {
    const admins = await this.prisma.adminUser.findMany({
      select: { email: true },
    });
    if (admins.length === 0) {
      this.logger.warn(`No admin users found, skipping alert: ${vars.subject}`);
      return;
    }
    const to = admins.map((admin) => admin.email);
    console.log(`Sending email alert: ${vars.subject}`);
    await this.resend.emails
      .send({
        from: EMAIL_FROM,
        to,
        template: {
          id: RESEND_TEMPLATE_ID,
          variables: vars,
        },
      })
      .then((data) => {
        if (data.error) {
          this.logger.error(
            `Failed to send email alert: ${vars.subject}`,
            JSON.stringify(data.error),
          );
          return;
        }
        this.logger.log(`Email alert sent: ${JSON.stringify(data.data)}`);
      })
      .catch((error: unknown) => {
        this.logger.error(
          `Failed to send email alert: ${vars.subject}`,
          toErrorMessage(error),
        );
      });
  }
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.stack ?? error.message;
  return String(error);
}
