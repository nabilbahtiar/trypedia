export const BIRTHDAY_VOUCHER = {
  code: "ULTAH_TRYPEDIA_5",
  title: "Voucher Ultah TryPedia",
  subtitle: "Diskon 5% maks. Rp 20.000",
  percent: 5,
  maxDiscount: 20000,
  expiresAtIso: "2026-12-05T23:59:59+07:00",
  expiresLabel: "Berakhir 5 Desember 2026",
} as const;

export interface UserVoucherStatus {
  code: string;
  title: string;
  subtitle: string;
  percent: number;
  maxDiscount: number;
  expiresAtIso: string;
  expiresLabel: string;
  available: boolean;
  used: boolean;
  expired: boolean;
}

export function isBirthdayVoucherExpired(now: Date = new Date()): boolean {
  return now.getTime() > new Date(BIRTHDAY_VOUCHER.expiresAtIso).getTime();
}

export function calculateBirthdayVoucherDiscount(productPrice: number): number {
  if (!Number.isFinite(productPrice) || productPrice <= 0) return 0;
  return Math.min(
    BIRTHDAY_VOUCHER.maxDiscount,
    Math.round((productPrice * BIRTHDAY_VOUCHER.percent) / 100)
  );
}
