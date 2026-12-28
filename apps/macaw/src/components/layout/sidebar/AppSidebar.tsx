"use client";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { TeamHeader } from "./TeamHeader";
import { SectionNav } from "./SectionNav";
import { SectionSettings } from "./SectionSettings";
import { UserMenu } from "./UserMenu";
import { SUPPORT_EMAIL } from "@calamo/shared";
import { CalamoLogo } from "@/components/CalamoLogo";

export function AppSidebar() {
  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="border-b border-sidebar-border p-0">
        <div className="flex items-center px-4 py-3">
          <CalamoLogo />
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <TeamHeader />
        <div className="mt-3 flex min-h-0 flex-1 flex-col gap-4 px-2 pb-3">
          <SectionNav />
          <div className="mx-2 border-t border-sidebar-border" />
          <SectionSettings />
        </div>
      </SidebarContent>
      <SidebarFooter className="p-0">
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="px-4 py-2 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
        >
          support@calamo.dev
        </a>
        <UserMenu />
      </SidebarFooter>
    </Sidebar>
  );
}
