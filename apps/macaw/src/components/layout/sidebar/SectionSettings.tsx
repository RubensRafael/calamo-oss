"use client";

import { usePathname } from "next/navigation";
import { KeyRound, Shield, Palette, CreditCard } from "lucide-react";
import { NavRow } from "./NavRow";
import { useSidebar } from "@/components/ui/sidebar";
import { HowItWorksDialog } from "@/components/docs/HowItWorksDialog";

export function SectionSettings() {
  const pathname = usePathname();
  const { setOpenMobile, isMobile } = useSidebar();
  const handleNavigate = isMobile ? () => setOpenMobile(false) : undefined;

  return (
    <div className="space-y-px px-1">
      <p className="mb-1 px-2 text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">
        Settings
      </p>
      <NavRow
        label="Api keys and MCP"
        href="/settings/api-keys"
        active={pathname.startsWith("/settings/api-keys")}
        icon={KeyRound}
        onClick={handleNavigate}
      />
      <NavRow
        label="Access"
        href="/settings/access"
        active={pathname.startsWith("/settings/access")}
        icon={Shield}
        onClick={handleNavigate}
      />
      <NavRow
        label="MCP Auth Page"
        href="/settings/auth-page"
        active={pathname.startsWith("/settings/auth-page")}
        icon={Palette}
        onClick={handleNavigate}
      />
      <NavRow
        label="Billing"
        href="/billing"
        active={pathname.startsWith("/billing")}
        icon={CreditCard}
        onClick={handleNavigate}
      />
      <HowItWorksDialog />
    </div>
  );
}
