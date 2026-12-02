import { query } from "@/lib/db";
import {
  BIRTHDAY_VOUCHER,
  calculateBirthdayVoucherDiscount,
  isBirthdayVoucherExpired,
  type UserVoucherStatus,
} from "@/lib/vouchers";

export async function getBirthdayVoucherStatus(
  userId: string
): Promise<UserVoucherStatus> {
  const expired = isBirthdayVoucherExpired();
  const rows = await query<{ order_id: string }>(
    `SELECT order_id FROM orders
     WHERE user_id = $1 AND voucher_code = $2 AND status <> 'DIBATALKAN'
     LIMIT 1`,
    [userId, BIRTHDAY_VOUCHER.code]
  );
  const used = rows.length > 0;

  return {
    ...BIRTHDAY_VOUCHER,
    available: !expired && !used,
    used,
    expired,
  };
}

export async function validateVoucherForCheckout(
  userId: string,
  voucherCode: string | null | undefined,
  productPrice?: number,
  excludeOrderId?: string | null
): Promise<{ voucherCode: string | null; voucherDiscount: number }> {
  const normalized = typeof voucherCode === "string" ? voucherCode.trim() : "";
  if (!normalized) {
    return { voucherCode: null, voucherDiscount: 0 };
  }
  if (normalized !== BIRTHDAY_VOUCHER.code) {
    throw new Error("Voucher tidak ditemukan.");
  }
  if (isBirthdayVoucherExpired()) {
    throw new Error("Voucher Ultah TryPedia sudah berakhir.");
  }
  const rows = excludeOrderId
    ? await query<{ order_id: string }>(
        `SELECT order_id FROM orders
         WHERE user_id = $1 AND voucher_code = $2 AND status <> 'DIBATALKAN' AND order_id <> $3
         LIMIT 1`,
        [userId, BIRTHDAY_VOUCHER.code, excludeOrderId]
      )
    : await query<{ order_id: string }>(
        `SELECT order_id FROM orders
         WHERE user_id = $1 AND voucher_code = $2 AND status <> 'DIBATALKAN'
         LIMIT 1`,
        [userId, BIRTHDAY_VOUCHER.code]
      );
  if (rows.length > 0) {
    throw new Error("Voucher Ultah TryPedia sudah pernah digunakan.");
  }
  const discount =
    typeof productPrice === "number"
      ? calculateBirthdayVoucherDiscount(productPrice)
      : 0;
  return { voucherCode: BIRTHDAY_VOUCHER.code, voucherDiscount: discount };
}
