"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Command,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  Building2,
  Zap,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownSeparator,
  DropdownTrigger,
} from "@restaurant-pos/ui";
import LocaleSwitcher from "@/components/layout/LocaleSwitcher";
import { PageFrame } from "@/components/layout/PagePrimitives";
import NavSearchDialog from "@/components/layout/NavSearchDialog";
import NotificationCenterDialog from "@/components/layout/NotificationCenterDialog";
import ThemeSwitcher from "@/components/layout/ThemeSwitcher";
import ThemeToggle from "@/components/layout/ThemeToggle";
import BrandMark from "@/components/shared/BrandMark";
import { performLogout } from "@/components/auth/logout";
import type { BranchRecord } from "@/components/business/types";
import api from "@/lib/api";
import { cn } from "@/lib/cn";
import { isDesktopTerminalRequest } from "@/lib/desktopTerminal";
import { isActiveTicket, parseKitchenTickets } from "@/lib/kitchen/tickets";
import { getQueueSnapshot, subscribeQueue } from "@/lib/queueStore";
import { connectSocket } from "@/lib/socket";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/authStore";
import { usePermissions } from "@/hooks/usePermissions";
import { usePosHardwareStatus } from "@/hooks/usePosHardwareStatus";
import { useConnectivity } from "@/hooks/useConnectivity";
import { useHash } from "@/hooks/useHash";
import { useNavigationStore } from "@/store/navigationStore";
import { useThemeModeAuthority } from "@/store/themeStore";
import {
  type BuiltInNavKey,
  safeInternalHref,
  useThemeBuilderStore,
} from "@/store/themeBuilderStore";
import {
  buildBreadcrumbTrail,
  findActiveNavEntry,
  mobilePrimaryNavIds,
  navTarget,
  navigationSections,
  type NavGroup,
  type NavEntry,
  type NavKey,
  type NavSection,
} from "@/config/navigation";

type VisibleNavItem = NavEntry & {
  label: string;
  order: number;
  visible: boolean;
};

type VisibleNavGroup = NavGroup & { label: string };

type VisibleNavSection = Omit<NavSection, "items" | "groups"> & {
  label: string;
  items: VisibleNavItem[];
  groups?: readonly VisibleNavGroup[];
};

function subscribeNoop() {
  return () => {};
}

function subscribeTerminal(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}

function getServerTerminalSnapshot() {
  return false;
}

function getShortcutHint() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
    ? "⌘K"
    : "Ctrl K";
}

function getServerShortcutHint() {
  return "Ctrl K";
}

/**
 * Branch control in the command band. It reuses the store actions, branch
 * query and socket wiring from the previous workspace switcher; only the
 * presentation is owned by the MyPOS application shell.
 */
function WorkspaceSwitcher() {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const { can, isSuperAdmin } = usePermissions();
  const canSwitch = isSuperAdmin || can("branches.view") || can("branches.manage");

  const branchesQuery = useQuery({
    queryKey: ["branches"],
    queryFn: async () => (await api.get<BranchRecord[]>("/branches")).data,
    enabled: canSwitch,
    staleTime: 60_000,
  });
  const branches = branchesQuery.data ?? [];
  const activeBranch = branches.find((branch) => branch.id === user?.branchId);
  const branchLabel = activeBranch?.name ?? user?.branchName ?? t("common.labels.allBranches");

  const selectBranch = (branch?: BranchRecord) => {
    if (!user) return;
    updateUser({ ...user, branchId: branch?.id, branchName: branch?.name });
    if (branch) connectSocket(branch.id);
    void queryClient.invalidateQueries();
  };

  const visual = (
    <>
      <MapPin size={14} className="shrink-0 opacity-75" aria-hidden />
      <span className="max-w-[170px] truncate font-semibold">{branchLabel}</span>
      {canSwitch ? <ChevronsUpDown size={13} className="shrink-0 opacity-70" aria-hidden /> : null}
    </>
  );

  const shellClass =
    "deck-command__meta rounded-[3px] border border-[var(--app-chrome-line)] px-2 py-1.5 outline-none transition-colors hover:bg-[var(--app-chrome-hover)] focus-visible:ring-2 focus-visible:ring-[var(--app-chrome-accent)]";

  const tooltipLabel = `${t("app.shell.selectBranch")}: ${branchLabel}`;

  if (!canSwitch) {
    return (
      <div className={shellClass} title={tooltipLabel} aria-label={tooltipLabel}>
        {visual}
      </div>
    );
  }

  return (
    <Dropdown placement="bottom-start">
      <DropdownTrigger className={shellClass} aria-label={tooltipLabel} title={tooltipLabel}>
        {visual}
      </DropdownTrigger>
      <DropdownContent label={t("app.shell.selectBranch")} className="w-64">
        <p className="px-2 pb-1 text-micro font-semibold text-muted">
          {t("app.shell.selectBranch")}
        </p>
        <DropdownItem icon={<Check size={14} aria-hidden />} onSelect={() => selectBranch(undefined)}>
          {t("common.labels.allBranches")}
        </DropdownItem>
        {branches.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted">
            {branchesQuery.isLoading ? t("app.shell.loadingBranches") : t("app.shell.noBranches")}
          </p>
        ) : (
          branches.map((branch) => (
            <DropdownItem
              key={branch.id}
              icon={branch.id === user?.branchId ? <Check size={14} aria-hidden /> : <MapPin size={14} aria-hidden />}
              onSelect={() => selectBranch(branch)}
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{branch.name}</span>
                {branch.code ? <span className="truncate text-micro text-muted">{branch.code}</span> : null}
              </span>
            </DropdownItem>
          ))
        )}
      </DropdownContent>
    </Dropdown>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const user = useAuthStore((state) => state.user);
  const { can, isSuperAdmin, canAccessPlatform, isTenantAdmin } = usePermissions();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const hash = useHash();
  const hardware = usePosHardwareStatus();
  const { preference: themePreference, resolvedMode } = useThemeModeAuthority();
  const themeBuilderConfig = useThemeBuilderStore((state) => state.config);

  const hydrateNavigation = useNavigationStore((state) => state.hydrate);
  const layout = useNavigationStore((state) => state.layout);
  const mobileMode = useNavigationStore((state) => state.mobileMode);
  const surface = useNavigationStore((state) => state.surface);
  const recordVisit = useNavigationStore((state) => state.recordVisit);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem("sv-sidebar-collapsed") === "true",
  );
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [selectedSectionId, setSelectedSectionId] = useState<string>(() => {
    const active = findActiveNavEntry(
      navigationSections.flatMap((section) => section.items),
      pathname,
      hash,
    );
    const section = navigationSections.find((entry) => entry.items.some((item) => item.id === active?.id));
    return section?.id ?? navigationSections[0].id;
  });
  const terminalMode = useSyncExternalStore(subscribeTerminal, isDesktopTerminalRequest, getServerTerminalSnapshot);
  const shortcutHint = useSyncExternalStore(subscribeNoop, getShortcutHint, getServerShortcutHint);
  const connectivity = useConnectivity();
  const online = connectivity.state === "online" || connectivity.state === "syncing";

  useEffect(() => {
    hydrateNavigation();
  }, [hydrateNavigation]);

  useEffect(() => {
    window.localStorage.setItem("sv-sidebar-collapsed", String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  const selectNavSection = (id: string) => {
    setSelectedSectionId(id);
    setSidebarCollapsed(false);
  };

  const visibleSections = useMemo<VisibleNavSection[]>(() => {
    const preferences = new Map(themeBuilderConfig.navigation.map((pref) => [pref.key, pref]));

    const sections: VisibleNavSection[] = navigationSections
      .map((section) => {
        const items: VisibleNavItem[] = section.items
          .map((item, index) => {
            const preference = preferences.get(item.id as BuiltInNavKey);
            const order = preference
              ? themeBuilderConfig.navigation.findIndex((entry) => entry.key === item.id)
              : index;
            return {
              ...item,
              label: preference?.label?.trim() || t(item.labelKey),
              order,
              visible: preference?.visible ?? true,
            };
          })
          .filter((item) => item.visible && can(item.permission))
          .sort((left, right) => left.order - right.order);

        const groups = section.groups
          ?.map((group) => ({ ...group, label: t(group.labelKey) }))
          .filter((group) => group.itemIds.some((id) => items.some((item) => item.id === id)));

        return {
          id: section.id,
          labelKey: section.labelKey,
          icon: section.icon,
          label: t(section.labelKey),
          items,
          ...(groups?.length ? { groups } : {}),
        };
      })
      .filter((section) => section.items.length > 0);

    const customItems: VisibleNavItem[] = themeBuilderConfig.sections
      .filter((section) => section.visible && section.showInNav)
      .map((section, index) => ({
        id: `custom-section-${section.id}` as NavKey,
        labelKey: `custom.${section.id}`,
        icon: LayoutDashboard,
        to: safeInternalHref(section.href) ?? `/#custom-${section.id}`,
        label: section.title.trim() || t("themeBuilder.sections.newTitle"),
        order: 10_000 + index,
        visible: true,
      }));

    if (customItems.length > 0) {
      sections.push({
        id: "custom",
        labelKey: "themeBuilder.navigation.customGroup",
        icon: LayoutDashboard,
        label: t("themeBuilder.navigation.customGroup"),
        items: customItems,
      });
    }

    return sections;
  }, [t, themeBuilderConfig, can]);

  const selectedSection = visibleSections.find((section) => section.id === selectedSectionId) ?? visibleSections[0];

  const navItems = useMemo(() => visibleSections.flatMap((section) => section.items), [visibleSections]);

  // Live counts for navigation badges come from the same endpoints/state the
  // destination screens use. A failed request simply leaves the badge empty.
  const liveCounts = useQuery({
    queryKey: ["shell", "live-counts", user?.branchId ?? ""],
    queryFn: async () => {
      const [orders, tickets] = await Promise.all([
        api
          .get<{ items: Array<{ status?: string }> }>("/orders")
          .catch(() => ({ data: { items: [] } })),
        api.get("/kitchen/tickets").catch(() => ({ data: [] })),
      ]);
      const active = ["PENDING", "ACCEPTED", "PREPARING", "READY", "SERVED"];
      const items = orders.data.items;
      return {
        orders: items.filter((order) => active.includes(order.status ?? "")).length,
        pendingOrders: items.filter((order) => (order.status ?? "") === "PENDING").length,
        kitchen: parseKitchenTickets(tickets.data).filter(isActiveTicket).length,
      };
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
  const reservationsQuery = useQuery({
    queryKey: ["reservations"],
    queryFn: async () => (await api.get<Array<{ status?: string }>>("/reservations")).data,
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const queueSnapshot = useSyncExternalStore(subscribeQueue, getQueueSnapshot, getQueueSnapshot);
  const navBadges = useMemo<Record<string, number>>(
    () => ({
      orderManagement: liveCounts.data?.orders ?? 0,
      pendingOrders: liveCounts.data?.pendingOrders ?? 0,
      kitchenDisplaySystem: liveCounts.data?.kitchen ?? 0,
      reservations: (reservationsQuery.data ?? []).filter((r) =>
        ["BOOKED", "CONFIRMED"].includes((r.status ?? "").toUpperCase()),
      ).length,
      syncedDrafts: queueSnapshot.pending + queueSnapshot.conflict + queueSnapshot.failed,
    }),
    [liveCounts.data, reservationsQuery.data, queueSnapshot.pending, queueSnapshot.conflict, queueSnapshot.failed],
  );
  const notificationCount = navBadges.orderManagement + navBadges.kitchenDisplaySystem;

  const activeEntry = useMemo(
    () => findActiveNavEntry(navItems, pathname, hash),
    [navItems, pathname, hash],
  );

  useEffect(() => {
    if (activeEntry?.id) recordVisit(activeEntry.id);
  }, [activeEntry?.id, recordVisit]);

  useEffect(() => {
    if (!activeEntry?.groupId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsedGroups((prev) => {
      if (!prev.has(activeEntry.groupId!)) return prev;
      const next = new Set(prev);
      next.delete(activeEntry.groupId!);
      return next;
    });
  }, [activeEntry?.groupId]);

  const isActive = useCallback(
    (entry: NavEntry) => activeEntry?.id === entry.id,
    [activeEntry?.id],
  );

  // One breadcrumb source for every route (including hash deep links,
  // enterprise workspaces and non-nav routes). See buildBreadcrumbTrail.
  const breadcrumb = useMemo(
    () => buildBreadcrumbTrail(pathname, hash, visibleSections),
    [pathname, hash, visibleSections],
  );
  const currentLabel = activeEntry?.label ?? breadcrumb[breadcrumb.length - 1]?.label ?? "";

  const mobileEntries = useMemo(
    () =>
      mobilePrimaryNavIds
        .map((id) => navItems.find((item) => item.id === id))
        .filter((entry): entry is VisibleNavItem => Boolean(entry?.to) && can(entry?.permission)),
    [navItems, can],
  );

  const quickEntries = useMemo(
    () =>
      navItems.filter((entry) => {
        if (!entry.to || !entry.quickAction) return false;
        const target = navTarget(entry.to ?? "");
        return !target.hash;
      }),
    [navItems],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleLogout = () => {
    void performLogout(queryClient);
    router.replace("/login");
  };

  const renderDrawerItem = (item: VisibleNavItem) => {
    const Icon = item.icon;
    const active = isActive(item);
    return (
      <Link
        key={`${item.id}-${item.to ?? item.action ?? "action"}`}
        href={item.to ?? "/"}
        onClick={() => {
          setMobileOpen(false);
          if (item.id) recordVisit(item.id);
        }}
        className={cn(
          "flex min-h-11 items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 text-[13px] text-muted outline-none transition-colors hover:bg-[var(--sidebar-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
          item.prominent && !active && "bg-[var(--sidebar-hover)]/40 font-semibold text-foreground",
          active && "bg-[var(--sidebar-active)] font-semibold text-[var(--primary)] shadow-[inset_2px_0_0_var(--primary)]",
        )}
        data-active={active ? "true" : undefined}
        data-nav-entry={item.id}
      >
        <Icon size={16} aria-hidden />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {navBadges[item.id] ? (
          <span className="sv-nav-badge" aria-label={`${navBadges[item.id]} ${t("app.shell.live")}`}>
            {navBadges[item.id]}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <div
      className={cn(
        "app-shell deck-shell sv-app-shell group flex min-h-0 overflow-hidden",
        `app-shell--${layout}`,
        `app-shell--nav-${surface}`,
      )}
      data-nav-layout={layout}
      data-mobile-nav={mobileMode}
      data-nav-surface={surface}
      data-theme-preference={themePreference}
      data-theme-mode={resolvedMode}
      data-terminal={terminalMode ? "true" : undefined}
      data-sidebar-collapsed={sidebarCollapsed ? "true" : undefined}
    >
      {!terminalMode ? (
        <aside
          className={cn(
            "sv-sidebar flex h-dvh flex-row border-r border-[color:var(--deck-line)] bg-[var(--sv-sidebar-bg)] text-[var(--sv-sidebar-fg)] transition-[width,min-width] duration-150 ease-out motion-reduce:transition-none max-md:hidden",
            sidebarCollapsed ? "w-14 min-w-14" : "w-[304px] min-w-[304px]",
          )}        >
          <div className="sv-sidebar__rail flex w-14 flex-none flex-col items-center gap-1 overflow-x-hidden overflow-y-auto border-r border-[color:var(--deck-line)] px-2 pb-2 [scrollbar-width:none]">
            <div className="sv-sidebar__rail-brand mb-1 grid h-14 w-full min-h-14 flex-none place-items-center border-b border-[color:var(--deck-line)]">
              <BrandMark width={24} surface="dark" alt={t("app.name")} loading="eager" />
            </div>
            {visibleSections.map((section) => {
              const SectionIcon = section.icon;
              const selected = section.id === selectedSection?.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  className={cn(
                    "sv-rail-button grid size-10 flex-none place-items-center rounded-[var(--radius-md)] border-2 border-text text-[var(--deck-muted)] outline-none transition-[background-color,color] duration-150 ease-out hover:bg-[var(--sidebar-hover)] hover:text-[var(--deck-ink)] focus-visible:bg-[var(--sidebar-hover)] focus-visible:text-[var(--deck-ink)] focus-visible:ring-2 focus-visible:ring-[var(--ring)] motion-reduce:transition-none",
                    selected && "sv-rail-button--active border-border bg-[var(--sidebar-hover)] text-[var(--primary)]",
                  )}
                  onClick={() => selectNavSection(section.id)}
                  aria-label={section.label}
                  aria-pressed={selected}
                  title={section.label}
                >
                  <SectionIcon size={18} aria-hidden />
                </button>
              );
            })}
            <button
              type="button"
              data-sidebar-toggle
              className={cn(
                "sv-sidebar__collapse size-10 flex-none place-items-center rounded-[var(--radius-md)] border border-text text-[var(--deck-muted)] outline-none hover:bg-[var(--sidebar-hover)] hover:text-[var(--deck-ink)] focus-visible:bg-[var(--sidebar-hover)] focus-visible:text-[var(--deck-ink)] motion-reduce:transition-none",
                sidebarCollapsed ? "mt-auto grid" : "hidden",
              )}              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              aria-label={t("app.shell.expandSidebar")}
              aria-pressed={sidebarCollapsed}
              aria-controls="app-sidebar-nav"
              title={t("app.shell.expandSidebar")}
            >
              <PanelLeftOpen size={18} aria-hidden />
            </button>
          </div>

          <div
            className={cn(
              "sv-sidebar__panel min-w-0 flex-1 flex-col",
              sidebarCollapsed ? "hidden" : "flex",
            )}
          >            <div className="sv-sidebar__brand flex h-14 min-h-14 items-center gap-2 overflow-hidden border-b border-[color:var(--deck-line)] px-3 text-[var(--deck-ink)]">
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                {selectedSection?.label ?? t("app.name")}
              </span>
              <button
                type="button"
                data-sidebar-toggle
                className="sv-sidebar__toggle ml-auto grid size-7 flex-none place-items-center rounded-[var(--radius-md)] border border-[color:var(--deck-line)] text-[var(--deck-muted)] outline-none transition-[background-color,color] duration-150 ease-out hover:bg-[var(--sidebar-hover)] hover:text-[var(--deck-ink)] focus-visible:bg-[var(--sidebar-hover)] focus-visible:text-[var(--deck-ink)] motion-reduce:transition-none"
                onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
                aria-label={t("app.shell.collapseSidebar")}
                aria-pressed={sidebarCollapsed}
                aria-controls="app-sidebar-nav"
                title={t("app.shell.collapseSidebar")}
              >
                <ChevronLeft size={16} aria-hidden />
              </button>
            </div>

            <nav
              id="app-sidebar-nav"
              className="sv-sidebar__nav min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-2 [scrollbar-width:thin]"
              aria-label={t("app.shell.primaryNavigation")}
            >
              {selectedSection ? (
                <div className="sv-nav-section__items flex flex-col gap-0.5">
                  {(() => {
                    const groupedIds = new Set(selectedSection.groups?.flatMap((g) => g.itemIds) ?? []);
                    const ungrouped = selectedSection.items.filter((item) => !groupedIds.has(item.id));
                    const renderNavItem = (item: VisibleNavItem) => {
                      const Icon = item.icon;
                      const active = isActive(item);
                      return (
                        <Link
                          key={`${item.id}-${item.to}`}
                          href={item.to ?? "/"}
                          onClick={() => {
                            if (item.id) recordVisit(item.id);
                          }}
                          className={cn(
                            "sv-nav-link flex min-h-9 items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 text-[13px] font-medium text-[var(--deck-muted)] no-underline outline-none transition-[background-color,color] duration-150 ease-out hover:bg-[var(--sidebar-hover)] hover:text-[var(--deck-ink)] focus-visible:bg-[var(--sidebar-hover)] focus-visible:text-[var(--deck-ink)] focus-visible:ring-2 focus-visible:ring-[var(--ring)] motion-reduce:transition-none",
                            item.prominent && !active && "bg-[var(--sidebar-hover)]/40 font-semibold text-[var(--deck-ink)]",
                            active &&
                              "sv-nav-link--active bg-[var(--sv-nav-active-bg)] font-semibold text-[var(--sv-nav-active-fg)] shadow-[inset_2px_0_0 var(--primary)] hover:bg-[var(--sv-nav-active-bg)] hover:text-[var(--sv-nav-active-fg)]",
                          )}
                          data-active={active ? "true" : undefined}
                          aria-current={active ? "page" : undefined}
                          data-nav-entry={item.id}
                          data-testid={item.id === "themeAppearance" ? "theme-nav-entry" : undefined}
                        >
                          <Icon size={16} aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          {navBadges[item.id] ? (
                            <span className="sv-nav-badge">{navBadges[item.id]}</span>
                          ) : null}
                        </Link>
                      );
                    };

                    return (
                      <>
                        {ungrouped.map(renderNavItem)}
                        {selectedSection.groups?.map((group) => {
                          const groupItems = group.itemIds
                            .map((id) => selectedSection.items.find((item) => item.id === id))
                            .filter((item): item is VisibleNavItem => Boolean(item));
                          if (groupItems.length === 0) return null;
                          const hasActive = groupItems.some((item) => isActive(item));
                          const collapsed = collapsedGroups.has(group.id) && !hasActive;
                          return (
                            <div key={group.id} className="mt-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedGroups((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(group.id)) next.delete(group.id);
                                    else next.add(group.id);
                                    return next;
                                  })
                                }
                                className="flex w-full items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--deck-muted)] outline-none transition-colors hover:text-[var(--deck-ink)] focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                                aria-expanded={!collapsed}
                              >
                                <span className="min-w-0 flex-1 truncate text-left">{group.label}</span>
                                <ChevronDown
                                  size={12}
                                  aria-hidden
                                  className={cn("shrink-0 transition-transform", collapsed && "-rotate-90")}
                                />
                              </button>
                              {!collapsed ? (
                                <div className="mt-0.5 flex flex-col gap-0.5">{groupItems.map(renderNavItem)}</div>
                              ) : null}
                            </div>
                          );
                        })}
                      </>
                    );
                  })()}
                </div>
              ) : null}
            </nav>
          </div>
        </aside>
      ) : null}

      <div className="sv-workspace">
        <header className={cn("sv-topbar", terminalMode && "sv-topbar--terminal")}>
          <div className="sv-topbar__start">
            {!terminalMode ? (
              <button
                type="button"
                data-mobile-nav-toggle
                className="sv-icon-button sv-mobile-nav-toggle"
                onClick={() => setMobileOpen(true)}
                aria-label={t("app.shell.openNavigation")}
                title={t("app.shell.openNavigation")}
                aria-expanded={mobileOpen}
                aria-controls="mobile-sidebar"
              >
                <Menu size={19} aria-hidden />
              </button>
            ) : null}
            <nav aria-label={t("app.shell.breadcrumb")} className="sv-breadcrumb hidden min-w-0 items-center gap-1.5 lg:flex">
              {breadcrumb.slice(-2).map((crumb, index, entries) => {
                const last = index === entries.length - 1;
                const label = crumb.label ?? (crumb.labelKey ? t(crumb.labelKey) : "");
                return (
                  <span key={`${label}-${index}`} className="flex min-w-0 items-center gap-1.5">
                    {index > 0 ? <ChevronRight size={12} aria-hidden className="opacity-60" /> : null}
                    {crumb.href && !last ? (
                      <Link href={crumb.href} className="truncate text-muted hover:text-foreground">
                        {label}
                      </Link>
                    ) : (
                      <span className={cn("truncate", last && "font-semibold text-foreground")} aria-current={last ? "page" : undefined}>
                        {label}
                      </span>
                    )}
                  </span>
                );
              })}
            </nav>
            <span className="truncate text-sm font-semibold text-foreground lg:hidden">{currentLabel}</span>
          </div>

          <div className="sv-topbar__end">
            <WorkspaceSwitcher />
            {!terminalMode && canAccessPlatform ? (
              <Link
                href="/platform"
                className="deck-command__meta inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--app-chrome-line)] px-2 py-1.5 text-xs font-semibold outline-none transition-colors hover:bg-[var(--app-chrome-hover)] focus-visible:ring-2 focus-visible:ring-[var(--app-chrome-accent)]"
                aria-label="Open platform administration"
                title="Platform administration"
              >
                <ShieldCheck size={14} aria-hidden />
                <span className="hidden sm:inline">Platform</span>
              </Link>
            ) : null}
            {!terminalMode && isTenantAdmin ? (
              <Link
                href="/tenant"
                className="deck-command__meta inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--app-chrome-line)] px-2 py-1.5 text-xs font-semibold outline-none transition-colors hover:bg-[var(--app-chrome-hover)] focus-visible:ring-2 focus-visible:ring-[var(--app-chrome-accent)]"
                aria-label="Open restaurant administration"
                title="Restaurant administration"
              >
                <Building2 size={14} aria-hidden />
                <span className="hidden sm:inline">Restaurant</span>
              </Link>
            ) : null}
            {!terminalMode ? (
              <>
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="sv-search-button"
                  aria-label={t("common.actions.search")}
                  title={`${t("common.actions.search")} · ${shortcutHint}`}
                >
                  <Search size={15} aria-hidden />
                  <span className="hidden truncate xl:inline">{t("common.actions.search")}</span>
                  <kbd className="sv-kbd hidden xl:inline-flex">{shortcutHint}</kbd>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickOpen(true)}
                  className="sv-icon-button hidden sm:grid"
                  aria-label={t("app.shell.quickActions")}
                  title={t("app.shell.quickActions")}
                >
                  <Zap size={17} aria-hidden />
                </button>
                <span
                  className="sv-sync-status hidden sm:inline-flex"
                  data-connectivity={online ? "online" : "offline"}
                  title={online ? t("app.shell.tagline") : t("app.shell.offline")}
                >
                  <span className="size-1.5 rounded-full bg-current" aria-hidden />
                  <span className="hidden truncate xl:inline">
                    {online ? t("app.shell.tagline") : t("app.shell.offline")}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(true)}
                  className="sv-icon-button relative"
                  aria-label={t("app.shell.notifications")}
                  title={t("app.shell.notifications")}
                >
                  <Bell size={17} aria-hidden />
                  {notificationCount > 0 ? <span className="sv-notification-dot" /> : null}
                </button>
                <div className="hidden sm:block">
                  <ThemeSwitcher iconOnly />
                </div>
                <div className="hidden sm:block">
                  <LocaleSwitcher iconOnly />
                </div>
              </>
            ) : (
              <span className="sv-sync-status" data-connectivity={hardware.printer === "online" ? "online" : "offline"} title={hardware.message}>
                <span className="size-1.5 rounded-full bg-current" aria-hidden />
                <span className="truncate">{t("hardware.printer")}</span>
              </span>
            )}
            <Dropdown placement="bottom-end">
              <DropdownTrigger
                aria-label={user?.name ?? t("app.name")}
                className="sv-avatar-button"
              >
                {(user?.name ?? "?").slice(0, 1).toUpperCase()}
              </DropdownTrigger>
              <DropdownContent label={user?.name ?? t("app.name")} className="w-56">
                <div className="border-b border-line px-2 pb-2">
                  <p className="truncate text-sm font-semibold">{user?.name}</p>
                  <p className="truncate text-xs text-muted">{user?.email}</p>
                </div>
                {!terminalMode ? (
                  <>
                    <div className="mt-2 flex items-center gap-2 sm:hidden">
                      <ThemeToggle />
                      <span className="text-xs font-medium text-muted">{t("appearance.label")}</span>
                    </div>
                    <div className="mt-2 sm:hidden">
                      <DropdownSeparator />
                    </div>
                    <div className="mt-2 flex gap-2 xl:hidden">
                      <LocaleSwitcher className="w-full text-xs" />
                      <ThemeSwitcher className="w-full text-xs" />
                    </div>
                    <div className="mt-2 xl:hidden">
                      <DropdownSeparator />
                    </div>
                  </>
                ) : null}
                <DropdownItem variant="danger" icon={<LogOut size={14} aria-hidden />} onSelect={handleLogout}>
                  {t("auth.signOut")}
                </DropdownItem>
              </DropdownContent>
            </Dropdown>
          </div>
        </header>

        <main id="main-content" className="deck-main">
          <PageFrame fullBleed={terminalMode || pathname === "/pos" || pathname.startsWith("/pos/")}>
            {children}
          </PageFrame>
        </main>
      </div>

      {!terminalMode && mobileMode === "bottom" ? (
        <nav
          aria-label={t("app.shell.mobileNavigation")}
          className="sv-mobile-nav fixed inset-x-0 bottom-0 z-30 border-t border-[color:var(--deck-line)] bg-[var(--deck-surface)] pb-[env(safe-area-inset-bottom)] md:hidden"
          style={{ gridTemplateColumns: `repeat(${mobileEntries.length + 1}, minmax(0, 1fr))` }}
        >
          {mobileEntries.map((entry) => {
            const Icon = entry.icon;
            const active = isActive(entry);
            return (
              <Link
                key={entry.id}
                href={entry.to ?? "/"}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className="sv-mobile-nav__item"
                data-active={active ? "true" : undefined}
              >
                <Icon size={18} aria-hidden />
                <span className="sv-mobile-nav__label">{entry.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="sv-mobile-nav__item"
            aria-label={t("app.shell.more")}
          >
            <Menu size={18} aria-hidden />
            <span className="sv-mobile-nav__label">{t("app.shell.more")}</span>
          </button>
        </nav>
      ) : null}

      {!terminalMode ? (
        <>
          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent
          closeLabel={t("common.actions.close")}
          className="deck-sheet sv-mobile-sidebar p-0 sm:max-w-md"
          id="mobile-sidebar"
          data-testid="mobile-nav-drawer"
        >
          <DialogHeader>
            <DialogTitle className="text-base">{t("app.shell.primaryNavigation")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pb-4">
            {visibleSections.map((section) => {
              const groupedIds = new Set(section.groups?.flatMap((g) => g.itemIds) ?? []);
              const ungrouped = section.items.filter((item) => !groupedIds.has(item.id));
              return (
                <section key={section.id}>
                  <p className="px-2 text-[13px] font-medium text-muted">{section.label}</p>
                  <div className="mt-1 space-y-0.5">
                    {ungrouped.map(renderDrawerItem)}
                    {section.groups?.map((group) => {
                      const groupItems = group.itemIds
                        .map((id) => section.items.find((item) => item.id === id))
                        .filter((item): item is VisibleNavItem => Boolean(item));
                      if (groupItems.length === 0) return null;
                      return (
                        <div key={group.id} className="mt-2">
                          <p className="px-2 pb-1 text-[12px] font-semibold text-muted">{group.label}</p>
                          <div className="space-y-0.5">{groupItems.map(renderDrawerItem)}</div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {visibleSections.length === 0 ? (
              <p className="px-2 py-4 text-sm text-muted">{t("app.shell.noMatchingScreens")}</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <NavSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        sections={visibleSections}
        can={can}
        onOpenNotifications={() => {
          setSearchOpen(false);
          setNotificationsOpen(true);
        }}
      />

      <NotificationCenterDialog open={notificationsOpen} onOpenChange={setNotificationsOpen} can={can} />

      <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
        <DialogContent closeLabel={t("common.actions.close")} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Command size={16} aria-hidden />
              {t("app.shell.quickActions")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            {quickEntries.map((entry) => {
              const Icon = entry.icon;
              return (
                <Link
                  key={entry.id}
                  href={entry.to ?? "/"}
                  onClick={() => setQuickOpen(false)}
                  className="flex min-w-0 items-center gap-2 rounded-[3px] border border-line px-3 py-3 text-sm font-medium transition-colors hover:bg-surface"
                >
                  <Icon size={16} className="shrink-0 text-primary" aria-hidden />
                  <span className="truncate">{entry.label}</span>
                </Link>
              );
            })}
            {quickEntries.length === 0 ? (
              <p className="col-span-full py-4 text-center text-sm text-muted">
                {t("app.shell.noMatchingScreens")}
              </p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
        </>
      ) : null}
    </div>
  );
}
