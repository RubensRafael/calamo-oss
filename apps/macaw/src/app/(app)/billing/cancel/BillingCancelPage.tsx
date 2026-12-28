"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextH1, TextMuted } from "@/components/ui/typography";
import { useTeam } from "@/contexts/TeamContext";

export default function BillingCancelPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setCurrentTeam } = useTeam();
  const teamId = searchParams.get("teamId");

  useEffect(() => {
    if (teamId) {
      setCurrentTeam(teamId);
    }
  }, [teamId, setCurrentTeam]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <XCircle className="size-12 text-muted-foreground" />
      <TextH1>Checkout canceled</TextH1>
      <TextMuted>
        No charge was made. You can pick a plan whenever you&apos;re ready.
      </TextMuted>
      <Button onClick={() => router.push("/billing")}>Back to billing</Button>
    </div>
  );
}
