import type { BillingCurrency } from '@calamo/shared';
import { appEnv } from 'src/config/env';

const isLive =
  appEnv.STRIPE_SECRET_KEY.startsWith('sk_live_') &&
  appEnv.NODE_ENV === 'production';

type StripeProducts = {
  BASE: string;
  PRO: string;
  METER_ROWS: string;
  METER_RUNS: string;
  EXTRA_PROJECT: string;
};

type StripePrices = {
  BASE_FLAT: string;
  PRO_FLAT: string;
  METER_RUNS: string;
  METER_ROWS: string;
  EXTRA_PROJECT: string;
};

type StripeMeterEvents = {
  RUNS: string;
  ROWS: string;
};

/** Stripe product IDs — used for reference and linking prices. Are the same in live and test environments. */
export const STRIPE_PRODUCTS: StripeProducts = isLive
  ? {
      BASE: 'prod_UfpvoviXdfI9mQ',
      PRO: 'prod_UfpwOD8XuCAe0r',
      METER_ROWS: 'prod_UfqhSjATeqDg7V',
      METER_RUNS: 'prod_UfqDEgPC28UDMv',
      EXTRA_PROJECT: 'prod_Uin037WiE0RsOw',
    }
  : {
      BASE: 'prod_UfpvoviXdfI9mQ',
      PRO: 'prod_UfpwOD8XuCAe0r',
      METER_ROWS: 'prod_UfqhSjATeqDg7V',
      METER_RUNS: 'prod_UfqDEgPC28UDMv',
      EXTRA_PROJECT: 'prod_Uin037WiE0RsOw',
    };

/** Stripe price IDs used in Checkout Sessions. */
export const STRIPE_PRICES: StripePrices = isLive
  ? {
      BASE_FLAT: 'price_1TlvUzEEkc0Q6GDKlBszMg9b',
      PRO_FLAT: 'price_1TlvUzEEkc0Q6GDKCnAIlS8R',
      METER_RUNS: 'price_1TlvUzEEkc0Q6GDKxdY8xP7Q',
      METER_ROWS: 'price_1TlvV0EEkc0Q6GDKXrZnN9pZ',
      EXTRA_PROJECT: 'price_1TlvV0EEkc0Q6GDKPVzgGByX',
    }
  : {
      BASE_FLAT: 'price_1TgUFTLA3ry6KvnpAroPoKEY',
      PRO_FLAT: 'price_1TgUGNLA3ry6KvnpUagSohsM',
      METER_RUNS: 'price_1TgUX8LA3ry6KvnpvLKmh7zC',
      METER_ROWS: 'price_1TgV0VLA3ry6KvnpnQja43Lb',
      EXTRA_PROJECT: 'price_1TjLQBLA3ry6KvnpUK823kom',
    };

/**
 * BRL prices on the same products. A Brazilian Stripe account can only charge
 * Brazilian-issued cards in BRL. Metered prices point to the same meters as
 * their USD counterparts.
 */
const STRIPE_PRICES_BRL: StripePrices = isLive
  ? {
      BASE_FLAT: 'price_1UMdOmEEkc0Q6GDK3dFbNFo7',
      PRO_FLAT: 'price_1UMcauEEkc0Q6GDKPDK3iQgN',
      METER_RUNS: 'price_1UMciZEEkc0Q6GDK856eyZj6',
      METER_ROWS: 'price_1UMcf1EEkc0Q6GDKBryyvHVu',
      EXTRA_PROJECT: 'price_1UMccaEEkc0Q6GDKspbNznyY',
    }
  : {
      BASE_FLAT: 'price_1UMcQYLA3ry6Kvnpd9dI04LG',
      PRO_FLAT: 'price_1UMcRJLA3ry6KvnpEiWaOlGE',
      METER_RUNS: 'price_1UMcX8LA3ry6KvnpZ5mr8bEp',
      METER_ROWS: 'price_1UMcUdLA3ry6Kvnpwz051lAN',
      EXTRA_PROJECT: 'price_1UMcSNLA3ry6KvnprPOmkHuT',
    };

export const STRIPE_PRICES_BY_CURRENCY: Record<BillingCurrency, StripePrices> =
  { usd: STRIPE_PRICES, brl: STRIPE_PRICES_BRL };

/** Meter event names registered in the Stripe dashboard. */
export const STRIPE_METER_EVENTS: StripeMeterEvents = {
  RUNS: 'action_run',
  ROWS: '10k_rows',
};
