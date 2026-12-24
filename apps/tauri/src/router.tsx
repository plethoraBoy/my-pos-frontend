import React from "react";
import AppGroupLayout from "../../web/src/app/[locale]/(app)/layout";
import AdminLayout from "../../web/src/app/[locale]/(app)/admin/layout";
import { EnterpriseWorkspace } from "./pages/EnterpriseWorkspace";
import { CloudSyncCenter } from "./pages/CloudSyncCenter";
import { usePathname } from "./shims/navigation";
import { routePath, routeRegex as toRegex } from "./routes";

type Page = React.ComponentType<Record<string, unknown>>;

const modules = import.meta.glob<{ default: Page }>("../../web/src/app/[locale]/**/page.tsx", { eager: true });

interface Route {
  pattern: RegExp;
  component: Page;
  appShell: boolean;
  adminShell: boolean;
}

const routes: Route[] = Object.entries(modules)
  .map(([file, module]) => {
    const path = routePath(file);
    if (!path || !module.default) return null;
    return {
      pattern: toRegex(path),
      component: module.default,
      appShell: path !== "/login",
      adminShell: path.startsWith("/admin"),
    };
  })
  .filter((route): route is Route => Boolean(route))
  .sort((a, b) => b.pattern.source.length - a.pattern.source.length);

function NotFound() {
  return (
    <main className="app-shell flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <a className="btn-primary rounded-md px-4 py-2 text-sm" href="/">
        Go to dashboard
      </a>
    </main>
  );
}

export function AppRouter() {
  const pathname = usePathname();
  if (pathname === "/cloud-sync") {
    return <CloudSyncCenter />;
  }
  const enterprise = pathname.match(/^\/enterprise\/([^/]+)$/);
  if (enterprise) {
    return (
      <AppGroupLayout>
        <EnterpriseWorkspace descriptorKey={enterprise[1]} />
      </AppGroupLayout>
    );
  }
  const route = routes.find((candidate) => candidate.pattern.test(pathname));
  if (!route) return <NotFound />;
  const page = React.createElement(route.component, {});
  const content = route.adminShell ? <AdminLayout>{page}</AdminLayout> : page;
  return route.appShell ? <AppGroupLayout>{content}</AppGroupLayout> : content;
}
