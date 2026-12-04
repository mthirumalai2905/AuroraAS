import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { requireDashboardUser } from "@/lib/dashboard-user";
import { resolveSampleBook, sampleCapTable } from "@/lib/data/resolve-sample-book";
import { AURORA_REGISTER_ID } from "@/lib/data/registers";

type Props = {
  params: Promise<{ company: string }>;
  searchParams: Promise<{ holder?: string | string[] }>;
};

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { company } = await params;
  const info = await resolveSampleBook(company);
  return { title: info ? `${info.name} · Shareholder register` : "Shareholder register" };
}

export default async function CompanyDashboardPage({ params, searchParams }: Props) {
  const { company } = await params;
  const { holder } = await searchParams;
  const holderId = typeof holder === "string" && holder ? holder : null;
  if (company === AURORA_REGISTER_ID) {
    redirect(holderId ? `/dashboard?holder=${encodeURIComponent(holderId)}` : "/dashboard");
  }

  const info = await resolveSampleBook(company);
  if (!info) notFound();

  const user = await requireDashboardUser();

  return (
    <Dashboard
      key={`${info.id}:${holderId ?? ""}`}
      user={user}
      registerInfo={info}
      capTable={sampleCapTable(info)}
      events={[]}
      focusHolderId={holderId}
      displayOnly
    />
  );
}
