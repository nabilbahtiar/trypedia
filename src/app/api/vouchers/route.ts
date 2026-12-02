import { NextResponse } from "next/server";
import { getServerSessionUser } from "@/lib/server-auth";
import { getBirthdayVoucherStatus } from "@/lib/vouchers-server";

export async function GET() {
  try {
    const user = await getServerSessionUser();
    if (!user || user.role === "SUPERADMIN") {
      return NextResponse.json({ success: false }, { status: 401 });
    }
    const birthdayVoucher = await getBirthdayVoucherStatus(user.id);
    return NextResponse.json(
      { success: true, vouchers: [birthdayVoucher], birthdayVoucher },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("Failed to fetch vouchers:", err);
    return NextResponse.json(
      { success: false, message: "Gagal memuat voucher." },
      { status: 500 }
    );
  }
}
