"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { companySignupSchema } from "@/lib/validators/auth";
import { registerCompanyAction } from "@/server/actions/auth";
import { COUNTRIES } from "@/lib/constants";
import { FormField } from "@/components/app/form-field";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type SignupFormValues = z.infer<typeof companySignupSchema>;

export function SignupForm() {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(companySignupSchema),
    defaultValues: { country: "NP" },
  });

  const onSubmit = async (values: SignupFormValues) => {
    const result = await registerCompanyAction(values);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    router.push(result.data.redirectTo);
  };

  return (
    <Card className="shadow-xs">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-lg font-semibold">
          Create your company account
        </CardTitle>
        <CardDescription className="text-[13px]">
          Set up your courier workspace and its first Company Admin. You can
          change your regional settings later.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="space-y-4"
          noValidate
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField
              label="Company name"
              htmlFor="signup-company"
              required
              className="sm:col-span-2"
              error={errors.companyName?.message}
            >
              <Input
                id="signup-company"
                autoComplete="organization"
                placeholder="SwiftRoute Couriers"
                {...register("companyName")}
              />
            </FormField>

            <FormField
              label="Your full name"
              htmlFor="signup-name"
              required
              error={errors.adminName?.message}
            >
              <Input
                id="signup-name"
                autoComplete="name"
                placeholder="Aarav Shrestha"
                {...register("adminName")}
              />
            </FormField>

            <FormField
              label="Work email"
              htmlFor="signup-email"
              required
              error={errors.email?.message}
            >
              <Input
                id="signup-email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                {...register("email")}
              />
            </FormField>

            <FormField
              label="Country"
              htmlFor="signup-country"
              required
              error={errors.country?.message}
            >
              <select
                id="signup-country"
                autoComplete="country"
                className="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                {...register("country")}
              >
                {COUNTRIES.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Head office city"
              htmlFor="signup-city"
              required
              error={errors.city?.message}
            >
              <Input
                id="signup-city"
                autoComplete="address-level2"
                placeholder="Kathmandu"
                {...register("city")}
              />
            </FormField>

            <FormField
              label="Head office address"
              htmlFor="signup-address"
              required
              className="sm:col-span-2"
              error={errors.address?.message}
            >
              <Input
                id="signup-address"
                autoComplete="street-address"
                placeholder="Street address"
                {...register("address")}
              />
            </FormField>

            <FormField
              label="Password"
              htmlFor="signup-password"
              required
              error={errors.password?.message}
            >
              <Input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                {...register("password")}
              />
            </FormField>

            <FormField
              label="Confirm password"
              htmlFor="signup-confirm-password"
              required
              error={errors.confirmPassword?.message}
            >
              <Input
                id="signup-confirm-password"
                type="password"
                autoComplete="new-password"
                {...register("confirmPassword")}
              />
            </FormField>
          </div>

          <p className="text-[12px] text-muted-foreground">
            Passwords must be at least 8 characters. Your workspace starts with
            default courier roles, services, and an HQ branch.
          </p>

          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : null}
            {isSubmitting ? "Creating account..." : "Create account"}
          </Button>
        </form>

        <div className="pt-4 text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Back to sign in
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
