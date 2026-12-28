import { z } from "zod";

export const BILLING_CURRENCIES = ["usd", "brl"] as const;

export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

export const CheckoutRequestSchema = z.object({
  plan: z.enum(["BASE", "PRO"]),
  /** Defaults to USD. BRL is for Brazilian-issued cards, which Stripe only lets a Brazilian account charge in BRL. */
  currency: z.enum(BILLING_CURRENCIES).optional(),
});

export type CheckoutRequestDto = z.infer<typeof CheckoutRequestSchema>;

export const FulfillCheckoutSchema = z.object({
  sessionId: z.string().min(1),
});

export type FulfillCheckoutDto = z.infer<typeof FulfillCheckoutSchema>;

export const ChangePlanSchema = z.object({
  plan: z.enum(["BASE", "PRO"]),
});

export type ChangePlanDto = z.infer<typeof ChangePlanSchema>;
