import { LoginView } from "@/features/auth/components/login-view";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await auth();
  if (session?.user) {
    if (session.user.role === "TEACHER") {
      redirect("/guru");
    } else if (session.user.role === "SUPERADMIN") {
      redirect("/superadmin");
    } else if (session.user.role === "KEPALA_MADRASAH") {
      redirect("/admin/reports");
    } else {
      redirect("/admin");
    }
  }

  return <LoginView />;
}
