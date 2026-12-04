import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { requireDashboardUser } from "@/lib/dashboard-user";
import { loadEvents, loadRegister } from "@/lib/data/register-db";
import { AURORA_REGISTER_ID, getRegisterInfo } from "@/lib/data/registers";

type Props = {
  params: Promise<{ company: string }>;
  searchParams: Promise<{ holder?: string | string[] }>;
};

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { company } = await params;
  const info = getRegisterInfo(company);
  return { title: info ? `${info.name} · Shareholder register` : "Shareholder register" };
}

export default async function CompanyDashboardPage({ params, searchParams }: Props) {
  const { company } = await params;
  const { holder } = await searchParams;
  const holderId = typeof holder === "string" && holder ? holder : null;
  if (company === AURORA_REGISTER_ID) {
    redirect(holderId ? `/dashboard?holder=${encodeURIComponent(holderId)}` : "/dashboard");
  }
  const info = getRegisterInfo(company);
  if (!info) notFound();

  const user = await requireDashboardUser();

  return (
    <Dashboard
      key={`${info.id}:${holderId ?? ""}`}
      user={user}
      registerInfo={info}
      capTable={await loadRegister(info.id)}
      events={await loadEvents(info.id)}
      focusHolderId={holderId}
    />
  );
}
