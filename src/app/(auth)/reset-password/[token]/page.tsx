"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { resetPasswordSchema } from "@/lib/validators/auth";
import { resetPasswordAction } from "@/server/actions/auth";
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

type FormValues = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token ?? "";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      token,
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmit = async (values: FormValues) => {
    const res = await resetPasswordAction({ ...values, token });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(res.data.message);
    router.push("/login");
  };

  return (
    <Card className="shadow-xs">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-lg font-semibold">
          Set a new password
        </CardTitle>
        <CardDescription className="text-[13px]">
          Choose a strong password of at least 8 characters.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <input type="hidden" {...register("token")} value={token} />
          <FormField
            label="New password"
            htmlFor="new-pw"
            required
            error={errors.password?.message}
          >
            <Input
              id="new-pw"
              type="password"
              autoComplete="new-password"
              {...register("password")}
            />
          </FormField>
          <FormField
            label="Confirm new password"
            htmlFor="confirm-pw"
            required
            error={errors.confirmPassword?.message}
          >
            <Input
              id="confirm-pw"
              type="password"
              autoComplete="new-password"
              {...register("confirmPassword")}
            />
          </FormField>
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : null}
            Update password
          </Button>
        </form>
        <div className="text-center">
          <Link
            href="/login"
            className="text-[12px] text-muted-foreground hover:text-foreground"
          >
            Back to sign in
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
