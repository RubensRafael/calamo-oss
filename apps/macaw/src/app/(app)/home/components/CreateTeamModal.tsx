"use client";

import type { PlanTier } from "@calamo/db";
import { createTeam } from "@/data/services/teams.api";
import { createCheckoutSession } from "@/data/services/billing.api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Hash, Type } from "lucide-react";
import { useState } from "react";
import { PlanCard } from "@/components/plan/PlanCard";
import { BrazilianCardOption } from "@/components/billing/BrazilianCardOption";
import { TestDeploymentNotice } from "@/components/billing/TestDeploymentNotice";
import { PLAN_DEFINITIONS } from "@/components/plan/plan-definitions";

interface CreateTeamModalProps {
  onSuccess: (teamID: string) => void;
  trigger: React.ReactNode;
}

interface FormState {
  teamName: string;
  teamSlug: string;
  plan: PlanTier;
}

interface FormErrors {
  teamName?: string;
  teamSlug?: string;
}

export function CreateTeamModal({ onSuccess, trigger }: CreateTeamModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [state, setState] = useState<FormState>({
    teamName: "",
    teamSlug: "",
    plan: "BASE",
  });

  const [brazilianCard, setBrazilianCard] = useState(false);

  const [errors, setErrors] = useState<FormErrors>({});

  const handleTeamNameChange = (name: string) => {
    setState((prev) => ({ ...prev, teamName: name }));
  };

  const handleTeamSlugChange = (slug: string) => {
    setState((prev) => ({ ...prev, teamSlug: slug.toLowerCase() }));
  };

  const handleSubmit: React.FormEventHandler<HTMLFormElement> = async (e) => {
    e.preventDefault();
    setErrors({});
    setSubmitting(true);

    const result = await createTeam({
      name: state.teamName,
      slug: state.teamSlug,
      plan: state.plan,
    });
    if (result.errors) {
      setErrors({
        teamName: result.rawErrors?.fields?.name?.[0],
        teamSlug: result.rawErrors?.fields?.slug?.[0],
      });
      setSubmitting(false);
      return;
    }

    // PRO has no trial — send the user straight to checkout. BASE enters the
    // workspace on its trial.
    if (state.plan === "PRO") {
      const checkout = await createCheckoutSession(result.data.id, {
        plan: "PRO",
        currency: brazilianCard ? "brl" : "usd",
      });
      if (checkout.data?.url) {
        window.location.assign(checkout.data.url);
        return;
      }
    }

    onSuccess(result.data.id);
    setState({ teamName: "", teamSlug: "", plan: "BASE" });
    setBrazilianCard(false);
    setErrors({});
    setSubmitting(false);
    setIsOpen(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={handleSubmit} className="space-y-4 pb-4">
          <DialogHeader>
            <DialogTitle>Create a New Team</DialogTitle>
          </DialogHeader>
          <TestDeploymentNotice />
          <Field data-invalid={!!errors.teamName}>
            <FieldLabel htmlFor="teamName">Team Name</FieldLabel>
            <InputGroup>
              <InputGroupAddon>
                <InputGroupText>
                  <Type />
                </InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                id="teamName"
                placeholder="Enter team name"
                value={state.teamName}
                onChange={(e) => handleTeamNameChange(e.target.value)}
                aria-invalid={!!errors.teamName}
                required
              />
            </InputGroup>
            {errors.teamName && <FieldError>{errors.teamName}</FieldError>}
          </Field>

          <Field data-invalid={!!errors.teamSlug}>
            <FieldLabel htmlFor="teamSlug">Team Slug</FieldLabel>
            <InputGroup>
              <InputGroupAddon>
                <InputGroupText>
                  <Hash />
                </InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                id="teamSlug"
                placeholder="team-slug"
                value={state.teamSlug}
                onChange={(e) => handleTeamSlugChange(e.target.value)}
                aria-invalid={!!errors.teamSlug}
                required
              />
            </InputGroup>
            {errors.teamSlug && <FieldError>{errors.teamSlug}</FieldError>}
          </Field>

          <Field>
            <FieldLabel>Plan</FieldLabel>
            <div
              role="radiogroup"
              aria-label="Select plan"
              className="grid grid-cols-2 gap-3"
            >
              {PLAN_DEFINITIONS.map((def) => (
                <PlanCard
                  key={def.plan}
                  definition={def}
                  selected={state.plan === def.plan}
                  onSelect={() =>
                    setState((prev) => ({ ...prev, plan: def.plan }))
                  }
                />
              ))}
            </div>
          </Field>

          {state.plan === "PRO" && (
            <BrazilianCardOption
              checked={brazilianCard}
              onCheckedChange={setBrazilianCard}
              disabled={submitting}
            />
          )}

          <div className="flex gap-2">
            <Button
              type="submit"
              className="flex-1"
              size="lg"
              disabled={submitting}
            >
              {submitting
                ? "Creating…"
                : state.plan === "PRO"
                  ? "Continue to checkout"
                  : "Create Team"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
