"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Numpad,
  Skeleton,
  Spinner,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@restaurant-pos/ui";
import { PageHeader } from "@/components/layout/PagePrimitives";

/** Live, responsive component catalog — the Storybook equivalent for this repo. */
export default function ComponentCatalogPage() {
  const t = useTranslations();
  const [tab, setTab] = useState("one");
  const [tender, setTender] = useState("");

  const title = (key: string, fallback: string) => t(key, { defaultValue: fallback });

  const section = (name: string, children: React.ReactNode, key: string) => (
    <Card key={key} className="min-w-0">
      <CardHeader>
        <CardTitle>{name}</CardTitle>
        <CardDescription>{title("components.hint", "Resize the window to verify every state")}</CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-wrap items-center gap-2">{children}</CardContent>
    </Card>
  );

  return (
    <div className="deck-wrap space-y-5">
      <PageHeader
        eyebrow={title("components.eyebrow", "Design system")}
        title={title("components.title", "Component catalog")}
        subtitle={title("components.subtitle", "Every primitive at phone, tablet and desktop widths")}
        actions={<Badge tone="success">{title("components.live", "Live")}</Badge>}
      />

      <div className="sv-bento">
        <div className="sv-span-6">
          {section(title("components.buttons", "Buttons"), (
            <>
              <Button>{title("components.primary", "Primary")}</Button>
              <Button variant="secondary">{title("components.secondary", "Secondary")}</Button>
              <Button variant="outline">{title("components.outline", "Outline")}</Button>
              <Button variant="ghost">{title("components.ghost", "Ghost")}</Button>
              <Button variant="danger">{title("components.danger", "Danger")}</Button>
              <Button disabled>{title("components.disabled", "Disabled")}</Button>
              <Button className="max-w-full truncate">
                {title("components.longLabel", "A very long button label that must never widen its container")}
              </Button>
            </>
          ), "buttons")}
        </div>

        <div className="sv-span-6">
          {section(title("components.badges", "Badges & status"), (
            <>
              <Badge>{title("components.neutral", "Neutral")}</Badge>
              <Badge tone="success">{title("components.success", "Success")}</Badge>
              <Badge tone="warning">{title("components.warning", "Warning")}</Badge>
              <Badge tone="danger">{title("components.danger", "Danger")}</Badge>
              <Badge tone="info">{title("components.info", "Info")}</Badge>
              <Spinner />
            </>
          ), "badges")}
        </div>

        <div className="sv-span-6">
          {section(title("components.fields", "Inputs & selects"), (
            <>
              <Input placeholder={title("components.email", "Email address")} aria-label="Email address" />
              <Input placeholder={title("components.longValue", "A long placeholder that wraps on narrow screens")} aria-label="Long field" />
              <select className="control-input" aria-label={title("components.select", "Select")}>
                <option>{title("components.option", "Option")}</option>
                <option>{title("components.longOption", "A considerably longer option label")}</option>
              </select>
            </>
          ), "fields")}
        </div>

        <div className="sv-span-6">
          {section(title("components.tabs", "Tabs"), (
            <Tabs value={tab} onValueChange={setTab} variant="secondary" align="start" className="w-full min-w-0">
              <TabsList label={title("components.tabs", "Tabs")} className="max-w-full overflow-x-auto">
                <TabsTrigger value="one">{title("components.tabOne", "Overview")}</TabsTrigger>
                <TabsTrigger value="two">{title("components.tabTwo", "Orders and payments")}</TabsTrigger>
                <TabsTrigger value="three">{title("components.tabThree", "Kitchen")}</TabsTrigger>
                <TabsTrigger value="four">{title("components.tabFour", "Inventory")}</TabsTrigger>
              </TabsList>
            </Tabs>
          ), "tabs")}
        </div>

        <div className="sv-span-6">
          {section(title("components.feedback", "Feedback"), (
            <>
              <Alert tone="info" title={title("components.infoAlert", "Informational alert")} />
              <EmptyState compact title={title("components.empty", "Nothing here yet")} description={title("components.emptyHint", "Add a record to get started")} />
            </>
          ), "feedback")}
        </div>

        <div className="sv-span-6">
          {section(title("components.loading", "Skeletons"), (
            <>
              <Skeleton className="h-6 w-full max-w-48" />
              <Skeleton className="h-6 w-full max-w-32" />
              <Skeleton className="h-6 w-full max-w-24" />
            </>
          ), "loading")}
        </div>

        <div className="sv-span-12">
          {section(title("components.numpad", "Numpad"), (
            <Numpad
              value={tender}
              onChange={setTender}
              label={title("components.tender", "Amount")}
              className="w-full max-w-sm"
              quickValues={[
                { label: title("components.exact", "Exact"), value: "100" },
                { label: "₹200", value: "200" },
                { label: "₹500", value: "500" },
              ]}
            />
          ), "numpad")}
        </div>

        <div className="sv-span-12">
          {section(title("components.card", "Card with a long title and actions"), (
            <CardFooter className="flex w-full min-w-0 flex-wrap gap-2">
              <Button>{title("components.save", "Save changes")}</Button>
              <Button variant="secondary">{title("components.cancel", "Cancel")}</Button>
            </CardFooter>
          ), "card")}
        </div>
      </div>
    </div>
  );
}
