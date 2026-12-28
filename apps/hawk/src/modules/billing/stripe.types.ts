// `import type` so this module only ever references the SDK's types — never
// the constructor — keeping the runtime-vs-type boundary explicit.
import type StripeSDK from 'stripe';

export type StripeInstance = InstanceType<typeof StripeSDK>;

export type CheckoutSessionCreateParams = Parameters<
  StripeInstance['checkout']['sessions']['create']
>[0];

export type StripeCheckoutSession = Awaited<
  ReturnType<StripeInstance['checkout']['sessions']['retrieve']>
>;

export type StripeEvent = ReturnType<
  StripeInstance['webhooks']['constructEvent']
>;

export type StripeSubscription = Awaited<
  ReturnType<StripeInstance['subscriptions']['retrieve']>
>;

export type StripeSubscriptionUpdateParams = Parameters<
  StripeInstance['subscriptions']['update']
>[1];

export type StripeInvoice = Awaited<
  ReturnType<StripeInstance['invoices']['retrieve']>
>;
