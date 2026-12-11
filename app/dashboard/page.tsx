import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { requireDashboardUser } from "@/lib/dashboard-user";
import { loadEvents, loadRegister } from "@/lib/data/register-db";
import { AURORA_REGISTER_ID, getRegisterInfo } from "@/lib/data/registers";

export const metadata: Metadata = { title: "Aurora Equity shareholders book" };

type Props = { searchParams: Promise<{ holder?: string | string[] }> };

export default async function DashboardPage({ searchParams }: Props) {
  const user = await requireDashboardUser();
  const info = getRegisterInfo(AURORA_REGISTER_ID)!;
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
