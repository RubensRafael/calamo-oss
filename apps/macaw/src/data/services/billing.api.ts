import type {
  ChangePlanDto,
  ChangePlanResponseDto,
  CheckoutRequestDto,
  CheckoutSessionResponseDto,
  DowngradeEligibilityResponseDto,
  FulfillCheckoutResponseDto,
  PortalSessionResponseDto,
} from "@calamo/shared";
import { responseHandler } from "../helpers/responseHandler";

export function createCheckoutSession(
  teamId: string,
  body: CheckoutRequestDto,
) {
  return responseHandler<CheckoutSessionResponseDto>(
    `/billing/checkout/${teamId}`,
    { method: "POST", body },
  );
}

export function createPortalSession(teamId: string) {
  return responseHandler<PortalSessionResponseDto>(
    `/billing/portal/${teamId}`,
    { method: "POST" },
  );
}

export function fulfillCheckout(sessionId: string) {
  return responseHandler<FulfillCheckoutResponseDto>("/billing/fulfill", {
    method: "POST",
    body: { sessionId },
  });
}

export function changePlan(teamId: string, body: ChangePlanDto) {
  return responseHandler<ChangePlanResponseDto>(
    `/billing/change-plan/${teamId}`,
    { method: "POST", body },
  );
}

export function getDowngradeEligibility(teamId: string) {
  return responseHandler<DowngradeEligibilityResponseDto>(
    `/billing/downgrade-eligibility/${teamId}`,
  );
}
