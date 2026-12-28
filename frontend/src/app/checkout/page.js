"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, apiRequest } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import {
  clearPendingOrderKey,
  getOrCreatePendingOrderKey,
  readPendingOrderKey,
  withCustomerSubmissionLock
} from "@/lib/checkout-key.mjs";

const unavailableMessages = {
  inactive: "This product is inactive.",
  deleted: "This product is no longer in the catalog.",
  out_of_stock: "This product is out of stock.",
  insufficient_stock: "Available stock is lower than your cart quantity."
};

function formatPrice(value) {
  return `৳${Number(value).toLocaleString()}`;
}

function isConfirmedOrder(order) {
  return Boolean(
    order &&
    typeof order.id === "string" &&
    order.id.length > 0 &&
    typeof order.status === "string" &&
    order.status.length > 0 &&
    Array.isArray(order.items) &&
    order.items.length > 0 &&
    Number.isFinite(order.total) &&
    order.total >= 0 &&
    order.items.every((item) =>
      typeof item.productId === "string" &&
      typeof item.sellerId === "string" &&
      typeof item.productName === "string" &&
      Number.isFinite(item.unitPrice) &&
      item.unitPrice > 0 &&
      Number.isSafeInteger(item.quantity) &&
      item.quantity > 0 &&
      Number.isFinite(item.subtotal) &&
      item.subtotal >= 0
    )
  );
}

export default function CheckoutPage() {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const user = session?.user;
  const userId = user?.id;
  const role = String(user?.role || "customer").toLowerCase();
  const [cart, setCart] = useState({ items: [], itemCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [needsCartReview, setNeedsCartReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pendingKey, setPendingKey] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;
    async function loadCheckout() {
      if (sessionPending) return;
      if (!userId) {
        if (active) {
          setError("Sign in to review and place an order.");
          setLoading(false);
        }
        return;
      }
      if (role !== "customer") {
        if (active) {
          setError("Checkout is available to customer accounts.");
          setLoading(false);
        }
        return;
      }

      if (active) {
        const key = readPendingOrderKey(userId);
        setPendingKey(key ? { customerId: userId, key } : null);
      }
      try {
        const result = await apiRequest("/api/cart");
        if (active) {
          setCart(result.cart || { items: [], itemCount: 0 });
          setNeedsCartReview(false);
          setError("");
        }
      } catch (requestError) {
        if (active) setError(requestError.message || "Unable to load your cart.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadCheckout();
    return () => {
      active = false;
    };
  }, [sessionPending, userId, role]);

  const items = Array.isArray(cart.items) ? cart.items : [];
  const previewTotal = items.reduce((total, item) => total + Number(item.unitPrice || 0) * item.quantity, 0);
  const hasUnavailableItem = items.some((item) => item.availability !== "available");
  const ownsPendingKey = Boolean(userId && pendingKey?.customerId === userId && pendingKey?.key);
  const currentConfirmation = userId && confirmation?.customerId === userId ? confirmation.order : null;

  async function placeOrder() {
    if (submittingRef.current || !userId || role !== "customer") return;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");

    try {
      await withCustomerSubmissionLock(userId, async () => {
        const latestCartResult = await apiRequest("/api/cart");
        const latestCart = latestCartResult.cart || { items: [], itemCount: 0 };
        setCart(latestCart);
        const savedKey = readPendingOrderKey(userId);
        const latestItems = Array.isArray(latestCart.items) ? latestCart.items : [];

        if (latestItems.length === 0 && !savedKey) {
          setNeedsCartReview(true);
          setError("Your cart is empty. Review your cart before placing an order.");
          return;
        }
        if (latestItems.some((item) => item.availability !== "available") && !savedKey) {
          setNeedsCartReview(true);
          setError("A product is unavailable or its stock changed. Review your cart before placing a new order.");
          return;
        }

        const key = savedKey || await getOrCreatePendingOrderKey(userId);
        setPendingKey({ customerId: userId, key });
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        let response;
        try {
          response = await apiRequest("/api/orders", {
            method: "POST",
            headers: { "Idempotency-Key": key },
            signal: controller.signal
          });
        } finally {
          clearTimeout(timeout);
        }

        if (!isConfirmedOrder(response?.order)) {
          throw new Error("The server response did not include a complete order confirmation.");
        }
        clearPendingOrderKey(userId);
        setPendingKey(null);
        setNeedsCartReview(false);
        setConfirmation({ customerId: userId, order: response.order });
      });
    } catch (requestError) {
      if (requestError instanceof ApiError && [400, 401, 403, 404, 409, 422].includes(requestError.status)) {
        clearPendingOrderKey(userId);
        setPendingKey(null);
        if ([400, 409, 422].includes(requestError.status)) setNeedsCartReview(true);
        setError(requestError.message || "Please review your cart and try again.");
      } else {
        setPendingKey((current) => current?.customerId === userId
          ? current
          : (() => {
              const key = readPendingOrderKey(userId);
              return key ? { customerId: userId, key } : null;
            })());
        setError("We could not confirm whether the order was placed. Retry this request to check safely; the same idempotency key will be reused.");
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (sessionPending || loading) {
    return <main className="flex min-h-[70vh] items-center justify-center bg-slate-50 px-5"><p className="text-sm text-slate-500">Loading checkout...</p></main>;
  }

  if (!userId || role !== "customer") {
    return (
      <main className="min-h-[70vh] bg-slate-50 px-5 py-12 sm:px-8">
        <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-[#071b3b]">Checkout</h1>
          <p role="alert" className="mt-3 text-sm text-slate-600">{error || "Sign in with a customer account to continue."}</p>
          {!userId && <Link href="/login" className="mt-6 inline-flex rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white hover:bg-orange-500">Sign in</Link>}
          <Link href="/cart" className="mt-6 block text-sm font-semibold text-[#102d58] hover:text-orange-600">Return to cart</Link>
        </section>
      </main>
    );
  }

  if (currentConfirmation) {
    return (
      <main className="min-h-[70vh] bg-slate-50 px-5 py-10 sm:px-8 sm:py-14">
        <section className="mx-auto max-w-3xl rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700">Order confirmed</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#071b3b]">Thank you for your order</h1>
          <p className="mt-3 text-sm text-slate-600">Order ID <span className="font-semibold text-slate-900">{currentConfirmation.id}</span></p>
          <p className="mt-1 text-sm text-slate-600">Status <span className="font-semibold capitalize text-slate-900">{currentConfirmation.status}</span></p>
          <div className="mt-7 divide-y divide-slate-100 rounded-xl border border-slate-200 px-4">
            {currentConfirmation.items.map((item) => (
              <article key={item.productId} className="flex items-center gap-3 py-4">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                  {item.image ? <Image src={item.image} alt={item.productName} fill unoptimized className="object-cover" /> : <div className="flex h-full items-center justify-center text-[9px] text-slate-400">No image</div>}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-semibold text-slate-900">{item.productName}</h2>
                  <p className="mt-1 text-xs text-slate-500">Seller {item.sellerId} · Qty {item.quantity} · {formatPrice(item.unitPrice)} each</p>
                </div>
                <p className="shrink-0 text-sm font-semibold text-slate-800">{formatPrice(item.subtotal)}</p>
              </article>
            ))}
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4">
            <span className="text-base font-bold text-[#071b3b]">Confirmed order total</span>
            <span className="text-xl font-bold text-[#071b3b]">{formatPrice(currentConfirmation.total)}</span>
          </div>
          <Link href="/products" className="mt-7 inline-flex rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-500">Continue shopping</Link>
        </section>
      </main>
    );
  }

  const canSubmit = ownsPendingKey || (items.length > 0 && !hasUnavailableItem && !needsCartReview);
  const emptyWithPendingKey = items.length === 0 && ownsPendingKey;

  return (
    <main className="min-h-[70vh] bg-slate-50 px-5 py-10 sm:px-8 sm:py-14">
      <section className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-orange-600">Final review</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#071b3b]">Checkout</h1>
            <p className="mt-2 text-sm text-slate-600">Review your items before placing the order.</p>
          </div>
          <Link href="/cart" className="text-sm font-semibold text-[#102d58] hover:text-orange-600">Edit cart</Link>
        </div>

        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {emptyWithPendingKey ? (
          <div className="mt-8 rounded-2xl border border-orange-200 bg-orange-50 p-6">
            <h2 className="font-semibold text-[#071b3b]">Check a previous submission</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Your cart is now empty, but a previous request may have completed. Retry with its saved key to get the backend-confirmed result without creating a duplicate.</p>
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-lg font-semibold text-[#071b3b]">Your cart is empty</h2>
            <p className="mt-2 text-sm text-slate-500">Add products before reviewing an order.</p>
            <Link href="/cart" className="mt-5 inline-flex rounded-xl bg-[#071b3b] px-5 py-3 text-sm font-bold text-white hover:bg-orange-500">Return to cart</Link>
          </div>
        ) : (
          <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_19rem]">
            <div className="space-y-3">
              {items.map((item) => (
                <article key={item.productId} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
                  <div className="relative h-24 w-full shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:w-28">
                    {item.image ? <Image src={item.image} alt={item.name} fill unoptimized className="object-cover" /> : <div className="flex h-full items-center justify-center text-xs text-slate-400">No image</div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{item.category} · Seller {item.sellerId}</p>
                    <h2 className="mt-1 text-sm font-bold text-[#071b3b]">{item.name}</h2>
                    <p className="mt-1 text-xs text-slate-500">Quantity {item.quantity} · {formatPrice(item.unitPrice)} each</p>
                    {item.availability !== "available" && <p className="mt-2 text-xs font-semibold text-red-600">{unavailableMessages[item.availability] || "This product is unavailable."}</p>}
                  </div>
                  <p className="text-sm font-bold text-slate-800">{formatPrice(Number(item.unitPrice) * item.quantity)}</p>
                </article>
              ))}
            </div>

            <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-bold text-[#071b3b]">Order summary</h2>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                <span className="text-sm font-semibold text-slate-700">Estimated total</span>
                <span className="text-lg font-bold text-[#071b3b]">{formatPrice(previewTotal)}</span>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-500">Estimate from current cart prices. The backend confirms the final total when the order is placed.</p>
              {hasUnavailableItem && !ownsPendingKey && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">Review your cart to resolve unavailable products before placing an order.</p>}
              <button type="button" onClick={placeOrder} disabled={!canSubmit || submitting} className="mt-5 w-full rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:bg-slate-300">
                {submitting ? "Submitting order..." : ownsPendingKey ? "Retry / confirm order" : "Place order"}
              </button>
              {needsCartReview && <Link href="/cart" className="mt-3 block text-center text-sm font-semibold text-[#102d58] hover:text-orange-600">Return to cart review</Link>}
            </aside>
          </div>
        )}

        {emptyWithPendingKey && <button type="button" onClick={placeOrder} disabled={submitting} className="mt-5 rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:bg-slate-300">{submitting ? "Checking order..." : "Retry / confirm previous order"}</button>}
      </section>
    </main>
  );
}
