import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LandingPage } from "@/components/LandingPage";
import { SESSION_COOKIE_NAME, validateSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const session = await validateSession(token).catch(() => null);
    const role = session?.valid ? session.account?.role : undefined;
    if (role === "super_admin" || role === "ops_admin") {
      redirect("/admin");
    }
  }

  return <LandingPage />;
}
