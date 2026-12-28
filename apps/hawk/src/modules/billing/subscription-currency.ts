import type { BillingCurrency } from '@calamo/shared';
import type { StripeSubscription } from './stripe.types';

/** A subscription is billed in one currency; anything that is not BRL is USD. */
export function currencyOfSubscription(
  subscription: Pick<StripeSubscription, 'currency'>,
): BillingCurrency {
  return subscription.currency === 'brl' ? 'brl' : 'usd';
}
