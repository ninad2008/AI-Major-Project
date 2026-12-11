"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Home,
  LogOut,
  Menu,
  Palette,
  ShieldCheck,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SystemStatusDialog } from "@/components/layout/system-status-dialog";
import { CommandPalette } from "@/components/layout/command-palette";
import { OnboardingTour } from "@/components/layout/onboarding-tour";
import {
  DemoModeHeaderButton,
  DemoModeProvider,
  GuidedDemoPathDock,
} from "@/components/layout/demo-mode-controller";
import type { DemoWorkspaceStatus } from "@/lib/demo-mode/types";
import {
  WORKSPACE_NAV_GROUPS,
  WORKSPACE_NAV_ITEMS,
  findNavItem,
} from "@/components/layout/workspace-nav";

interface WorkspaceUserSummary {
  name: string | null;
  email: string;
  image: string | null;
}

function SidebarNavContent({
  collapsed = false,
  onNavigate,
  user,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  user?: WorkspaceUserSummary;
}) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col">
      <nav aria-label="Workspace navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {WORKSPACE_NAV_GROUPS.map((group) => {
          const items = WORKSPACE_NAV_ITEMS.filter((item) => item.group === group.id);
          return (
            <div key={group.id} className="space-y-1">
              {!collapsed && (
                <p className="text-muted-foreground px-2.5 pb-1 text-[11px] font-semibold tracking-wider uppercase">
                  {group.label}
                </p>
              )}
              {items.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={isActive ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "focus-visible:outline-ring flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                      collapsed && "justify-center px-2",
                      isActive
                        ? "bg-primary-subtle text-primary-subtle-foreground"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <Icon
                      className={cn("size-4 shrink-0", isActive && "text-primary")}
                      aria-hidden="true"
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="border-border/80 border-t px-3 py-3">
        <div className="space-y-1">
          <Link
            href="/"
            onClick={onNavigate}
            title={collapsed ? "Landing Page" : undefined}
            className={cn(
              "text-muted-foreground hover:bg-accent hover:text-foreground flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
              collapsed && "justify-center px-2"
            )}
          >
            <Home className="size-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Marketing Home</span>}
          </Link>
          <Link
            href="/privacy"
            onClick={onNavigate}
            title={collapsed ? "Privacy Notice" : undefined}
            className={cn(
              "text-muted-foreground hover:bg-accent hover:text-foreground flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
              collapsed && "justify-center px-2"
            )}
          >
            <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Privacy Notice</span>}
          </Link>
          <Link
            href="/design-preview"
            onClick={onNavigate}
            title={collapsed ? "Design System" : undefined}
            className={cn(
              "text-muted-foreground hover:bg-accent hover:text-foreground flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
              collapsed && "justify-center px-2"
            )}
          >
            <Palette className="size-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Design System</span>}
          </Link>
        </div>

        {user && (
          <div
            className={cn(
              "border-border/70 mt-3 flex items-center gap-2 border-t pt-3",
              collapsed ? "justify-center" : "justify-between"
            )}
          >
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">{user.name || "Student"}</p>
                <p className="text-muted-foreground truncate text-[11px]">{user.email}</p>
              </div>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-destructive size-8 shrink-0"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => void signOut({ callbackUrl: "/sign-in" })}
            >
              <LogOut className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

const EMPTY_DEMO_STATUS: DemoWorkspaceStatus = {
  active: false,
  loadedCount: 0,
  totalSamples: 5,
  primaryDocumentId: null,
  scannedDocumentId: null,
  blurryDocumentId: null,
  slidesDocumentId: null,
  docxDocumentId: null,
  documents: [],
  stats: {
    promptLabRuns: 0,
    testCaseRuns: 0,
    automationRuns: 0,
    verifiedCitations: 0,
    totalCitations: 0,
  },
};

export function WorkspaceShell({
  children,
  user,
  initialDemoStatus = EMPTY_DEMO_STATUS,
}: {
  children: React.ReactNode;
  user?: WorkspaceUserSummary;
  initialDemoStatus?: DemoWorkspaceStatus;
}) {
  const pathname = usePathname();
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);

  const currentNav = findNavItem(pathname);
  const mobileQuickItems = WORKSPACE_NAV_ITEMS.slice(0, 3); // Dashboard, New Document, Library

  return (
    <DemoModeProvider initialStatus={initialDemoStatus}>
      <div className="bg-background text-foreground flex min-h-screen">
        <a
          href="#workspace-main"
          className="focus:bg-primary focus:text-primary-foreground sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:px-4 focus:py-2 focus:text-sm focus:font-medium"
        >
          Skip to workspace content
        </a>

        {/* Desktop Sidebar */}
        <aside
          aria-label="Workspace sidebar"
          className={cn(
            "border-border bg-card/80 sticky top-0 hidden h-screen shrink-0 flex-col border-r transition-[width] duration-200 lg:flex",
            sidebarCollapsed ? "w-[68px]" : "w-64"
          )}
        >
          <div
            className={cn(
              "border-border/80 flex h-16 items-center border-b px-3",
              sidebarCollapsed ? "justify-center" : "justify-between"
            )}
          >
            <Link
              href="/dashboard"
              className="focus-visible:outline-ring flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span
                aria-hidden="true"
                className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-lg shadow-2xs"
              >
                <BookOpenCheck className="size-4" />
              </span>
              {!sidebarCollapsed && (
                <span className="flex flex-col">
                  <span className="font-serif text-base leading-none font-semibold tracking-tight">
                    StudyLens
                  </span>
                  <span className="text-muted-foreground text-[11px] leading-tight">
                    Student Workspace
                  </span>
                </span>
              )}
            </Link>

            {!sidebarCollapsed && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-muted-foreground size-8"
                aria-label="Collapse sidebar"
                onClick={() => setSidebarCollapsed(true)}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>

          {sidebarCollapsed && (
            <div className="border-border/60 flex justify-center border-b py-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-muted-foreground size-8"
                aria-label="Expand sidebar"
                onClick={() => setSidebarCollapsed(false)}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          )}

          <SidebarNavContent collapsed={sidebarCollapsed} user={user} />
        </aside>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="border-border/80 bg-background/90 sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b px-4 backdrop-blur-md sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              {/* Mobile Drawer Trigger */}
              <DialogPrimitive.Root open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
                <DialogPrimitive.Trigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="lg:hidden"
                    aria-label="Open workspace navigation"
                  >
                    <Menu className="size-4" aria-hidden="true" />
                  </Button>
                </DialogPrimitive.Trigger>

                <DialogPrimitive.Portal>
                  <DialogPrimitive.Overlay className="data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
                  <DialogPrimitive.Content
                    aria-describedby={undefined}
                    className="border-border bg-card data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r shadow-xl duration-200"
                  >
                    <div className="border-border flex h-16 items-center justify-between border-b px-4">
                      <DialogPrimitive.Title asChild>
                        <Link
                          href="/dashboard"
                          onClick={() => setMobileDrawerOpen(false)}
                          className="flex items-center gap-2.5"
                        >
                          <span
                            aria-hidden="true"
                            className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg"
                          >
                            <BookOpenCheck className="size-4" />
                          </span>
                          <span className="font-serif text-base font-semibold">StudyLens</span>
                        </Link>
                      </DialogPrimitive.Title>
                      <DialogPrimitive.Close asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Close navigation drawer"
                        >
                          <X className="size-4" aria-hidden="true" />
                        </Button>
                      </DialogPrimitive.Close>
                    </div>
                    <SidebarNavContent onNavigate={() => setMobileDrawerOpen(false)} user={user} />
                  </DialogPrimitive.Content>
                </DialogPrimitive.Portal>
              </DialogPrimitive.Root>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-foreground truncate font-serif text-lg leading-tight font-semibold tracking-tight">
                    {currentNav?.label ?? "Workspace"}
                  </p>
                  <Badge variant="outline" className="hidden text-[11px] sm:inline-flex">
                    Local Study Space
                  </Badge>
                </div>
                {currentNav && (
                  <p className="text-muted-foreground hidden truncate text-xs md:block">
                    {currentNav.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <DemoModeHeaderButton />
              <CommandPalette />
              {pathname !== "/documents/new" && (
                <Button asChild size="sm" className="hidden sm:inline-flex">
                  <Link href="/documents/new">
                    <FilePlus2 className="size-4" aria-hidden="true" />
                    <span>New Document</span>
                  </Link>
                </Button>
              )}
              <SystemStatusDialog />
              <OnboardingTour />
              <ThemeToggle />
            </div>
          </header>

          {/* Page Content */}
          <main
            id="workspace-main"
            className={cn(
              "mx-auto w-full flex-1 px-4 py-6 pb-36 sm:px-6 lg:px-8 lg:pb-28",
              (pathname.startsWith("/documents/") && pathname !== "/documents/new") ||
                pathname === "/prompt-lab" ||
                pathname === "/workflow"
                ? "max-w-[1440px]"
                : "max-w-6xl"
            )}
          >
            {children}
          </main>

          <GuidedDemoPathDock />

          {/* Mobile Bottom Quick Navigation */}
          <nav
            aria-label="Mobile quick navigation"
            className="border-border bg-card/95 fixed inset-x-0 bottom-0 z-30 border-t backdrop-blur-md lg:hidden"
          >
            <div className="grid grid-cols-4">
              {mobileQuickItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
                      isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    <span>{item.shortLabel}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="text-muted-foreground hover:text-foreground flex cursor-pointer flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors"
                aria-label="Open all workspace pages"
              >
                <Menu className="size-4" aria-hidden="true" />
                <span>More</span>
              </button>
            </div>
          </nav>
        </div>
      </div>
    </DemoModeProvider>
  );
}
