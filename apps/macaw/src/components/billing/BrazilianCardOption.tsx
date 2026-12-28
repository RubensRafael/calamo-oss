"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

interface BrazilianCardOptionProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function BrazilianCardOption({
  checked,
  onCheckedChange,
  disabled,
}: BrazilianCardOptionProps) {
  return (
    <div className="flex items-start gap-3 rounded-md border p-3">
      <Checkbox
        id="brazilian-card"
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <div className="space-y-1">
        <Label htmlFor="brazilian-card" className="cursor-pointer">
          Pay with a Brazilian card
        </Label>
        <p className="text-xs text-muted-foreground">
          Cards issued in Brazil can only be charged in Brazilian reais (R$), so
          the price is shown in R$ at checkout.
        </p>
      </div>
    </div>
  );
}
