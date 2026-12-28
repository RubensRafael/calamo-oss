"use client";

import { useUser } from "@/contexts/UserContext";
import { Spinner } from "@/components/ui/spinner";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/sidebar/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SubscriptionBanner } from "@/components/layout/SubscriptionBanner";
import {
  CommandPalette,
  useCommandPaletteState,
} from "@/components/layout/CommandPalette";

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { isLoading } = useUser();
  const palette = useCommandPaletteState();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <>
      <SidebarProvider className="h-screen overflow-hidden">
        <AppSidebar />
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <Topbar onOpenCommandPalette={() => palette.setOpen(true)} />
          <SubscriptionBanner />
          <main className="flex-1 overflow-y-auto px-6 py-5">{children}</main>
        </div>
      </SidebarProvider>
      <CommandPalette open={palette.open} onOpenChange={palette.setOpen} />
    </>
  );
}
