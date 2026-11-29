/**
 * Membership tiers. The columns (profiles.membership, membership_end_date)
 * stay in the database, but membership no longer gates access and is hidden
 * from the UI. A real access model comes later. Admin-only writes are still
 * enforced in SQL (see migration 0006).
 */

/** Ordered low → high. */
export const MEMBERSHIP_TIERS = ["bronze", "silver", "gold", "platinum"] as const;

export type Membership = (typeof MEMBERSHIP_TIERS)[number];

export function isMembership(v: unknown): v is Membership {
  return (
    v === "bronze" || v === "silver" || v === "gold" || v === "platinum"
  );
}

export type MembershipUpdateInput = {
  membership?: string | null;
  membershipEndDate?: string | null;
};

export type MembershipUpdateFields = {
  membership?: Membership | null;
  membership_end_date?: string | null;
};

/**
 * The membership columns a client update may write. A field that is not
 * provided (undefined) is left out, so a save that never mentions membership
 * never wipes the stored values. Returns null when a provided end date is not
 * a valid YYYY-MM-DD.
 */
export function membershipUpdateFields(
  input: MembershipUpdateInput,
): MembershipUpdateFields | null {
  const fields: MembershipUpdateFields = {};

  if (input.membership !== undefined) {
    // Only the four tiers, else null (= no membership).
    fields.membership = isMembership(input.membership) ? input.membership : null;
  }

  if (input.membershipEndDate !== undefined) {
    const raw = (input.membershipEndDate ?? "").trim();
    if (
      raw !== "" &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw)))
    ) {
      return null;
    }
    fields.membership_end_date = raw === "" ? null : raw;
  }

  // Explicitly clearing the tier clears its end date too (no expiry without a tier).
  if (fields.membership === null) fields.membership_end_date = null;

  return fields;
}
