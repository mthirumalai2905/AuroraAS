import "server-only";
import { redirect } from "next/navigation";
import { currentUser } from "@clerk/nextjs/server";
import { resolveClerkStakeholder, type Stakeholder } from "@/lib/auth";

/** The signed-in Clerk user as a dashboard stakeholder; redirects to sign-in otherwise. */
export async function requireDashboardUser(): Promise<Stakeholder> {
  const clerkUser = await currentUser();
  if (!clerkUser) redirect("/sign-in");

  const primaryEmail =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    "";
  const fullName = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || clerkUser.username;
  return resolveClerkStakeholder({
    email: primaryEmail,
    fullName,
    externalId: clerkUser.externalId,
  });
}
