import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/context";
import { getDefaultLandingRoute } from "@/server/rbac/permissions";
import { LoginForm } from "./login-form";

export const metadata = {
  title: "Sign In",
};

export default async function LoginPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [ctx, searchParams] = await Promise.all([
    getSession(),
    props.searchParams,
  ]);
  if (ctx) {
    redirect(getDefaultLandingRoute(ctx.role));
  }

  return (
    <LoginForm
      isDev={process.env.NODE_ENV !== "production"}
      registered={searchParams.registered === "1"}
    />
  );
}
