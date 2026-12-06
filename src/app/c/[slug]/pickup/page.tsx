import { notFound } from "next/navigation";
import { getPublicCompanyBySlug } from "@/server/services/companies";
import { PublicPickupForm } from "./pickup-form";

export const metadata = {
  title: "Request a Pickup",
};

export default async function PublicPickupPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const company = await getPublicCompanyBySlug(slug);
  if (!company) notFound();

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <PublicPickupForm
        companySlug={company.slug}
        companyName={company.name}
        defaultCountry={company.country}
      />
    </div>
  );
}
