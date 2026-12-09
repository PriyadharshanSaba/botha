/**
 * Builds the buyer snapshot frozen into invoices.buyerSnapshot at issue time.
 *
 * Independent of mutable users.billing_info — once written here, never read
 * back to the user record. Future profile edits do not affect issued invoices.
 */

import type { User, BillingInfo, BuyerSnapshot } from "@/app/lib/db/types";
import { getStateCode } from "./state-codes";
import type { NormalisedManualBuyer } from "./manual-invoice";

export function buildBuyerSnapshot(
  user: Pick<User, "firstName" | "lastName" | "email">,
  billing: BillingInfo | null | undefined
): BuyerSnapshot {
  const name = `${user.firstName} ${user.lastName}`.trim();

  if (!billing) {
    return { name, email: user.email };
  }

  return {
    name,
    email: user.email,
    phone: billing.phone || undefined,
    address: billing.addressLine1
      ? {
          line1: billing.addressLine1,
          line2: billing.addressLine2 || undefined,
          city: billing.city,
          state: billing.state,
          pincode: billing.pincode,
          country: "India",
        }
      : undefined,
    gstin: billing.gstin || undefined,
    pan: billing.pan || undefined,
    stateCode: getStateCode(billing.state) || undefined,
  };
}

/**
 * Buyer snapshot for a manual (non-subscriber) invoice. Input must already be
 * validated/normalised by validateManualInvoiceInput().
 *
 * State code: GSTIN's first 2 digits are authoritative (registered location);
 * otherwise derived from the address state name.
 */
export function buildManualBuyerSnapshot(buyer: NormalisedManualBuyer): BuyerSnapshot {
  const stateCode = buyer.gstin
    ? buyer.gstin.slice(0, 2)
    : getStateCode(buyer.address?.state) || undefined;

  return {
    name: buyer.name,
    email: buyer.email,
    address: buyer.address
      ? {
          line1: buyer.address.line1,
          line2: buyer.address.line2,
          city: buyer.address.city,
          state: buyer.address.state,
          pincode: buyer.address.pincode,
          country: buyer.address.country,
        }
      : undefined,
    gstin: buyer.gstin,
    pan: buyer.pan ?? (buyer.gstin ? buyer.gstin.slice(2, 12) : undefined),
    stateCode,
  };
}
