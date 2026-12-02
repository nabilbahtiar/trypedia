import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { pool } from "@/lib/db";
import { getVerifiedSessionUser } from "@/lib/auth-session";
import { persistDataUrlIfNeeded } from "@/lib/media";

const VALID_PHOTO = /^(?:\/api\/media\/[a-z0-9_-]+\/[a-zA-Z0-9._-]+|data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=\s]+)$/;

export async function POST(request: Request) {
  const user = await getVerifiedSessionUser();
  if (!user || user.role === "SUPERADMIN") {
    return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }
  if (!user.isVerified) {
    return NextResponse.json({ success: false, message: "Verifikasi identitas diperlukan." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";
  const claimType = body?.claimType === "LOST" ? "LOST" : body?.claimType === "DAMAGED" ? "DAMAGED" : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const rawPhotos = Array.isArray(body?.sellerPhotos) ? body.sellerPhotos : [];

  if (!orderId || !claimType) {
    return NextResponse.json({ success: false, message: "Pilih alasan klaim yang valid." }, { status: 400 });
  }
  if (description.length < 5) {
    return NextResponse.json({ success: false, message: "Tuliskan kronologi atau keterangan kondisi barang." }, { status: 400 });
  }

  const persistedPhotos: string[] = [];
  for (const item of rawPhotos.slice(0, 10)) {
    if (typeof item === "string" && VALID_PHOTO.test(item.trim())) {
      const saved = await persistDataUrlIfNeeded(item.trim(), "claims");
      if (saved) persistedPhotos.push(saved);
    }
  }
  if (persistedPhotos.length === 0) {
    return NextResponse.json({ success: false, message: "Unggah minimal 1 foto bukti." }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT o.order_id, o.user_id, o.product_id, o.product_title, o.status,
              COALESCE(o.seller_id, p.seller_id) AS resolved_seller,
              COALESCE(p.buy_price, 0) AS buy_price
       FROM orders o
       LEFT JOIN products p ON p.id = o.product_id
       WHERE o.order_id = $1 FOR UPDATE OF o`,
      [orderId]
    );
    const order = rows[0];
    if (!order || order.resolved_seller !== user.id) {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, message: "Pesanan tidak ditemukan." }, { status: 403 });
    }
    if (order.status !== "DISEWA") {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { success: false, message: "Klaim hanya dapat diajukan saat barang sedang disewa." },
        { status: 409 }
      );
    }

    const existing = await client.query(
      `SELECT id, status FROM order_claims WHERE order_id = $1 AND status IN ('PENDING', 'APPROVED')`,
      [orderId]
    );
    if (existing.rowCount && existing.rowCount > 0) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { success: false, message: "Pengajuan klaim untuk pesanan ini sudah ada." },
        { status: 409 }
      );
    }

    const buyPrice = Math.round(Number(order.buy_price || 0));
    if (!Number.isFinite(buyPrice) || buyPrice <= 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ success: false, message: "Harga produk tidak valid." }, { status: 400 });
    }

    const finalAmount =
      claimType === "LOST" ? buyPrice : Math.round(Number(body?.requestedAmount || 0));

    if (!Number.isFinite(finalAmount) || finalAmount <= 0 || finalAmount > buyPrice) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        {
          success: false,
          message: `Nominal biaya perbaikan harus antara Rp 1 hingga Rp ${buyPrice.toLocaleString("id-ID")}.`,
        },
        { status: 400 }
      );
    }

    const claimId = `clm_${randomUUID().slice(0, 12)}`;
    await client.query(
      `INSERT INTO order_claims (
        id, order_id, product_id, seller_id, buyer_id, claim_type,
        product_buy_price, requested_amount, description, seller_photos, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, 'PENDING')`,
      [
        claimId,
        order.order_id,
        order.product_id,
        user.id,
        order.user_id,
        claimType,
        buyPrice,
        finalAmount,
        description,
        JSON.stringify(persistedPhotos),
      ]
    );

    const claimLabel = claimType === "LOST" ? "barang hilang/dicuri" : "barang rusak";
    await client.query(
      `INSERT INTO notifications (id, user_id, title, message, href) VALUES ($1, $2, $3, $4, $5)`,
      [
        "ntf_" + randomUUID(),
        order.user_id,
        "Pengajuan Klaim Pesanan",
        `Penjual mengajukan klaim ${claimLabel} untuk pesanan ${order.order_id}. Admin sedang melakukan pemeriksaan.`,
        "/orders",
      ]
    );

    await client.query("COMMIT");
    return NextResponse.json({
      success: true,
      claim: {
        id: claimId,
        orderId: order.order_id,
        claimType,
        productBuyPrice: buyPrice,
        requestedAmount: finalAmount,
        status: "PENDING",
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("POST /api/seller/claims error:", error);
    return NextResponse.json({ success: false, message: "Pengajuan klaim gagal dikirim." }, { status: 500 });
  } finally {
    client.release();
  }
}
