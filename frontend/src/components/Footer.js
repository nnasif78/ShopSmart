"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";

const linkGroups = [
  { title: "Explore", links: [{ label: "Products", href: "/products" }, { label: "About ShopSmart", href: "/about" }, { label: "Our services", href: "/services" }, { label: "Help center", href: "/help" }] },
  { title: "Customer care", links: [{ label: "Contact us", href: "/contact" }, { label: "Track an order", href: "/orders" }, { label: "Privacy policy", href: "/privacy" }, { label: "Terms & conditions", href: "/terms" }] },
];

export default function Footer() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  function handleSubscribe(event) {
    event.preventDefault();
    if (!email.trim()) return;
    setMessage("Thanks for your interest! Newsletter sign-up is coming soon.");
    setEmail("");
  }

  return <footer className="bg-[#071b3b] text-white">
    <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-2 lg:grid-cols-[1.3fr_.7fr_.8fr_1.2fr] lg:gap-12 lg:px-10 lg:py-14">
      <div><Link href="/" className="inline-flex items-center gap-2.5" aria-label="ShopSmart home"><Image src="/image/logo.png" alt="" width={40} height={40} className="h-9 w-9 object-contain" /><span className="text-xl font-bold tracking-[-.04em]">ShopSmart<span className="text-orange-400">.</span></span></Link><p className="mt-4 max-w-xs text-sm leading-6 text-blue-100/65">Quality finds, thoughtful deals and a little more joy in the everyday.</p><div className="mt-5 flex gap-2"><a href="https://facebook.com" target="_blank" rel="noreferrer" aria-label="Facebook" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-xs font-bold text-blue-100 transition hover:border-orange-400 hover:bg-orange-500">f</a><a href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Instagram" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-[10px] font-bold text-blue-100 transition hover:border-orange-400 hover:bg-orange-500">ig</a><a href="https://youtube.com" target="_blank" rel="noreferrer" aria-label="YouTube" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-[10px] font-bold text-blue-100 transition hover:border-orange-400 hover:bg-orange-500">yt</a></div></div>
      {linkGroups.map((group) => <div key={group.title}><h2 className="text-xs font-bold uppercase tracking-[.15em] text-white">{group.title}</h2><ul className="mt-5 space-y-3">{group.links.map((link) => <li key={link.href}><Link href={link.href} className="text-sm text-blue-100/65 transition hover:text-orange-300">{link.label}</Link></li>)}</ul></div>)}
      <div><h2 className="text-xs font-bold uppercase tracking-[.15em]">A note from us</h2><p className="mt-5 text-sm leading-6 text-blue-100/65">Occasional new finds, useful updates and good things worth a look.</p><form onSubmit={handleSubscribe} className="mt-4 flex gap-2"><label className="sr-only" htmlFor="newsletter-email">Email address</label><input id="newsletter-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Your email address" className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/[.07] px-3 py-2.5 text-xs text-white outline-none placeholder:text-blue-100/40 focus:border-orange-400" /><button type="submit" aria-label="Subscribe to newsletter" className="rounded-lg bg-orange-500 px-3 py-2.5 text-xs font-bold transition hover:bg-orange-400">Join</button></form>{message && <p role="status" className="mt-2 text-[10px] text-orange-200">{message}</p>}<a href="mailto:support@shopsmart.com" className="mt-4 inline-block text-xs text-blue-100/60 transition hover:text-orange-300">support@shopsmart.com</a></div>
    </div>
    <div className="border-t border-white/10"><div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-5 py-5 text-center text-[10px] text-blue-100/45 sm:flex-row sm:px-8 sm:text-left lg:px-10"><p>© {new Date().getFullYear()} ShopSmart. All rights reserved.</p><p>Thoughtfully made for a smarter shopping experience.</p></div></div>
  </footer>;
}
