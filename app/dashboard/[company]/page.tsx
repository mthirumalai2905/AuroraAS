import type { Metadata } from "next";
import { redirect } from "next/navigation";

type Props = {
  params: Promise<{ company: string }>;
  searchParams: Promise<{ holder?: string | string[] }>;
};

export const metadata: Metadata = { title: "Stakeholder dashboard" };

export default async function CompanyDashboardPage({ params, searchParams }: Props) {
  await params;
  const { holder } = await searchParams;
  const holderId = typeof holder === "string" && holder ? holder : null;
  redirect(holderId ? `/dashboard?holder=${encodeURIComponent(holderId)}` : "/dashboard");
}
