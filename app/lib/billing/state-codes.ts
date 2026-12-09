/**
 * India GST state codes — 2-digit codes per CGST/SGST Act.
 * Mapping covers all 28 states + 8 union territories.
 */

export const GST_STATE_CODES: Record<string, string> = {
  "Jammu and Kashmir": "01",
  "Himachal Pradesh": "02",
  "Punjab": "03",
  "Chandigarh": "04",
  "Uttarakhand": "05",
  "Haryana": "06",
  "Delhi": "07",
  "Rajasthan": "08",
  "Uttar Pradesh": "09",
  "Bihar": "10",
  "Sikkim": "11",
  "Arunachal Pradesh": "12",
  "Nagaland": "13",
  "Manipur": "14",
  "Mizoram": "15",
  "Tripura": "16",
  "Meghalaya": "17",
  "Assam": "18",
  "West Bengal": "19",
  "Jharkhand": "20",
  "Odisha": "21",
  "Chhattisgarh": "22",
  "Madhya Pradesh": "23",
  "Gujarat": "24",
  "Dadra and Nagar Haveli and Daman and Diu": "26",
  "Maharashtra": "27",
  "Karnataka": "29",
  "Goa": "30",
  "Lakshadweep": "31",
  "Kerala": "32",
  "Tamil Nadu": "33",
  "Puducherry": "34",
  "Andaman and Nicobar Islands": "35",
  "Telangana": "36",
  "Andhra Pradesh": "37",
  "Ladakh": "38",
};

/**
 * Returns 2-digit GST state code for a state name, or null if unknown.
 * Exact match first, then case-insensitive ("karnataka" → "29").
 */
export function getStateCode(stateName: string | null | undefined): string | null {
  if (!stateName) return null;
  const name = stateName.trim();
  const exact = GST_STATE_CODES[name];
  if (exact) return exact;
  const lower = name.toLowerCase();
  const match = Object.entries(GST_STATE_CODES).find(([n]) => n.toLowerCase() === lower);
  return match ? match[1] : null;
}
