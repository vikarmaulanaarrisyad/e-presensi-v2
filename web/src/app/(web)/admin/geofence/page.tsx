import React from "react";
import { SettingsPageLoader } from "@/features/madrasah/components/settings-page-loader";
import { requireAdminOnlyPage } from "@/server/utils/auth-guard";

export const dynamic = "force-dynamic";

export default async function GeofencePage() {
  await requireAdminOnlyPage();
  return <SettingsPageLoader defaultTab="geofence" />;
}
