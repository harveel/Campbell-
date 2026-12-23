import type { Metadata } from "next";
import { CompanyBrand } from "@/components/company-brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { publicSiteUrl } from "@/lib/surface-urls";
import { login } from "./actions";
export const metadata: Metadata = { title: "Staff login", robots: { index: false, follow: false } };
export default async function Login({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  return <main className="staff-login-page min-h-screen px-6 py-10 sm:px-12">
    <div className="staff-login-inner mx-auto flex min-h-[calc(100vh-5rem)] max-w-6xl flex-col justify-between">
      <header className="staff-login-header"><a className="brand login-brand" href={publicSiteUrl} aria-label="Campbell Tech Services Ltd"><CompanyBrand /></a><ThemeToggle /></header>
      <section className="grid items-center gap-16 py-16 md:grid-cols-[1fr_390px]">
        <div className="max-w-xl"><p className="eyebrow">Staff access</p><h1 className="font-[var(--font-space-grotesk)] text-6xl font-medium leading-[.95] tracking-[-.065em] sm:text-8xl">Welcome back.<br />Let&apos;s get to work.</h1><p className="staff-login-copy mt-8 max-w-md text-base leading-7">Manage customers, quotations, invoices, receipts, and portfolio content.</p></div>
        <form className="staff-login-form p-7 sm:p-9" action={login}>
          <p className="mb-2 text-xs font-bold uppercase tracking-[.13em] text-[#d71920]">Staff dashboard</p><h2 className="font-[var(--font-space-grotesk)] text-3xl font-medium tracking-[-.05em]">Sign in to continue</h2>
          {params.error === "invalid" && <p className="mt-5 text-sm" role="alert">Those credentials were not recognized.</p>}
          {params.error === "access" && <p className="mt-5 text-sm" role="alert">Your account has no sections assigned.</p>}
          <label className="mt-8 block text-xs font-semibold" htmlFor="email">Work email</label><input className="mt-2 w-full border-b px-0 py-3 text-sm" id="email" name="email" type="email" autoComplete="username" required />
          <label className="mt-6 block text-xs font-semibold" htmlFor="password">Password</label><input className="mt-2 w-full border-b px-0 py-3 text-sm" id="password" name="password" type="password" autoComplete="current-password" required />
          <button className="staff-login-submit mt-9 flex w-full justify-between px-5 py-4 text-left text-xs font-semibold" type="submit">Enter workspace <span>→</span></button>
          <a className="staff-login-return mt-5 block text-center text-xs underline" href={publicSiteUrl}>Return to website</a>
        </form>
      </section><p className="staff-login-footer text-xs">Authorized staff only · Campbell Tech Services Ltd</p>
    </div>
  </main>;
}
