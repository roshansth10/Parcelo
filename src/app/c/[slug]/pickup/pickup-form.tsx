"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { publicPickupSchema } from "@/lib/validators/pickup";
import { submitPublicPickupAction } from "@/server/actions/pickups";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { z } from "zod";

type FormInput = z.input<typeof publicPickupSchema>;
type FormOutput = z.output<typeof publicPickupSchema>;

export function PublicPickupForm({
  companySlug,
  companyName,
  defaultCountry,
}: {
  companySlug: string;
  companyName: string;
  defaultCountry: string;
}) {
  const [confirmedNumber, setConfirmedNumber] = React.useState<string | null>(
    null
  );

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(publicPickupSchema),
    defaultValues: {
      companySlug,
      name: "",
      phone: "",
      email: "",
      pickupAddress: "",
      city: "",
      preferredDate: "",
      timeWindow: "10:00 AM - 2:00 PM",
      parcelDescription: "",
      approxWeight: 1,
      destinationCity: "",
      destinationCountry: defaultCountry,
      notes: "",
      websiteHp: "",
    },
  });

  const onSubmit = async (values: FormOutput) => {
    const res = await submitPublicPickupAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setConfirmedNumber(res.data.requestNumber);
  };

  if (confirmedNumber) {
    return (
      <Card className="shadow-xs">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="size-6" />
          </div>
          <h2 className="text-lg font-bold">Pickup Request Submitted</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Your booking reference with {companyName} is:
          </p>
          <p className="mt-2 rounded-md border border-border bg-muted px-4 py-2 font-mono text-lg font-bold">
            {confirmedNumber}
          </p>
          <p className="mt-3 max-w-md text-xs text-muted-foreground">
            Our dispatch team will review your request and contact you to
            confirm collection.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-5">
            <Link href={`/c/${companySlug}`}>Back to Home</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-xs">
      <CardHeader>
        <CardTitle className="text-lg font-semibold">
          Schedule a Doorstep Pickup
        </CardTitle>
        <CardDescription className="text-xs">
          Provide your collection address and parcel details for {companyName}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <input type="hidden" {...register("companySlug")} value={companySlug} />
          {/* Honeypot */}
          <div className="hidden" aria-hidden="true">
            <input tabIndex={-1} autoComplete="off" {...register("websiteHp")} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Full Name" required error={errors.name?.message}>
              <Input {...register("name")} />
            </FormField>
            <FormField
              label="Phone Number"
              required
              error={errors.phone?.message}
            >
              <Input {...register("phone")} />
            </FormField>
            <FormField label="Email (Optional)" error={errors.email?.message}>
              <Input type="email" {...register("email")} />
            </FormField>
            <FormField label="Pickup City" required error={errors.city?.message}>
              <Input {...register("city")} />
            </FormField>
            <FormField
              label="Pickup Street Address"
              required
              className="sm:col-span-2"
              error={errors.pickupAddress?.message}
            >
              <Input {...register("pickupAddress")} />
            </FormField>
            <FormField label="Preferred Date">
              <Input type="date" {...register("preferredDate")} />
            </FormField>
            <FormField label="Preferred Time Window">
              <Input
                placeholder="e.g. 10:00 AM - 2:00 PM"
                {...register("timeWindow")}
              />
            </FormField>
            <FormField
              label="Destination City"
              required
              error={errors.destinationCity?.message}
            >
              <Input {...register("destinationCity")} />
            </FormField>
            <FormField
              label="Destination Country"
              required
              error={errors.destinationCountry?.message}
            >
              <Select
                value={watch("destinationCountry")}
                onValueChange={(v) => setValue("destinationCountry", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COUNTRIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.name} ({c.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField
              label="Parcel Description"
              required
              error={errors.parcelDescription?.message}
            >
              <Input
                placeholder="Documents, clothing, electronics..."
                {...register("parcelDescription")}
              />
            </FormField>
            <FormField
              label="Approx. Weight (kg)"
              error={errors.approxWeight?.message}
            >
              <Input
                type="number"
                step="0.1"
                min="0.1"
                {...register("approxWeight")}
              />
            </FormField>
            <FormField
              label="Additional Instructions"
              className="sm:col-span-2"
            >
              <Textarea rows={2} {...register("notes")} />
            </FormField>
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : null}
            Submit Pickup Request
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
