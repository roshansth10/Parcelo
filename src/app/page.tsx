import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/context";
import { getDefaultLandingRoute } from "@/server/rbac/permissions";

export default async function HomePage() {
  const ctx = await getSession();
  if (ctx) {
    redirect(getDefaultLandingRoute(ctx.role));
  }
  redirect("/login");
}
