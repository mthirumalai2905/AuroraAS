export const WRITE_ALLOWED_EMAILS = ["paal@synx.tools", "thiru@synx.tools"] as const;

export type Stakeholder = {
  id: string;
  name: string;
  entity: string;
  email: string;
  role: string;
  canWrite: boolean;
};

type StakeholderRecord = Omit<Stakeholder, "canWrite">;

export function canWriteDashboard(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (WRITE_ALLOWED_EMAILS as readonly string[]).includes(normalized);
}

// Known stakeholder profiles, matched to Clerk users by email or Clerk externalId.
const stakeholders: StakeholderRecord[] = [
  {
    id: "solberg",
    name: "Ingrid Solberg",
    entity: "Solberg Family Office",
    email: "ingrid@solberg.no",
    role: "Principal",
  },
  {
    id: "pacific-crest",
    name: "Marcus Chen",
    entity: "Pacific Crest Pension Fund",
    email: "marcus.chen@pacificcrest.com",
    role: "Head of Private Markets",
  },
];

function withAccess(record: StakeholderRecord): Stakeholder {
  return { ...record, canWrite: canWriteDashboard(record.email) };
}

export function resolveClerkStakeholder(input: {
  email: string;
  fullName?: string | null;
  externalId?: string | null;
}): Stakeholder {
  const email = input.email.trim().toLowerCase();
  const byEmail = stakeholders.find((s) => s.email.toLowerCase() === email);
  if (byEmail) return withAccess(byEmail);

  const byExternal = input.externalId ? stakeholders.find((s) => s.id === input.externalId) : null;
  if (byExternal) return { ...withAccess(byExternal), email: input.email, canWrite: canWriteDashboard(email) };

  const canWrite = canWriteDashboard(email);
  if (email === "paal@synx.tools") {
    return {
      id: "solberg",
      name: input.fullName?.trim() || "Paal",
      entity: "SEMANTIC AS",
      email: input.email,
      role: "Registrar Admin · Write access",
      canWrite,
    };
  }
  if (email === "thiru@synx.tools") {
    return {
      id: "solberg",
      name: input.fullName?.trim() || "Thiru",
      entity: "Aurora Equity AS",
      email: input.email,
      role: "Registrar Admin · Write access",
      canWrite,
    };
  }

  return {
    id: "solberg",
    name: input.fullName?.trim() || input.email.split("@")[0] || "Stakeholder",
    entity: "Aurora Stakeholder",
    email: input.email,
    role: "Stakeholder · Read-only",
    canWrite,
  };
}
