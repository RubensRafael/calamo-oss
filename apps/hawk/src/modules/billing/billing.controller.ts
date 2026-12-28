import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Role } from '@calamo/db';
import {
  ChangePlanSchema,
  CheckoutRequestSchema,
  CheckoutSessionResponseDto,
  FulfillCheckoutSchema,
  PortalSessionResponseDto,
  type ChangePlanDto,
  type ChangePlanResponseDto,
  type CheckoutRequestDto,
  type DowngradeEligibilityResponseDto,
  type FulfillCheckoutDto,
  type FulfillCheckoutResponseDto,
} from '@calamo/shared';
import { Public } from 'src/app.decorators';
import { ZodValidationPipe } from 'src/errors/zod-validation.pipe';
import { ResourceAuth } from 'src/modules/auth/resource-auth.decorator';
import { EmailService } from 'src/modules/email/email.service';
import { BillingService } from './billing.service';
import { StripeService } from './stripe.service';

@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly stripe: StripeService,
    private readonly email: EmailService,
  ) {}

  @Post('checkout/:teamId')
  @ResourceAuth('team', Role.OWNER)
  async checkout(
    @Param('teamId') teamId: string,
    @Body(new ZodValidationPipe(CheckoutRequestSchema))
    body: CheckoutRequestDto,
  ): Promise<CheckoutSessionResponseDto> {
    const url = await this.billing.createCheckout(
      teamId,
      body.plan,
      body.currency,
    );
    return new CheckoutSessionResponseDto(url);
  }

  @Post('portal/:teamId')
  @ResourceAuth('team', Role.OWNER)
  async portal(
    @Param('teamId') teamId: string,
  ): Promise<PortalSessionResponseDto> {
    const url = await this.billing.createPortal(teamId);
    return new PortalSessionResponseDto(url);
  }

  @Post('change-plan/:teamId')
  @ResourceAuth('team', Role.OWNER)
  async changePlan(
    @Param('teamId') teamId: string,
    @Body(new ZodValidationPipe(ChangePlanSchema)) body: ChangePlanDto,
  ): Promise<ChangePlanResponseDto> {
    return this.billing.changePlan(teamId, body.plan);
  }

  @Get('downgrade-eligibility/:teamId')
  @ResourceAuth('team', Role.OWNER)
  async downgradeEligibility(
    @Param('teamId') teamId: string,
  ): Promise<DowngradeEligibilityResponseDto> {
    return this.billing.checkDowngradeEligibility(teamId);
  }

  @Post('fulfill')
  async fulfill(
    @Body(new ZodValidationPipe(FulfillCheckoutSchema))
    body: FulfillCheckoutDto,
  ): Promise<FulfillCheckoutResponseDto> {
    return this.billing.fulfillCheckout(body.sessionId);
  }

  @Public()
  @Post('webhook')
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ): Promise<{ received: true }> {
    if (!req.rawBody) {
      throw new BadRequestException('Missing request body');
    }
    if (!signature) {
      throw new BadRequestException('Missing stripe-signature header');
    }

    let event;
    try {
      event = this.stripe.constructWebhookEvent(req.rawBody, signature);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'invalid';
      throw new BadRequestException(`Webhook signature error: ${message}`);
    }

    try {
      await this.billing.handleWebhookEvent(event);
    } catch (error) {
      await this.email.sendStripeWebhookFailureAlert(event.type, error);
    }
    return { received: true };
  }
}
