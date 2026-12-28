"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

const links = [
  { label: "Home", href: "/" },
  { label: "Products", href: "/products" },
  { label: "Cart", href: "/cart" },
  { label: "About", href: "/about" },
];

export default function Navbar() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);
  const user = session?.user;

  useEffect(() => {
    function closeOnOutsideClick(event) {
      if (profileRef.current && !profileRef.current.contains(event.target)) setProfileOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key === "Escape") {
        setProfileOpen(false);
        setMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  async function handleLogout() {
    await authClient.signOut();
    setProfileOpen(false);
    setMenuOpen(false);
    router.push("/");
    router.refresh();
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  function renderAccountActions(mobile = false) {
    if (isPending) return <span className="h-9 w-20 animate-pulse rounded-lg bg-slate-100" aria-label="Loading account" />;
    if (!user) return <><Link onClick={mobile ? closeMenu : undefined} href="/login" className={mobile ? "rounded-xl border border-slate-200 px-4 py-3 text-center text-sm font-semibold text-[#0b2144]" : "rounded-lg px-3 py-2 text-sm font-semibold text-[#0b2144] transition hover:bg-slate-100"}>Log in</Link><Link onClick={mobile ? closeMenu : undefined} href="/register" className={mobile ? "rounded-xl bg-[#0b2144] px-4 py-3 text-center text-sm font-bold text-white" : "rounded-lg bg-[#0b2144] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-orange-500"}>Create account</Link></>;
    return <div className={mobile ? "space-y-3 border-t border-slate-100 pt-4" : "relative"} ref={mobile ? undefined : profileRef}>
      <button type="button" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen} aria-haspopup="menu" className={mobile ? "flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-slate-50" : "flex items-center gap-2 rounded-full border border-slate-200 p-1 pr-3 transition hover:bg-slate-50"}>
        {user.image ? <Image src={user.image} alt="" width={36} height={36} unoptimized className="h-9 w-9 rounded-full object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0b2144] text-sm font-bold text-white">{user.name?.charAt(0)?.toUpperCase() || "U"}</span>}
        <span className="max-w-32 truncate text-sm font-semibold text-slate-700">{user.name || user.email}</span><span aria-hidden="true" className="text-xs text-slate-400">⌄</span>
      </button>
      {profileOpen && <div role="menu" className={mobile ? "space-y-1 pl-2" : "absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white py-2 shadow-xl"}>
        <div className={mobile ? "px-3 py-2" : "border-b border-slate-100 px-4 py-3"}><p className="truncate text-sm font-bold text-slate-900">{user.name || "Your account"}</p><p className="truncate text-xs text-slate-500">{user.email}</p></div>
        <Link role="menuitem" onClick={() => { setProfileOpen(false); closeMenu(); }} href="/dashboard" className="block rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Dashboard</Link>
        {String(user.role || "customer").toLowerCase() === "customer" && <Link role="menuitem" onClick={() => { setProfileOpen(false); closeMenu(); }} href="/orders" className="block rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Order history</Link>}
        {["customer", "seller"].includes(String(user.role || "customer").toLowerCase()) && <Link role="menuitem" onClick={() => { setProfileOpen(false); closeMenu(); }} href="/messages" className="block rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Messages</Link>}
        <button role="menuitem" type="button" onClick={handleLogout} className="w-full rounded-lg px-4 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50">Log out</button>
      </div>}
    </div>;
  }

  return <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 backdrop-blur-xl">
    <nav aria-label="Main navigation" className="mx-auto flex h-[70px] max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-10">
      <Link href="/" onClick={closeMenu} className="flex shrink-0 items-center gap-2.5" aria-label="ShopSmart home"><Image src="/image/logo.png" alt="" width={40} height={40} priority className="h-9 w-9 object-contain" /><span className="text-xl font-bold tracking-[-.04em] text-[#0b2144]">ShopSmart<span className="text-orange-500">.</span></span></Link>
      <div className="hidden items-center gap-8 md:flex">{links.map((link) => <Link key={link.label} href={link.href} className="text-[13px] font-semibold text-slate-600 transition hover:text-orange-600">{link.label}</Link>)}<Link href="/help" className="text-[13px] font-semibold text-slate-600 transition hover:text-orange-600">Help</Link></div>
      <div className="hidden items-center gap-2 md:flex">{renderAccountActions()}</div>
      <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={menuOpen} aria-controls="mobile-navigation" className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-xl text-[#0b2144] transition hover:bg-slate-50 md:hidden">{menuOpen ? "×" : "☰"}</button>
    </nav>
    {menuOpen && <div id="mobile-navigation" className="border-t border-slate-100 bg-white px-5 py-4 shadow-lg md:hidden"><div className="mx-auto flex max-w-7xl flex-col gap-1">{[...links, { label: "Help", href: "/help" }].map((link) => <Link key={link.label} onClick={closeMenu} href={link.href} className="rounded-lg px-3 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">{link.label}</Link>)}<div className="mt-2 grid grid-cols-2 gap-3">{renderAccountActions(true)}</div></div></div>}
  </header>;
}
