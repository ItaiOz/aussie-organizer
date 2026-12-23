// Payments for a centre booking; each one is attached to a Booking
export const BOOKINGS_CATEGORY = "Centre bookings";

export const EXPENSE_CATEGORIES = [
  "Centre bookings",
  "Stock",
  "Storage",
  "Equipment & displays",
  "Accommodation",
  "Salaries",
  "Car rental",
  "Petrol",
  "Other",
] as const;

export const EXPENSE_PAID_BY = ["Eitan", "Moshe", "Moshe and Eitan", "Account", "Cash"] as const;
