import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/context";
import { getDefaultLandingRoute } from "@/server/rbac/permissions";
import { SignupForm } from "./signup-form";

export const metadata = {
  title: "Create Account",
};

export default async function SignupPage() {
  const ctx = await getSession();
  if (ctx) {
    redirect(getDefaultLandingRoute(ctx.role));
  }

  return <SignupForm />;
}
