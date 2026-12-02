import { NextResponse } from "next/server";
import { getSuperadmin } from "@/lib/auth-session";
import { FinanceError, getAdminFinance, reviewClaim } from "@/lib/finance";

export async function GET() {
  const admin = await getSuperadmin();
  if (!admin) return NextResponse.json({ success: false }, { status: 403 });
  const data = await getAdminFinance();
  return NextResponse.json(
    { success: true, claims: data.claims, claimPayouts: data.claimPayouts, netBalance: data.netBalance },
    { headers: { "Cache-Control": "private,no-store" } }
  );
}

export async function POST(request: Request) {
  const admin = await getSuperadmin();
  if (!admin) return NextResponse.json({ success: false }, { status: 403 });
  try {
    const { id, decision, reason = "" } = await request.json();
    await reviewClaim(admin.id, String(id || ""), String(decision || ""), String(reason || ""));
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof FinanceError) {
      return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    }
    console.error("Admin claim review error:", error);
    return NextResponse.json({ success: false, message: "Keputusan klaim gagal disimpan." }, { status: 500 });
  }
}
