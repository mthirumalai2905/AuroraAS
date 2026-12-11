import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { requireDashboardUser } from "@/lib/dashboard-user";
import { loadEvents, loadRegister } from "@/lib/data/register-db";
import { AURORA_REGISTER_ID, getRegisterInfo } from "@/lib/data/registers";

type Props = {
  params: Promise<{ company: string }>;
  searchParams: Promise<{ holder?: string | string[] }>;
};

export const metadata: Metadata = { title: "Shareholders book" };

export default async function CompanyDashboardPage({ params, searchParams }: Props) {
  const user = await requireDashboardUser();
  const { company } = await params;
  const info = getRegisterInfo(company);
  if (!info) redirect("/dashboard");
  if (info.id === AURORA_REGISTER_ID) {
    const { holder } = await searchParams;
    const holderId = typeof holder === "string" && holder ? holder : null;
    redirect(holderId ? `/dashboard?holder=${encodeURIComponent(holderId)}` : "/dashboard");
  }
  const { holder } = await searchParams;
  const holderId = typeof holder === "string" && holder ? holder : null;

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
