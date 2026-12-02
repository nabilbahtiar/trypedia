"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ChevronDown,
  LogOut,
  Wallet,
  Receipt,
  ArrowDownToLine,
  ChartNoAxesCombined,
  ShieldAlert,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import type { AdminFinanceData, FinanceQueueItem, OrderClaimItem } from "@/lib/finance";
import AdminIdentity from "@/components/AdminIdentity";
import AdminIncomeTransactions from "@/components/AdminIncomeTransactions";

const money = (n: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);

const date = (s: string) =>
  new Date(s).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "medium",
    timeStyle: "short",
  });

const tabs = [
  { id: "identity", label: "Verifikasi Identitas", Icon: Receipt },
  { id: "income", label: "Pendapatan", Icon: ChartNoAxesCombined },
  { id: "claims", label: "Klaim Barang", Icon: ShieldAlert },
  { id: "payments", label: "Pembayaran QRIS", Icon: Receipt },
  { id: "topups", label: "Top Up Saldo", Icon: Wallet },
  { id: "withdrawals", label: "Tarik Saldo", Icon: ArrowDownToLine },
];

export default function AdminFinanceClient({
  initialData,
  name,
}: {
  initialData: AdminFinanceData;
  name: string;
}) {
  const search = useSearchParams();
  const selected = search.get("tab") || "income";
  const [data, setData] = useState(initialData);
  const [menu, setMenu] = useState(false);
  const [history, setHistory] = useState(false);
  const [claimsHistory, setClaimsHistory] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{
    item: FinanceQueueItem;
    decision: "APPROVE" | "REJECT";
  } | null>(null);
  const [claimReview, setClaimReview] = useState<{
    claim: OrderClaimItem;
    decision: "APPROVE" | "REJECT";
  } | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { logout } = useAuth();

  async function refresh() {
    const response = await fetch("/api/admin/finance");
    if (response.status === 403) {
      window.location.assign("/");
      return;
    }
    if (response.ok) {
      const result = await response.json();
      setData(result.data);
    }
  }

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  useEffect(() => {
    if (selected === "identity") return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh().catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [selected]);

  const matches = (item: FinanceQueueItem) =>
    selected === "payments"
      ? ["ORDER", "PURCHASE"].includes(item.kind)
      : selected === "topups"
      ? item.kind === "TOPUP"
      : item.kind === "WITHDRAW";

  const rows = data.queue.filter(
    (item) =>
      matches(item) &&
      (selected === "payments" || !history
        ? item.status === "PENDING"
        : item.status !== "PENDING")
  );

  const pendingClaimsCount = (data.claims || []).filter((c) => c.status === "PENDING").length;
  const visibleClaims = (data.claims || []).filter((c) =>
    claimsHistory ? c.status !== "PENDING" : c.status === "PENDING"
  );

  function open(item: FinanceQueueItem, decision: "APPROVE" | "REJECT") {
    setReason("");
    setReference("");
    setConfirmed(false);
    setError("");
    setReview({ item, decision });
  }

  function openClaimDecision(claim: OrderClaimItem, decision: "APPROVE" | "REJECT") {
    setReason("");
    setError("");
    setClaimReview({ claim, decision });
  }

  async function submit() {
    if (!review) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: review.item.id,
          kind: review.item.kind,
          decision: review.decision,
          reason,
          reference,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Keputusan gagal disimpan.");
      setReview(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Keputusan gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function submitClaimDecision() {
    if (!claimReview) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: claimReview.claim.id,
          decision: claimReview.decision,
          reason,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Keputusan klaim gagal disimpan.");
      setClaimReview(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Keputusan klaim gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <header className="sticky top-0 z-40 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 lg:px-8">
          <Link href="/admin">
            <img src="/images/trypedia-logo.png" alt="TryPedia" className="h-8" />
          </Link>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenu(!menu)}
              className="flex items-center gap-2 text-sm font-semibold text-gray-700"
            >
              {name}
              <ChevronDown className="h-4 w-4" />
            </button>
            {menu && (
              <div className="absolute right-0 top-full mt-3 w-44 rounded-xl border border-gray-200 bg-white p-1.5 shadow-sm">
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    window.location.assign("/");
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" />
                  Keluar
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-7 lg:px-8">
        <h1 className="mb-6 text-2xl font-bold text-gray-900">Keuangan TryPedia</h1>
        <div className="flex flex-col items-start gap-6 lg:flex-row">
          <aside className="w-full shrink-0 rounded-2xl border border-gray-200 bg-white p-2 lg:sticky lg:top-24 lg:w-60">
            <nav className="grid grid-cols-2 gap-1 lg:grid-cols-1">
              {tabs.map(({ id, label, Icon }) => (
                <Link
                  key={id}
                  href={"/admin?tab=" + id}
                  className={`flex items-center justify-between gap-2 rounded-xl p-3 text-sm font-semibold ${
                    selected === id
                      ? "bg-[#EBF8EE] text-[#03AC0E]"
                      : "text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </span>
                  {id === "claims" && pendingClaimsCount > 0 && (
                    <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      {pendingClaimsCount}
                    </span>
                  )}
                </Link>
              ))}
            </nav>
          </aside>

          <section className="min-w-0 flex-1 w-full space-y-5">
            {selected === "identity" ? (
              <AdminIdentity />
            ) : selected === "income" ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-2xl border border-gray-200 bg-white p-5">
                    <p className="text-xs text-gray-500">Saldo Bersih Admin</p>
                    <p
                      className={`mt-2 text-xl font-bold ${
                        data.netBalance < 0 ? "text-red-600" : "text-[#03AC0E]"
                      }`}
                    >
                      {money(Number(data.netBalance))}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-white p-5">
                    <p className="text-xs text-gray-500">Biaya Layanan</p>
                    <p className="mt-2 text-xl font-bold text-gray-900">
                      {money(Number(data.serviceIncome))}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-white p-5">
                    <p className="text-xs text-gray-500">Biaya Asuransi</p>
                    <p className="mt-2 text-xl font-bold text-gray-900">
                      {money(Number(data.insuranceIncome))}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-white p-5">
                    <p className="text-xs text-gray-500">Komisi Penjualan (2%)</p>
                    <p className="mt-2 text-xl font-bold text-gray-900">
                      {money(Number(data.commissionIncome))}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-white p-5">
                    <p className="text-xs text-gray-500">Subsidi Voucher</p>
                    <p className="mt-2 text-xl font-bold text-red-600">
                      {data.voucherSubsidy > 0 ? `- ${money(Number(data.voucherSubsidy))}` : money(0)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-white p-5">
                    <p className="text-xs text-gray-500">Pencairan Klaim</p>
                    <p className="mt-2 text-xl font-bold text-red-600">
                      {data.claimPayouts > 0 ? `- ${money(Number(data.claimPayouts))}` : money(0)}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-gray-200 bg-white p-5">
                  <h2 className="mb-4 font-bold text-gray-900">Rekap Harian</h2>
                  <p className="mb-4 text-sm text-gray-500">
                    Biaya layanan, asuransi, dan komisi penjualan 2% dari transaksi yang sudah diserahterimakan atau selesai.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-gray-200 text-gray-500">
                        <tr>
                          {["Tanggal", "Layanan", "Asuransi", "Komisi (2%)", "Total"].map((h) => (
                            <th key={h} className="py-3 pr-4 font-medium">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data.daily.map((row) => (
                          <tr key={row.date} className="border-b border-gray-100">
                            <td className="py-3 pr-4">{row.date}</td>
                            <td className="pr-4">{money(row.service)}</td>
                            <td className="pr-4">{money(row.insurance)}</td>
                            <td className="pr-4">{money(row.commission)}</td>
                            <td className="font-semibold">
                              {money(row.service + row.insurance + row.commission)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!data.daily.length && (
                      <p className="py-8 text-center text-sm text-gray-500">Belum ada pendapatan.</p>
                    )}
                  </div>
                </div>

                <AdminIncomeTransactions transactions={data.transactions} />
              </>
            ) : selected === "claims" ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-gray-900">Klaim Barang Rusak / Hilang</h2>
                  <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
                    {[false, true].map((value) => (
                      <button
                        key={String(value)}
                        type="button"
                        onClick={() => setClaimsHistory(value)}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                          claimsHistory === value
                            ? "bg-white text-gray-900 shadow-xs"
                            : "text-gray-500"
                        }`}
                      >
                        {value ? "Sudah Diproses" : "Menunggu"}
                      </button>
                    ))}
                  </div>
                </div>

                {!visibleClaims.length && (
                  <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
                    Tidak ada pengajuan klaim {claimsHistory ? "yang sudah diproses" : "menunggu pemeriksaan"}.
                  </div>
                )}

                {visibleClaims.map((claim) => (
                  <article
                    key={claim.id}
                    className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
                      <div className="flex items-start gap-3">
                        <img
                          src={claim.productImage || "/images/new-balance-2022r.jpg"}
                          alt={claim.productTitle}
                          className="h-14 w-14 rounded-xl border border-gray-200 object-cover shrink-0"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">
                              {claim.claimType === "LOST" ? "Barang Hilang / Dicuri (100%)" : "Barang Rusak"}
                            </span>
                            <span className="rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">
                              {claim.status === "PENDING"
                                ? "Menunggu"
                                : claim.status === "APPROVED"
                                ? "Disetujui"
                                : "Ditolak"}
                            </span>
                          </div>
                          <h3 className="mt-1.5 font-bold text-gray-900">{claim.productTitle}</h3>
                          <p className="mt-0.5 text-xs text-gray-500 font-mono">
                            {claim.id} · Pesanan {claim.orderId} · {date(claim.createdAt)} WIB
                          </p>
                        </div>
                      </div>

                      <div className="text-left sm:text-right">
                        <p className="text-xs text-gray-500">Nominal Diajukan</p>
                        <p className="text-lg font-extrabold text-gray-900 font-mono">
                          {money(claim.requestedAmount)}
                        </p>
                        <p className="text-xs text-gray-500">
                          Harga Beli Produk: {money(claim.productBuyPrice)}
                        </p>
                      </div>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                      {/* Kolom Penjual */}
                      <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3">
                        <div>
                          <p className="text-xs font-bold text-gray-900">Data & Bukti Penjual</p>
                          <p className="mt-1 text-sm font-semibold text-gray-800">{claim.sellerName}</p>
                          <p className="text-xs font-mono text-gray-500">{claim.sellerId}</p>
                        </div>

                        <div>
                          <p className="text-xs font-semibold text-gray-600">Keterangan Penjual:</p>
                          <p className="mt-1 text-sm text-gray-800 whitespace-pre-line">
                            {claim.description}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-semibold text-gray-600 mb-2">
                            Foto Bukti Penjual ({claim.sellerPhotos.length} foto):
                          </p>
                          {claim.sellerPhotos.length > 0 ? (
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                              {claim.sellerPhotos.map((url, idx) => (
                                <button
                                  key={`seller-${claim.id}-${idx}`}
                                  type="button"
                                  onClick={() => setPreviewPhoto(url)}
                                  className="aspect-square overflow-hidden rounded-lg border border-gray-200 bg-white cursor-pointer hover:opacity-90"
                                >
                                  <img
                                    src={url}
                                    alt={`Bukti penjual ${idx + 1}`}
                                    className="h-full w-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-gray-500">Tidak ada foto bukti penjual.</p>
                          )}
                        </div>
                      </div>

                      {/* Kolom Pembeli */}
                      <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-gray-900">Data Pembeli & Kondisi Awal</p>
                            <p className="mt-1 text-sm font-semibold text-gray-800">{claim.buyerName}</p>
                            <p className="text-xs font-mono text-gray-500">{claim.buyerId}</p>
                            <p className="mt-1 text-xs text-gray-600">
                              {claim.buyerEmail}
                              {claim.buyerPhone ? ` · ${claim.buyerPhone}` : ""}
                            </p>
                          </div>
                          {claim.hasBuyerIdentityDoc && (
                            <a
                              href={`/api/identity/document/${claim.buyerId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 rounded-lg border border-[#03AC0E] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03AC0E] hover:bg-[#EBF8EE]"
                            >
                              Lihat {claim.buyerDocumentType || "KTP/KTM"}
                            </a>
                          )}
                        </div>

                        <div>
                          <p className="text-xs font-semibold text-gray-600 mb-2">
                            Foto Kondisi Barang Saat Diambil Pembeli ({claim.handoverPhotos.length} foto):
                          </p>
                          {claim.handoverPhotos.length > 0 ? (
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                              {claim.handoverPhotos.map((url, idx) => (
                                <button
                                  key={`buyer-${claim.id}-${idx}`}
                                  type="button"
                                  onClick={() => setPreviewPhoto(url)}
                                  className="aspect-square overflow-hidden rounded-lg border border-gray-200 bg-white cursor-pointer hover:opacity-90"
                                >
                                  <img
                                    src={url}
                                    alt={`Foto kondisi pembeli ${idx + 1}`}
                                    className="h-full w-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-gray-500">
                              Belum ada foto kondisi barang yang diunggah pembeli saat pengambilan.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {claim.adminReason && (
                      <p className="text-sm text-gray-600">Alasan Penolakan: {claim.adminReason}</p>
                    )}

                    {claim.status === "PENDING" && (
                      <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                        <button
                          type="button"
                          onClick={() => openClaimDecision(claim, "REJECT")}
                          className="rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          Tolak
                        </button>
                        <button
                          type="button"
                          onClick={() => openClaimDecision(claim, "APPROVE")}
                          className="rounded-xl bg-[#03AC0E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02980C] cursor-pointer"
                        >
                          Setujui Klaim
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-gray-900">
                    {tabs.find((t) => t.id === selected)?.label}
                  </h2>
                  {selected !== "payments" && (
                    <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
                      {[false, true].map((value) => (
                        <button
                          key={String(value)}
                          type="button"
                          onClick={() => setHistory(value)}
                          className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                            history === value
                              ? "bg-white text-gray-900 shadow-xs"
                              : "text-gray-500"
                          }`}
                        >
                          {value ? "Sudah Diproses" : "Menunggu"}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!rows.length && (
                  <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
                    Tidak ada permintaan {history ? "yang sudah diproses" : "menunggu pemeriksaan"}.
                  </div>
                )}

                {rows.map((item) => (
                  <article
                    key={item.kind + item.id}
                    className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4"
                  >
                    <div className="flex flex-wrap justify-between gap-3">
                      <div>
                        <p className="font-semibold text-gray-900">{item.name}</p>
                        <p className="mt-1 text-sm text-gray-600">{item.title}</p>
                        <p className="mt-1 text-xs text-gray-400">
                          {item.id} · {date(item.createdAt)} WIB
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold text-gray-900">{money(item.amount)}</p>
                        <span className="mt-1 inline-block rounded-md border border-gray-200 bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                          {item.status === "PENDING"
                            ? "Menunggu"
                            : item.status === "APPROVED"
                            ? "Disetujui"
                            : "Ditolak"}
                        </span>
                      </div>
                    </div>

                    {item.proofUrl && (
                      <a
                        href={item.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block"
                      >
                        <img
                          src={item.proofUrl}
                          alt={"Bukti pembayaran " + item.name}
                          className="h-40 max-w-full rounded-xl border border-gray-200 object-contain"
                        />
                        <span className="mt-1 block text-xs font-semibold text-[#03AC0E]">
                          Lihat bukti pembayaran
                        </span>
                      </a>
                    )}

                    {item.kind === "WITHDRAW" && (
                      <dl className="grid gap-2 rounded-xl bg-gray-50 p-4 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-gray-500">Bank</dt>
                          <dd className="font-semibold">{item.bankName}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-gray-500">Nomor Rekening</dt>
                          <dd className="font-mono font-semibold">{item.accountNumber}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-gray-500">Nama Pemilik</dt>
                          <dd>{item.accountName}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-gray-500">Batas Proses</dt>
                          <dd>
                            {date(
                              new Date(new Date(item.createdAt).getTime() + 86400000).toISOString()
                            )}{" "}
                            WIB
                          </dd>
                        </div>
                      </dl>
                    )}

                    {item.reason && <p className="text-sm text-gray-600">Alasan: {item.reason}</p>}
                    {item.transferReference && (
                      <p className="text-sm text-gray-600">
                        Referensi transfer: {item.transferReference}
                      </p>
                    )}

                    {item.status === "PENDING" && (
                      <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-4">
                        <button
                          type="button"
                          onClick={() => open(item, "REJECT")}
                          className="rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-600"
                        >
                          Tolak
                        </button>
                        <button
                          type="button"
                          onClick={() => open(item, "APPROVE")}
                          className="rounded-xl bg-[#03AC0E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02980C]"
                        >
                          {item.kind === "WITHDRAW" ? "Selesai Ditransfer" : "Setujui"}
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </>
            )}
          </section>
        </div>
      </main>

      {/* Modal Konfirmasi Pembayaran / Topup / Withdraw */}
      {review && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi keputusan"
            className="w-full max-w-md rounded-2xl bg-white p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-gray-900">
                {review.decision === "REJECT"
                  ? "Tolak Permintaan"
                  : review.item.kind === "WITHDRAW"
                  ? "Konfirmasi Transfer Selesai"
                  : "Setujui Pembayaran"}
              </h2>
              <button
                type="button"
                disabled={busy}
                onClick={() => setReview(null)}
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-gray-600">
              {review.item.name} · {money(review.item.amount)}
            </p>
            {review.decision === "REJECT" ? (
              <label className="block text-sm font-semibold">
                Alasan Penolakan <span className="text-red-600">*</span>
                <textarea
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-gray-300 p-3 font-normal"
                  rows={3}
                />
              </label>
            ) : review.item.kind === "WITHDRAW" ? (
              <>
                <label className="block text-sm font-semibold">
                  Referensi Transfer
                  <input
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-gray-300 p-3 font-normal"
                  />
                </label>
                <label className="flex gap-2 text-sm text-gray-600">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="mt-1 accent-[#03AC0E]"
                  />
                  Saya sudah mentransfer dana ke rekening tersebut.
                </label>
              </>
            ) : (
              <p className="text-sm text-gray-600">
                Pastikan nominal dan bukti sesuai dengan pembayaran yang diterima.
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setReview(null)}
                className="rounded-xl border border-gray-300 px-4 py-2 text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  (review.decision === "REJECT" && !reason.trim()) ||
                  (review.decision === "APPROVE" &&
                    review.item.kind === "WITHDRAW" &&
                    !confirmed)
                }
                onClick={submit}
                className="rounded-xl bg-[#03AC0E] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                {busy ? "Menyimpan..." : "Konfirmasi"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Modal Konfirmasi Keputusan Klaim Barang */}
      {claimReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi keputusan klaim"
            className="w-full max-w-md rounded-2xl bg-white p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-gray-900">
                {claimReview.decision === "REJECT" ? "Tolak Klaim Barang" : "Setujui Klaim Barang"}
              </h2>
              <button
                type="button"
                disabled={busy}
                onClick={() => setClaimReview(null)}
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-gray-600">
              {claimReview.claim.productTitle} · {money(claimReview.claim.requestedAmount)}
            </p>
            {claimReview.decision === "REJECT" ? (
              <label className="block text-sm font-semibold">
                Alasan Penolakan <span className="text-red-600">*</span>
                <textarea
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-gray-300 p-3 font-normal"
                  rows={3}
                />
              </label>
            ) : (
              <p className="text-sm text-gray-600">
                {claimReview.claim.claimType === "LOST" ? (
                  <>
                    Dana sebesar <strong>{money(claimReview.claim.requestedAmount)}</strong> akan dipotong dari saldo admin ke dompet penjual ({claimReview.claim.sellerName}), dan saldo dompet pembeli ({claimReview.claim.buyerName}) akan dipotong sebesar nominal yang sama.
                  </>
                ) : (
                  <>
                    Dana sebesar <strong>{money(claimReview.claim.requestedAmount)}</strong> akan dipotong dari saldo pendapatan admin dan langsung ditambahkan ke dompet penjual ({claimReview.claim.sellerName}).
                  </>
                )}
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setClaimReview(null)}
                className="rounded-xl border border-gray-300 px-4 py-2 text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy || (claimReview.decision === "REJECT" && !reason.trim())}
                onClick={submitClaimDecision}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 ${
                  claimReview.decision === "REJECT"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-[#03AC0E] hover:bg-[#02980C]"
                }`}
              >
                {busy ? "Menyimpan..." : "Konfirmasi"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Modal Preview Foto Penuh */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              aria-label="Tutup foto"
              className="absolute -top-3 -right-3 flex h-8 w-8 items-center justify-center rounded-full bg-white text-gray-800 shadow-md cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewPhoto}
              alt="Preview bukti foto"
              className="max-h-[85vh] max-w-full rounded-2xl bg-white object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
