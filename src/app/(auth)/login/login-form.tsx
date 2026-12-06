"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { loginSchema } from "@/lib/validators/auth";
import { loginAction } from "@/server/actions/auth";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/app/form-field";
import type { z } from "zod";

type LoginFormValues = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  {
    label: "Company Admin — SwiftRoute (NPR)",
    email: "admin@swiftroute.demo",
    role: "COMPANY_ADMIN",
  },
  {
    label: "Branch Manager — KTM Hub",
    email: "manager@swiftroute.demo",
    role: "BRANCH_MANAGER",
  },
  {
    label: "Booking Staff — KTM Hub",
    email: "booking@swiftroute.demo",
    role: "BOOKING_STAFF",
  },
  {
    label: "Dispatch Staff — KTM Hub",
    email: "dispatch@swiftroute.demo",
    role: "DISPATCH_STAFF",
  },
  {
    label: "Delivery Agent — Mobile View",
    email: "agent1@swiftroute.demo",
    role: "DELIVERY_AGENT",
  },
  {
    label: "Accountant — SwiftRoute",
    email: "accounts@swiftroute.demo",
    role: "ACCOUNTANT",
  },
  {
    label: "Customer Portal — SwiftRoute",
    email: "customer@swiftroute.demo",
    role: "CUSTOMER",
  },
  {
    label: "Company Admin — Northline (AUD)",
    email: "admin@northline.demo",
    role: "COMPANY_ADMIN",
  },
  {
    label: "Platform Super Admin",
    email: "admin@parcelo.app",
    role: "SUPER_ADMIN",
  },
];

export function LoginForm({
  isDev,
  registered,
}: {
  isDev: boolean;
  registered: boolean;
}) {
  const router = useRouter();
  const [showDemo, setShowDemo] = React.useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    const res = await loginAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Signed in successfully");
    router.push(res.data.redirectTo);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {registered ? (
        <div
          role="status"
          className="rounded-lg border border-emerald-600/30 bg-emerald-50 px-3.5 py-3 text-[13px] text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100"
        >
          Your company account has been created. Sign in with your new email and
          password.
        </div>
      ) : null}
      <Card className="shadow-xs">
        <CardHeader className="space-y-1 pb-4">
          <CardTitle className="text-lg font-semibold">
            Sign in to your workspace
          </CardTitle>
          <CardDescription className="text-[13px]">
            Enter your account credentials to manage shipments and operations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <FormField
              label="Email address"
              htmlFor="login-email"
              required
              error={errors.email?.message}
            >
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                {...register("email")}
              />
            </FormField>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="text-[13px] font-medium text-foreground"
                >
                  Password <span className="text-destructive">*</span>
                </label>
                <Link
                  href="/forgot-password"
                  className="text-[12px] font-medium text-[var(--brand-secondary)] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                {...register("password")}
              />
              {errors.password ? (
                <p className="text-[12px] font-medium text-destructive">
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : null}
              {isSubmitting ? "Signing in..." : "Sign in"}
            </Button>
          </form>
          <p className="mt-4 text-center text-[13px] text-muted-foreground">
            New to Parcelo?{" "}
            <Link
              href="/signup"
              className="font-medium text-[var(--brand-secondary)] hover:underline"
            >
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>

      {isDev ? (
        <div className="rounded-lg border border-border bg-card shadow-xs">
          <button
            type="button"
            onClick={() => setShowDemo((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[12px] font-medium text-muted-foreground hover:text-foreground"
          >
            <span>Development demo accounts (Password: Demo@12345)</span>
            {showDemo ? (
              <ChevronUp className="size-4" />
            ) : (
              <ChevronDown className="size-4" />
            )}
          </button>
          {showDemo ? (
            <div className="divide-y divide-border border-t border-border">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setValue("email", acc.email, { shouldValidate: true });
                    setValue("password", "Demo@12345", { shouldValidate: true });
                  }}
                  className="flex w-full items-center justify-between px-4 py-2 text-left text-[12px] transition-colors hover:bg-muted/60"
                >
                  <div>
                    <p className="font-medium text-foreground">{acc.label}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {acc.email}
                    </p>
                  </div>
                  <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    Fill
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
