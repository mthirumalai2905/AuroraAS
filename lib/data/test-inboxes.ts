/** Test inboxes used on the live register so real shareholders are never mailed. */
export function testInboxList() {
  return (process.env.REGISTER_TEST_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isTestInbox(email: string | null | undefined) {
  const allow = testInboxList();
  if (!allow.length) return false;
  return allow.includes((email ?? "").trim().toLowerCase());
}
