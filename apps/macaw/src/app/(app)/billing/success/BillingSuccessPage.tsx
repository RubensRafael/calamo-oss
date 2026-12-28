"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useQuery } from "@/hooks/use-query";
import { fulfillCheckout } from "@/data/services/billing.api";
import { useTeam } from "@/contexts/TeamContext";
import { Button } from "@/components/ui/button";
import { TextH1, TextMuted } from "@/components/ui/typography";

export default function BillingSuccessPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setCurrentTeam } = useTeam();
  const sessionId = searchParams.get("session_id");

  const { data, isLoading } = useQuery(
    () => (sessionId ? fulfillCheckout(sessionId) : Promise.resolve(null)),
    [sessionId],
  );

  useEffect(() => {
    const teamId = data?.data?.teamId;
    if (teamId) {
      setCurrentTeam(teamId);
    }
  }, [data?.data?.teamId, setCurrentTeam]);

  const goToDashboard = () => {
    router.push("/home");
  };

  if (!sessionId || data?.errors) {
    return (
      <Centered>
        <TextH1>Something went wrong</TextH1>
        <TextMuted>
          We couldn&apos;t confirm your checkout. If you were charged, your plan
          will activate shortly.
        </TextMuted>
        <Button onClick={() => router.push("/billing")}>Back to billing</Button>
      </Centered>
    );
  }

  if (isLoading || !data) {
    return (
      <Centered>
        <Loader2 className="size-10 animate-spin text-muted-foreground" />
        <TextMuted>Confirming your subscription…</TextMuted>
      </Centered>
    );
  }

  if (data.data.status === "pending") {
    return (
      <Centered>
        <Loader2 className="size-10 animate-spin text-muted-foreground" />
        <TextH1>Payment processing</TextH1>
        <TextMuted>
          Your payment is still settling. We&apos;ll activate your plan as soon
          as it clears.
        </TextMuted>
        <Button onClick={goToDashboard}>Go to dashboard</Button>
      </Centered>
    );
  }

  return (
    <Centered>
      <CheckCircle2 className="size-12 text-primary" />
      <TextH1>You&apos;re all set</TextH1>
      <TextMuted>Your subscription is active.</TextMuted>
      <Button onClick={goToDashboard}>Go to dashboard</Button>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      {children}
    </div>
  );
}
