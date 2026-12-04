import React from "react";
import { AttendanceReportView } from "@/features/reports/components/attendance-report-view";
import { fetchReportInitialData } from "@/server/actions/report.actions";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ teacherId?: string }>;
}) {
  const [params, session, res] = await Promise.all([
    searchParams,
    auth(),
    fetchReportInitialData(),
  ]);

  const initialData = {
    madrasah: res?.data?.madrasah || {
      id: "default",
      name: "Madrasah",
      nsm: "-",
      address: "-",
    },
    teachers: res?.data?.teachers || [],
    initialTeacherId: params?.teacherId || undefined,
    canManageHolidays: session?.user?.role !== "KEPALA_MADRASAH",
  };

  return <AttendanceReportView initialData={initialData} />;
}
