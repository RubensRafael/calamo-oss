"use client";

import { usePathname } from "next/navigation";
import { Database, Home, Rows3, ScrollText, Zap } from "lucide-react";
import { NavRow } from "./NavRow";
import { useSidebar } from "@/components/ui/sidebar";

export function SectionNav() {
  const pathname = usePathname();
  const { setOpenMobile, isMobile } = useSidebar();
  const handleNavigate = isMobile ? () => setOpenMobile(false) : undefined;

  return (
    <div className="space-y-px px-1">
      <NavRow
        label="Home"
        href="/home"
        active={pathname === "/home"}
        icon={Home}
        onClick={handleNavigate}
      />
      <NavRow
        label="Tables"
        href="/tables"
        active={pathname === "/tables" || pathname.startsWith("/tables/")}
        icon={Database}
        onClick={handleNavigate}
      />
      <NavRow
        label="Data"
        href="/data"
        active={pathname === "/data"}
        icon={Rows3}
        onClick={handleNavigate}
      />
      <NavRow
        label="Actions"
        href="/actions"
        active={pathname === "/actions" || pathname.startsWith("/actions/")}
        icon={Zap}
        onClick={handleNavigate}
      />
      <NavRow
        label="Logs"
        href="/logs"
        active={pathname === "/logs"}
        icon={ScrollText}
        onClick={handleNavigate}
      />
    </div>
  );
}
