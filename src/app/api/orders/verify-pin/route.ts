import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getVerifiedSessionUser as getServerSessionUser } from "@/lib/auth-session";
import { settleSeller } from "@/lib/escrow";
import { persistDataUrlIfNeeded } from "@/lib/media";

const VALID_PHOTO = /^(?:\/api\/media\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+|data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=\s]+)$/;

export async function POST(request: Request) {
  const user = await getServerSessionUser();
  if (!user || user.role === "SUPERADMIN") {
    return NextResponse.json({ success: false }, { status: 401 });
  }
  if (!user.isVerified) {
    return NextResponse.json({ success: false, message: "Verifikasi identitas diperlukan." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const orderId = body?.orderId;
  const pin = body?.pin;
  const rawPhotos = Array.isArray(body?.handoverPhotos) ? body.handoverPhotos : [];

  if (!orderId || !pin) {
    return NextResponse.json({ success: false, message: "Data PIN tidak lengkap." }, { status: 400 });
  }

  const persistedPhotos: string[] = [];
  for (const item of rawPhotos.slice(0, 10)) {
    if (typeof item === "string" && VALID_PHOTO.test(item.trim())) {
      const saved = await persistDataUrlIfNeeded(item.trim(), "handover");
      if (saved) persistedPhotos.push(saved);
    }
  }

  if (persistedPhotos.length === 0) {
    return NextResponse.json(
      { success: false, message: "Unggah minimal 1 foto kondisi barang saat pengambilan." },
      { status: 400 }
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT o.*, COALESCE(o.seller_id, p.seller_id) AS resolved_seller
       FROM orders o LEFT JOIN products p ON p.id = o.product_id
       WHERE o.order_id = $1 FOR UPDATE OF o`,
      [orderId]
    );
    const order = rows[0];
    if (!order || ![order.user_id, order.resolved_seller].includes(user.id)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false }, { status: 403 });
    }
    if (["DISEWA", "SELESAI", "SELESAI_DIBELI"].includes(order.status)) {
      await client.query("COMMIT");
      return NextResponse.json({ success: true, alreadyDone: true });
    }
    if (
      order.status !== "DIJADWALKAN_DIKIRIM" ||
      !order.payment_verified ||
      String(pin).trim() !== String(order.handover_pin).trim()
    ) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { success: false, message: "PIN salah atau pembayaran belum diverifikasi." },
        { status: 409 }
      );
    }

    const status = order.order_type === "buy" ? "SELESAI" : "DISEWA";
    if (status === "SELESAI") {
      await settleSeller(client, { ...order, seller_id: order.resolved_seller }, Number(order.seller_income));
    }

    await client.query(
      `UPDATE orders
       SET status = $2,
           handover_photos = $3::jsonb,
           rent_started_at = NOW(),
           rent_end_at = NOW() + COALESCE(rent_duration, 3) * INTERVAL '1 day'
       WHERE order_id = $1`,
      [orderId, status, JSON.stringify(persistedPhotos)]
    );
    await client.query("UPDATE products SET stock = 0 WHERE id = $1", [order.product_id]);
    await client.query("COMMIT");

    return NextResponse.json({ success: true, newStatus: status, handoverPhotos: persistedPhotos });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error(error);
    return NextResponse.json({ success: false, message: "Serah terima gagal diproses." }, { status: 500 });
  } finally {
    client.release();
  }
}
