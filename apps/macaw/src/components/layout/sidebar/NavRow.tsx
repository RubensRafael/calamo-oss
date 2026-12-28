"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";

interface NavRowProps {
  label: string;
  href: string;
  active?: boolean;
  icon?: LucideIcon;
  onClick?: () => void;
}

export function NavRow({ label, href, active, icon: Icon, onClick }: NavRowProps) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors ${
        active
          ? "bg-primary-soft font-medium text-foreground"
          : "text-sidebar-foreground hover:bg-sidebar-accent"
      }`}
    >
      {active ? (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
      ) : Icon ? (
        <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-transparent" />
      )}
      <span className="truncate font-mono text-[12.5px]">{label}</span>
    </Link>
  );
}

interface NavRowStaticProps {
  label: string;
  icon: LucideIcon;
}

export function NavRowStatic({ label, icon: Icon }: NavRowStaticProps) {
  return (
    <span className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-sidebar-accent">
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate text-[12.5px]">{label}</span>
    </span>
  );
}
