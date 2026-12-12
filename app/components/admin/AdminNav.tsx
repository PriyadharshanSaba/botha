"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CloseIcon, MenuIcon } from "../LineIcons";

const links = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/signups", label: "Subscribers" },
  { href: "/admin/onboard", label: "Onboard" },
  { href: "/admin/invoices", label: "Invoices" },
  { href: "/admin/referrals", label: "Referrals" },
  { href: "/admin/blogs", label: "Blogs" },
  { href: "/admin/meetings", label: "Meetings" },
  { href: "/admin/tools", label: "Tools" },
];

// Pill links on desktop; below 1160px they move into a menu panel.
export default function AdminNav({ email }: { email: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
  }

  function renderLinks(className: string) {
    return links.map((l) => {
      const active = pathname === l.href || (l.href !== "/admin" && pathname.startsWith(`${l.href}/`));
      return (
        <Link
          key={l.href}
          href={l.href}
          className={active ? `${className} active` : className}
          aria-current={active ? "page" : undefined}
          onClick={() => setOpen(false)}
        >
          {l.label}
        </Link>
      );
    });
  }

  return (
    <header className="admin-nav">
      <div className="admin-nav-in">
        <Link href="/" className="admin-brand" aria-label="Bodha Ventures website">
          <Image src="/landing/bodha-logo.png" alt="" width={421} height={151} priority />
          <span className="admin-brand-tag">Admin</span>
        </Link>
        <nav className="admin-nav-links" aria-label="Admin">
          {renderLinks("admin-nav-link")}
        </nav>
        <button type="button" onClick={logout} className="admin-nav-signout" title={email}>
          Sign out
        </button>
        <button
          type="button"
          className="admin-menu-btn"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="admin-menu"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <CloseIcon /> : <MenuIcon />}
        </button>
      </div>
      {open && (
        <nav id="admin-menu" className="admin-menu" aria-label="Admin menu">
          {renderLinks("admin-menu-link")}
          <div className="admin-menu-foot">
            <p className="admin-menu-email">{email}</p>
            <button type="button" onClick={logout} className="admin-menu-link is-signout">Sign out</button>
          </div>
        </nav>
      )}
    </header>
  );
}
