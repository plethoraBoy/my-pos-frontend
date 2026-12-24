"use client";

import { useCallback, useMemo } from "react";
import { hasPermission, isSuperAdminRole, permissionsForRole } from "@restaurant-pos/shared";
import { useAuthStore } from "@/store/authStore";

const normalizedRole = (role: string | undefined) =>
  (role ?? "").trim().toLowerCase().replaceAll("_", " ").replaceAll("-", " ");

export function usePermissions() {
  const user = useAuthStore((state) => state.user);
  const storedPermissions = user?.permissions;

  const permissions = useMemo(() => {
    if (storedPermissions) return storedPermissions;
    return permissionsForRole(user?.role ?? "");
  }, [storedPermissions, user?.role]);

  const isSuperAdmin = useMemo(() => isSuperAdminRole(user?.role), [user?.role]);
  const role = normalizedRole(user?.role);
  const isPlatformOwner = isSuperAdmin || role === "platform owner";
  const isPlatformAdmin = isSuperAdmin || isPlatformOwner || role === "platform admin" || role === "platform super admin";
  const isPlatformSupport = role === "platform support admin";
  const canAccessPlatform = isPlatformAdmin || isPlatformSupport;
  // Branch Managers remain branch-scoped operators; the tenant administration
  // workspace is reserved for restaurant owners and tenant/restaurant admins.
  const isTenantAdmin = role === "restaurant owner" || role === "tenant admin"
    || role === "restaurant admin";

  const can = useCallback(
    (permission?: string | null) => {
      if (!permission) return true;
      if (permission === "superadmin") return isSuperAdmin;
      return isSuperAdmin || hasPermission(permissions, permission);
    },
    [permissions, isSuperAdmin],
  );

  return {
    can,
    isSuperAdmin,
    isPlatformAdmin,
    isPlatformOwner,
    isPlatformSupport,
    canAccessPlatform,
    isTenantAdmin,
    permissions,
    user,
  };
}
