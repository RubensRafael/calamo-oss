"use client";

import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { checkTeamAccess, trialExpiresAt } from "@calamo/shared";
import { useTeam } from "@/contexts/TeamContext";
import { useProject } from "@/contexts/ProjectContext";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const BLOCK_COPY: Record<string, { message: string; cta: string }> = {
  TRIAL_EXPIRED: {
    message: "Your trial has ended. Subscribe to keep using this team.",
    cta: "Subscribe",
  },
  PAYMENT_OVERDUE: {
    message: "Your last payment failed. Update your card to restore access.",
    cta: "Update payment",
  },
  BILLING_UNSET: {
    message: "Complete checkout to activate this team.",
    cta: "Complete checkout",
  },
  SUBSCRIPTION_INACTIVE: {
    message: "This team's subscription is inactive.",
    cta: "Manage billing",
  },
};

export function SubscriptionBanner() {
  const router = useRouter();
  const { currentTeam } = useTeam();
  const { projects } = useProject();

  if (!currentTeam) return null;

  if (currentTeam.migrationStatus === "STUCK") {
    const stuckProjects = projects.filter((p) => p.migrationStatus === "STUCK");
    return (
      <Banner tone="warn">
        <span className="flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Database migration failed
            {stuckProjects.length > 0 && (
              <>
                {" "}
                for project
                {stuckProjects.length > 1 ? "s" : ""}{" "}
                <strong>
                  {stuckProjects.map((p) => p.slug).join(", ")}
                </strong>
              </>
            )}
            . Please contact support to restore access.
          </span>
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            window.open("mailto:support@calamo.dev?subject=Migration+stuck", "_blank")
          }
        >
          Contact support
        </Button>
      </Banner>
    );
  }

  if (currentTeam.migrationStatus === "MIGRATING") {
    return (
      <Banner tone="info">
        <span className="flex items-center gap-2">
          <Loader2 className="size-4 shrink-0 animate-spin" />
          Migrating your databases — routes and actions are temporarily
          unavailable. This usually takes a few minutes.
        </span>
      </Banner>
    );
  }

  const access = checkTeamAccess({
    subscriptionStatus: currentTeam.subscriptionStatus,
    trialStartedAt: currentTeam.trialStartedAt
      ? new Date(currentTeam.trialStartedAt)
      : null,
  });

  if (access.hasAccess) {
    if (access.via !== "TRIAL" || !currentTeam.trialStartedAt) return null;
    const expires = trialExpiresAt(new Date(currentTeam.trialStartedAt));
    const daysLeft = Math.max(
      0,
      Math.ceil((expires.getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
    );
    return (
      <Banner tone="info">
        <span>
          {daysLeft} day{daysLeft === 1 ? "" : "s"} left in your trial.
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => router.push("/billing")}
        >
          Subscribe
        </Button>
      </Banner>
    );
  }

  const copy = BLOCK_COPY[access.reason];
  return (
    <Banner tone="warn">
      <span className="flex items-center gap-2">
        <AlertTriangle className="size-4" />
        {copy.message}
      </span>
      <Button size="sm" onClick={() => router.push("/billing")}>
        {copy.cta}
      </Button>
    </Banner>
  );
}

function Banner({
  tone,
  children,
}: {
  tone: "info" | "warn";
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 border-b px-6 py-2 text-sm",
        tone === "warn"
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-border bg-muted/50 text-muted-foreground",
      )}
    >
      {children}
    </div>
  );
}
