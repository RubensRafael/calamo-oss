"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Info } from "lucide-react";
import type { PlanTier, SubscriptionStatus } from "@calamo/db";
import {
  LIVE_SUBSCRIPTION_STATUSES,
  MANAGED_SUBSCRIPTION_STATUSES,
} from "@calamo/shared";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useTeam } from "@/contexts/TeamContext";
import { useMutation } from "@/hooks/use-mutation";
import { useQuery } from "@/hooks/use-query";
import {
  changePlan,
  createCheckoutSession,
  createPortalSession,
  getDowngradeEligibility,
} from "@/data/services/billing.api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TextH1, TextMuted } from "@/components/ui/typography";
import { PlanCard } from "@/components/plan/PlanCard";
import { BrazilianCardOption } from "@/components/billing/BrazilianCardOption";
import { TestDeploymentNotice } from "@/components/billing/TestDeploymentNotice";
import {
  PLAN_DEFINITIONS,
  isDowngrade,
} from "@/components/plan/plan-definitions";

function PlanChangeNotice({ status }: { status: SubscriptionStatus }) {
  if (status === "PENDING_MOVING_TO_PRO") {
    return (
      <Alert>
        <AlertDescription>
          Upgrade to Pro is processing — we&apos;ll update your plan once the
          payment clears.
        </AlertDescription>
      </Alert>
    );
  }
  if (status === "PENDING_MOVING_TO_BASE") {
    return (
      <Alert>
        <AlertDescription>Downgrade to Base is being applied.</AlertDescription>
      </Alert>
    );
  }
  if (status === "ERROR_MOVING_TO_PRO") {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          Upgrade to Pro failed. Check your payment method and try again.
        </AlertDescription>
      </Alert>
    );
  }
  if (status === "ERROR_MOVING_TO_BASE") {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          Downgrade to Base failed. Try again below.
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}

export default function BillingPage() {
  const { currentTeam, refreshCurrentTeam } = useTeam();
  const { mutate: startCheckout, isLoading } = useMutation(
    createCheckoutSession,
  );
  const { mutate: openPortal, isLoading: portalLoading } =
    useMutation(createPortalSession);
  const { mutate: switchPlan, isLoading: switchLoading } =
    useMutation(changePlan);
  const [pendingPlan, setPendingPlan] = useState<PlanTier | null>(null);
  const [brazilianCard, setBrazilianCard] = useState(false);
  const [pendingDowngrade, setPendingDowngrade] = useState<PlanTier | null>(
    null,
  );

  const { data: eligibility } = useQuery(async () => {
    if (!currentTeam) return null;
    const result = await getDowngradeEligibility(currentTeam.id);
    return result.data;
  }, [currentTeam?.id]);

  if (!currentTeam) {
    return <TextMuted>Select a team first.</TextMuted>;
  }

  const handleSubscribe = async (plan: PlanTier) => {
    setPendingPlan(plan);
    const result = await startCheckout(currentTeam.id, {
      plan,
      currency: brazilianCard ? "brl" : "usd",
    });
    if (result.errors) {
      toast.error(result.errors[0]);
      setPendingPlan(null);
      return;
    }
    window.location.assign(result.data.url);
  };

  const handleManage = async () => {
    const result = await openPortal(currentTeam.id);
    if (result.errors) {
      toast.error(result.errors[0]);
      return;
    }
    window.location.assign(result.data.url);
  };

  const handleSwitchPlan = async (plan: PlanTier) => {
    setPendingPlan(plan);
    const result = await switchPlan(currentTeam.id, { plan });
    setPendingPlan(null);
    if (result.errors) {
      toast.error(result.errors[0]);
      return;
    }
    toast.success(`Switched to ${result.data.plan} plan.`);
    await refreshCurrentTeam();
  };

  const handleSwitchOrConfirm = (plan: PlanTier) => {
    if (isDowngrade(currentTeam.plan, plan)) {
      setPendingDowngrade(plan);
    } else {
      handleSwitchPlan(plan);
    }
  };

  if (LIVE_SUBSCRIPTION_STATUSES.includes(currentTeam.subscriptionStatus)) {
    const isPending =
      currentTeam.subscriptionStatus === "PENDING_MOVING_TO_PRO" ||
      currentTeam.subscriptionStatus === "PENDING_MOVING_TO_BASE";
    const isPortalManaged = MANAGED_SUBSCRIPTION_STATUSES.includes(
      currentTeam.subscriptionStatus,
    );

    const pendingDowngradeDef = PLAN_DEFINITIONS.find(
      (def) => def.plan === pendingDowngrade,
    );

    const upgradePlans = PLAN_DEFINITIONS.filter(
      (def) =>
        !isDowngrade(currentTeam.plan, def.plan) &&
        def.plan !== currentTeam.plan,
    );
    const downgradePlans = PLAN_DEFINITIONS.filter((def) =>
      isDowngrade(currentTeam.plan, def.plan),
    );
    const currentDef = PLAN_DEFINITIONS.find(
      (def) => def.plan === currentTeam.plan,
    )!;

    return (
      <div className="flex min-h-full flex-col gap-6">
        <div>
          <TextH1>Billing</TextH1>
          <TextMuted>Manage the subscription for {currentTeam.name}.</TextMuted>
        </div>
        <TestDeploymentNotice />
        <PlanChangeNotice status={currentTeam.subscriptionStatus} />
        <div className="grid gap-6 md:grid-cols-2 items-start">
          <PlanCard
            definition={currentDef}
            compact
            action={
              isPortalManaged
                ? {
                    label: portalLoading ? "Opening…" : "Manage billing",
                    onClick: handleManage,
                    disabled: portalLoading,
                    variant: "outline",
                  }
                : undefined
            }
          />
          {upgradePlans.map((entry) => (
            <div key={entry.plan} className="relative">
              <PlanCard
                definition={entry}
                promoted
                action={{
                  label:
                    pendingPlan === entry.plan
                      ? "Switching…"
                      : `Switch to ${entry.name}`,
                  onClick: () => handleSwitchOrConfirm(entry.plan),
                  disabled: switchLoading || isPending,
                }}
              />
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="absolute right-4 top-4 size-4 cursor-pointer text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent side="left" className="max-w-60">
                    After upgrading, your project data will be automatically
                    migrated to a dedicated Neon database. Routes and actions
                    will be temporarily unavailable during migration (usually a
                    few minutes).
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          ))}
        </div>
        {downgradePlans.length > 0 && (
          <div className="mt-auto">
            <div className="flex gap-4">
              {downgradePlans.map((entry) => (
                <button
                  key={entry.plan}
                  type="button"
                  onClick={() => handleSwitchOrConfirm(entry.plan)}
                  disabled={switchLoading || isPending}
                  className="text-sm text-muted-foreground underline-offset-4 hover:underline disabled:pointer-events-none disabled:opacity-50"
                >
                  Switch to {entry.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <AlertDialog
          open={pendingDowngrade !== null}
          onOpenChange={(open) => !open && setPendingDowngrade(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Downgrade to {pendingDowngradeDef?.name}?
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2 text-sm text-muted-foreground">
                  {eligibility && !eligibility.eligible ? (
                    <>
                      <p className="font-medium text-destructive">
                        You can&apos;t downgrade right now.
                      </p>
                      {eligibility.projectCount > eligibility.projectLimit && (
                        <p>
                          Base plan allows {eligibility.projectLimit}{" "}
                          {eligibility.projectLimit === 1
                            ? "project"
                            : "projects"}{" "}
                          — you have {eligibility.projectCount}. Delete extra
                          projects before downgrading.
                        </p>
                      )}
                      {eligibility.projects
                        .filter((p) => !p.eligible)
                        .map((p) => (
                          <p key={p.id}>
                            <strong>{p.slug}</strong> has{" "}
                            {p.rowCount.toLocaleString()} rows (Base limit:{" "}
                            {p.rowLimit.toLocaleString()}). Remove records to
                            proceed.
                          </p>
                        ))}
                    </>
                  ) : (
                    <>
                      <p>
                        Your limits will be reduced at the end of the current
                        billing period. This action cannot be undone until the
                        next cycle.
                      </p>
                      <p className="flex items-start gap-1.5">
                        <Info className="mt-0.5 size-3.5 shrink-0" />
                        Your project data will be migrated back to shared
                        storage. Routes and actions will be temporarily
                        unavailable during migration (usually a few minutes).
                      </p>
                    </>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={eligibility?.eligible === false}
                onClick={() => {
                  if (pendingDowngrade) handleSwitchPlan(pendingDowngrade);
                  setPendingDowngrade(null);
                }}
              >
                Confirm downgrade
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <TextH1>Billing</TextH1>
        <TextMuted>Choose a plan for {currentTeam.name}.</TextMuted>
      </div>

      <TestDeploymentNotice />

      <BrazilianCardOption
        checked={brazilianCard}
        onCheckedChange={setBrazilianCard}
        disabled={isLoading}
      />

      <div className="grid gap-6 md:grid-cols-2">
        {PLAN_DEFINITIONS.map((entry) => (
          <PlanCard
            key={entry.plan}
            definition={entry}
            action={{
              label: pendingPlan === entry.plan ? "Redirecting…" : "Subscribe",
              onClick: () => handleSubscribe(entry.plan),
              disabled: isLoading,
            }}
          />
        ))}
      </div>
    </div>
  );
}
