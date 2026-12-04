"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  MobileAppShell,
  type MobileShellData,
  type MobileTabId,
} from "@/features/mobile-app/components/mobile-app-shell";
import { getTeacherMobileDashboardData } from "@/server/actions/mobile-attendance.actions";

interface MobileAppShellClientProps {
  initialData: MobileShellData;
  initialTab?: MobileTabId;
}

export function MobileAppShellClient({ initialData, initialTab }: MobileAppShellClientProps) {
  const router = useRouter();
  const [data, setData] = useState<MobileShellData>(initialData);

  const handleRefresh = async () => {
    try {
      const refreshed = await getTeacherMobileDashboardData(data.teacher.id);
      if (refreshed && !("error" in refreshed) && refreshed.teacher) {
        setData(refreshed as MobileShellData);
      } else {
        router.refresh();
      }
    } catch {
      router.refresh();
    }
  };

  return (
    <MobileAppShell
      data={data}
      onRefresh={handleRefresh}
      initialTab={initialTab}
    />
  );
}
