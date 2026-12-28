import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { UserProvider } from "@/contexts/UserContext";
import { TeamProvider } from "@/contexts/TeamContext";
import { ProjectProvider } from "@/contexts/ProjectContext";
import { Toaster } from "@/components/ui/sonner";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Calamo",
    template: "%s · Calamo",
  },
  description: "Build APIs that take flight.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.className} antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <UserProvider>
            <TeamProvider>
              <ProjectProvider>{children}</ProjectProvider>
              <Toaster
                position="top-right"
                visibleToasts={5}
                expand
                toastOptions={{
                  classNames: {
                    error: "!bg-destructive !text-white",
                    success: "!bg-primary !text-white",
                    info: "!bg-info !text-white",
                    warning: "!bg-warning !text-white",
                  },
                }}
              />
            </TeamProvider>
          </UserProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
