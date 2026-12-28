import { Injectable } from '@nestjs/common';
import StripeSDK from 'stripe';
import { appEnv } from 'src/config/env';
import { STRIPE_METER_EVENTS } from 'src/constants/stripe';
import type {
  CheckoutSessionCreateParams,
  StripeCheckoutSession,
  StripeEvent,
  StripeInstance,
  StripeSubscription,
  StripeSubscriptionUpdateParams,
} from './stripe.types';

@Injectable()
export class StripeService {
  readonly client: StripeInstance = new StripeSDK(appEnv.STRIPE_SECRET_KEY);

  async createCheckoutSession(
    params: CheckoutSessionCreateParams,
  ): Promise<StripeCheckoutSession> {
    return this.client.checkout.sessions.create(params);
  }

  async retrieveCheckoutSession(
    sessionId: string,
  ): Promise<StripeCheckoutSession> {
    return this.client.checkout.sessions.retrieve(sessionId, {
      expand: ['line_items'],
    });
  }

  constructWebhookEvent(rawBody: Buffer, sig: string): StripeEvent {
    return this.client.webhooks.constructEvent(
      rawBody,
      sig,
      appEnv.STRIPE_WEBHOOK_SECRET,
    );
  }

  async createPortalSession(
    customerId: string,
    returnUrl: string,
  ): Promise<string> {
    const session = await this.client.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });
    return session.url;
  }

  async retrieveSubscription(
    subscriptionId: string,
  ): Promise<StripeSubscription> {
    return this.client.subscriptions.retrieve(subscriptionId);
  }

  async updateSubscription(
    subscriptionId: string,
    items: NonNullable<StripeSubscriptionUpdateParams>['items'],
    prorationBehavior: 'always_invoice' | 'create_prorations',
  ): Promise<StripeSubscription> {
    // For upgrades (`always_invoice`): use `pending_if_incomplete` so items only
    // apply after payment succeeds. Without this, Stripe applies the new items
    // immediately even on payment failure (subscription goes past_due with the
    // new plan's items already in place).
    const paymentBehavior =
      prorationBehavior === 'always_invoice'
        ? ('pending_if_incomplete' as const)
        : ('allow_incomplete' as const);
    return this.client.subscriptions.update(subscriptionId, {
      items,
      proration_behavior: prorationBehavior,
      payment_behavior: paymentBehavior,
    });
  }

  async updateSubscriptionMetadata(
    subscriptionId: string,
    metadata: Record<string, string>,
  ): Promise<void> {
    await this.client.subscriptions.update(subscriptionId, { metadata });
  }

  async createSubscriptionItem(
    subscriptionId: string,
    priceId: string,
  ): Promise<string> {
    const item = await this.client.subscriptionItems.create({
      subscription: subscriptionId,
      price: priceId,
      quantity: 1,
    });
    return item.id;
  }

  async deleteSubscriptionItem(itemId: string): Promise<void> {
    await this.client.subscriptionItems.del(itemId);
  }

  async reportMeterEvent(
    eventName: (typeof STRIPE_METER_EVENTS)[keyof typeof STRIPE_METER_EVENTS],
    value: number,
    stripeCustomerId: string,
  ): Promise<void> {
    await this.client.billing.meterEvents.create({
      event_name: eventName,
      payload: {
        value: String(value),
        stripe_customer_id: stripeCustomerId,
      },
    });
  }
}
