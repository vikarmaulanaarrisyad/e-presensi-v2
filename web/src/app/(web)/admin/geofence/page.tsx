import React from "react";
import { SettingsPageLoader } from "@/features/madrasah/components/settings-page-loader";

export const dynamic = "force-dynamic";

export default async function GeofencePage() {
  return <SettingsPageLoader defaultTab="geofence" />;
}
