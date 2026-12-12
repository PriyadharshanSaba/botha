/** "₹1,234" — whole rupees, with a true minus sign. */
export function rupees(paise: number): string {
  return format(paise, 0);
}

/** "₹1,234.50" — to the paisa, for line items that must add up. */
export function rupeesExact(paise: number): string {
  return format(paise, 2);
}

export function signedRupees(paise: number): string {
  return paise > 0 ? "+" + rupees(paise) : rupees(paise);
}

function format(paise: number, digits: number): string {
  const sign = paise < 0 ? "−" : "";
  const amount = (Math.abs(paise) / 100).toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${sign}₹${amount}`;
}
