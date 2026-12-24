"use client";

import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/PagePrimitives";

interface BusinessPageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export function BusinessPageHeader({ title, subtitle, actions }: BusinessPageHeaderProps) {
  return <PageHeader title={title} subtitle={subtitle} actions={actions} />;
}
