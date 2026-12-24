import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/PagePrimitives";

interface AdvancedPageHeaderProps {
  title: string;
  subtitle: string;
  actions?: ReactNode;
}

export default function AdvancedPageHeader({ title, subtitle, actions }: AdvancedPageHeaderProps) {
  return (
    <PageHeader
      title={title}
      subtitle={subtitle}
      actions={actions ? <div className="toolbar">{actions}</div> : undefined}
    />
  );
}
