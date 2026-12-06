"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { forgotPasswordSchema } from "@/lib/validators/auth";
import { forgotPasswordAction } from "@/server/actions/auth";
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

type FormValues = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const [submittedMessage, setSubmittedMessage] = React.useState<string | null>(
    null
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  const onSubmit = async (values: FormValues) => {
    const res = await forgotPasswordAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setSubmittedMessage(res.data.message);
  };

  return (
    <Card className="shadow-xs">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-lg font-semibold">Reset password</CardTitle>
        <CardDescription className="text-[13px]">
          Enter your account email to request a single-use password reset link.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {submittedMessage ? (
          <div className="rounded-md border border-border bg-muted/50 p-3.5 text-[13px] text-foreground">
            {submittedMessage}
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <FormField
              label="Email address"
              htmlFor="forgot-email"
              required
              error={errors.email?.message}
            >
              <Input
                id="forgot-email"
                type="email"
                placeholder="you@company.com"
                {...register("email")}
              />
            </FormField>
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : null}
              Request reset link
            </Button>
          </form>
        )}
        <div className="pt-1 text-center">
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
