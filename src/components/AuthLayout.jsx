import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import Brand from './Brand.jsx'

function AuthLayout({ children, eyebrow, heading, subtitle }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Brand />
        <Link
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-teal-700"
          to="/"
        >
          <ArrowLeft aria-hidden="true" size={16} />
          Back to home
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-6xl gap-8 px-5 pb-12 pt-5 sm:px-8 lg:grid-cols-2 lg:items-center lg:gap-14 lg:pb-20 lg:pt-10">
        <aside className="relative hidden min-h-[530px] overflow-hidden rounded-3xl bg-[#102a43] p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-12">
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-20 h-80 w-80 rounded-full border border-white/10 bg-teal-400/10"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-36 -left-20 h-96 w-96 rounded-full border border-white/10"
          />
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold tracking-wide text-teal-100">
              <ShieldCheck aria-hidden="true" size={15} />
              A smarter way to commute
            </span>
            <h1 className="mt-8 max-w-md text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
              Your next great commute starts here.
            </h1>
            <p className="mt-5 max-w-sm text-base leading-7 text-slate-300">
              Find your people, share the journey, and make getting to work feel
              a little easier.
            </p>
          </div>
          <div className="relative flex items-center justify-between border-t border-white/15 pt-5 text-sm text-slate-300">
            <span>Made for Hyderabad commuters</span>
            <ArrowRight aria-hidden="true" className="text-teal-300" size={18} />
          </div>
        </aside>

        <section className="mx-auto w-full max-w-lg rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_20px_65px_rgba(16,42,67,0.07)] sm:p-9">
          <div className="mb-7">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-700">
              {eyebrow}
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
              {heading}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{subtitle}</p>
          </div>
          {children}
        </section>
      </main>
      <footer className="mx-auto max-w-6xl px-5 pb-6 text-center text-xs text-slate-400 sm:px-8">
        CommuteMate · Better commutes, together.
      </footer>
    </div>
  )
}

export default AuthLayout
