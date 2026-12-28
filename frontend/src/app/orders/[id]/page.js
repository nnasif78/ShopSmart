"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { getOrderStatusPresentation } from "@/lib/order-status";

function formatPrice(value) {
  return `৳${Number(value).toLocaleString()}`;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
}

export default function OrderDetailsPage() {
  const params = useParams();
  const orderId = typeof params?.id === "string" ? params.id : "";
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const user = session?.user;
  const role = String(user?.role || "customer").toLowerCase();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadOrder() {
      if (sessionPending) return;
      if (!user) {
        if (active) {
          setSignedOut(true);
          setLoading(false);
        }
        return;
      }
      if (role !== "customer") {
        if (active) {
          setError("Order details are available to customer accounts.");
          setLoading(false);
        }
        return;
      }

      setLoading(true);
      setOrder(null);
      setError("");
      setSignedOut(false);
      try {
        const result = await apiRequest(`/api/orders/${encodeURIComponent(orderId)}`);
        if (!result?.order || result.order.id !== orderId || !Array.isArray(result.order.items)) {
          throw new Error("The order service returned incomplete details.");
        }
        if (active) setOrder(result.order);
      } catch (requestError) {
        if (active) {
          setError(requestError.message || "Unable to load this order.");
          setSignedOut(requestError instanceof ApiError && requestError.status === 401);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadOrder();
    return () => { active = false; };
  }, [orderId, role, sessionPending, user]);

  if (sessionPending || loading) {
    return <main className="flex min-h-[70vh] items-center justify-center bg-slate-50 px-5"><p className="text-sm text-slate-500">Loading order details...</p></main>;
  }

  if (!user || role !== "customer" || signedOut) {
    return (
      <main className="min-h-[70vh] bg-slate-50 px-5 py-12 sm:px-8">
        <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-[#071b3b]">Order details</h1>
          <p role="alert" className="mt-3 text-sm text-slate-600">{error || "Sign in with a customer account to view this order."}</p>
          {(!user || signedOut) && <Link href="/login" className="mt-6 inline-flex rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white hover:bg-orange-500">Sign in</Link>}
          <Link href="/orders" className="mt-5 block text-sm font-semibold text-[#102d58] hover:text-orange-600">Back to order history</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[70vh] bg-slate-50 px-5 py-10 sm:px-8 sm:py-14">
      <section className="mx-auto max-w-4xl">
        <Link href="/orders" className="text-sm font-semibold text-[#102d58] hover:text-orange-600">← Order history</Link>
        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Order details</p>
              {order ? <><h1 className="mt-2 break-all text-xl font-bold text-[#071b3b]">{order.id}</h1><p className="mt-2 text-sm text-slate-500">Placed {formatDate(order.createdAt)}</p></> : <h1 className="mt-2 text-xl font-bold text-[#071b3b]">Order unavailable</h1>}
            </div>
            {order && (() => {
              const status = getOrderStatusPresentation(order.status);
              return <span className={`w-fit rounded-full px-3 py-1.5 text-sm font-bold ${status.className}`} aria-label={`Order status: ${status.label}`}>{status.label}</span>;
            })()}
          </div>

          {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          {order && <>
            <div className="mt-3 divide-y divide-slate-100">
              {order.items.map((item, index) => (
                <article key={`${item.productId}-${index}`} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                    {item.image ? <Image src={item.image} alt={item.productName} fill unoptimized className="object-cover" /> : <div className="flex h-full items-center justify-center text-[10px] text-slate-400">No image</div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-bold text-[#071b3b]">{item.productName}</h2>
                    {item.category && <p className="mt-1 text-xs text-slate-500">{item.category}</p>}
                    <p className="mt-1 break-all text-xs text-slate-500">Seller {item.sellerId}</p>
                    <p className="mt-1 text-xs text-slate-500">Quantity {item.quantity} · {formatPrice(item.unitPrice)} each</p>
                  </div>
                  <p className="text-sm font-bold text-slate-800">{formatPrice(item.subtotal)}</p>
                </article>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-5">
              <span className="text-base font-bold text-[#071b3b]">Order total</span>
              <span className="text-xl font-bold text-[#071b3b]">{formatPrice(order.total)}</span>
            </div>
          </>}
        </div>
      </section>
    </main>
  );
}
