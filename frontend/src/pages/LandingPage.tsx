import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  Cpu,
  CreditCard,
  GraduationCap,
  Layers,
  Lock,
  Pause,
  Play,
  ShieldCheck,
  Smartphone,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "@/context/AuthContext";
import { IS_DEMO_SWITCH_ENABLED } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/educore";

const BASE = import.meta.env.BASE_URL;

interface DemoShowcaseItem {
  id: string;
  tag: string;
  title: string;
  subtitle: string;
  gif: string;
  isMobile?: boolean;
  role: UserRole;
  highlights: string[];
}

const DEMO_SHOWCASES: DemoShowcaseItem[] = [
  {
    id: "admin",
    tag: "01 • School Admin & ERP",
    title: "Command every campus metric from one glass console.",
    subtitle:
      "School Admins onboard teachers & students with ready credentials, manage fee receipts, PF/TDS payroll, and toggle Light/Dark mode.",
    gif: `${BASE}demos/admin-analytics.gif`,
    role: "school_admin",
    highlights: [
      "Onboard Teachers & Students with instant credentials",
      "Append-only fee receipts, PF/TDS payroll & audit logs",
      "OR-Tools conflict-free weekly timetable scheduling",
    ],
  },
  {
    id: "student",
    tag: "02 • Scoped AI Tutor & Quizzes",
    title: "Syllabus-locked Gemini 2.5 Flash that never hallucinates off-curriculum.",
    subtitle:
      "Students ask doubts grounded strictly in their teacher's uploaded notes and generate 5-question practice quizzes with instant explanations and mastery scores.",
    gif: `${BASE}demos/student-ai-quiz.gif`,
    role: "student",
    highlights: [
      "Strict (school_id + class_id + subject_id) pgvector isolation",
      "1-tap 5-question practice quizzes & topic mastery tracking",
      "Cited syllabus chunks with cosine similarity scores",
    ],
  },
  {
    id: "platform",
    tag: "03 • Platform Administrator & AI Copilot",
    title: "Add new schools, provision School Admins, and inspect any campus live.",
    subtitle:
      "Platform Administrators onboard entire schools in seconds, issue School Admin credentials, or ask the Personal RAG Copilot across every tenant.",
    gif: `${BASE}demos/parent-copilot.gif`,
    role: "administrator",
    highlights: [
      "Create new school tenants & provision School Admin credentials",
      "Jump seamlessly into any school's live ERP workspace",
      "Floating Personal RAG Copilot scoped to platform telemetry",
    ],
  },
  {
    id: "ios",
    tag: "04 • Native-Grade iOS & Mobile PWA",
    title: "Designed for thumbs, safe areas, and Safari on iPhone.",
    subtitle:
      "Install straight to iOS or Android Home Screen. Mark whole-class attendance in one tap, inspect day-by-day timetables, and toggle Dark Mode effortlessly.",
    gif: `${BASE}demos/ios-mobile.gif`,
    isMobile: true,
    role: "teacher",
    highlights: [
      "iOS frosted bottom tab bar, 16px zoom-free inputs & notch padding",
      "Offline service worker caching for timetables & study notes",
      "1-tap Mark All Present, board photo OCR & AI homework grading",
    ],
  },
];

const ROLE_CARDS: Array<{
  role: UserRole;
  title: string;
  headline: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  perks: string[];
}> = [
  {
    role: "administrator",
    title: "Administrator (Platform)",
    headline: "Add schools, issue credentials, govern everything.",
    desc: "Built for Kendra Labs & deployment owners: onboard new schools, create School Admin credentials, and inspect or operate any tenant ERP.",
    icon: ShieldCheck,
    perks: ["Onboard Multi-Tenant Schools", "Provision School Admin Logins", "Cross-School Telemetry & Audit"],
  },
  {
    role: "school_admin",
    title: "School Admin",
    headline: "Trained campus operator with full school control.",
    desc: "Maintains their assigned school's ERP end-to-end: add teachers & students with credentials, collect fees, run PF/TDS payroll, and solve timetables.",
    icon: Building2,
    perks: ["Add Teachers & Students", "OR-Tools CP-SAT Timetable", "Immutable Fee & Payroll Ledgers"],
  },
  {
    role: "teacher",
    title: "Teaching Faculty",
    headline: "Less paperwork. More teaching.",
    desc: "1-tap bulk attendance, CBSE auto-graded marks, camera OCR for classroom board notes, AI question paper blueprints, and AI grading assist.",
    icon: BookOpen,
    perks: ["Camera Board Photo OCR", "AI CBSE Paper Generator", "AI Homework Rubric Suggestions"],
  },
  {
    role: "student",
    title: "Students",
    headline: "Your personal syllabus-locked AI study hub.",
    desc: "Browse class notes, solve doubts strictly from teacher materials, take 1-tap practice quizzes, and submit homework from any phone.",
    icon: GraduationCap,
    perks: ["Scoped pgvector AI Tutor", "5-Question Practice Quizzes", "Subject Mastery & Timetable"],
  },
];

const MARQUEE_ITEMS = [
  "Google OR-Tools CP-SAT Timetable",
  "768-dim Scoped pgvector RAG",
  "Gemini 2.5 Flash Vision OCR",
  "Immutable Fee & PF/TDS Payroll Ledgers",
  "iOS Safari Installable PWA",
  "Real-Time Attendance & Marks Alerts",
  "Multi-Campus Trust Analytics",
  "Supabase PostgreSQL Row-Level Security",
];

const ROUTE_BY_ROLE: Record<UserRole, string> = {
  administrator: "/administrator",
  school_admin: "/school-admin",
  admin: "/school-admin",
  teacher: "/teacher",
  parent: "/parent",
  student: "/student",
};

function Reveal({
  children,
  className,
  delayMs = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14, rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={cn(
        "transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform",
        visible ? "translate-y-0 scale-100 opacity-100 blur-0" : "translate-y-7 scale-[0.98] opacity-0 blur-[2px]",
        className,
      )}
    >
      {children}
    </div>
  );
}

function CountUp({ to, suffix = "", duration = 1100 }: { to: number; suffix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [value, setValue] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !started.current) {
          started.current = true;
          const t0 = performance.now();
          const tick = (now: number) => {
            const p = Math.min((now - t0) / duration, 1);
            const eased = 1 - Math.pow(1 - p, 3);
            setValue(Math.round(to * eased));
            if (p < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [to, duration]);

  return (
    <span ref={ref}>
      {value}
      {suffix}
    </span>
  );
}

function SpotlightCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const [spot, setSpot] = useState({ x: 0, y: 0, active: false });

  return (
    <div
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setSpot({ x: e.clientX - r.left, y: e.clientY - r.top, active: true });
      }}
      onMouseLeave={() => setSpot((s) => ({ ...s, active: false }))}
      className={cn("relative overflow-hidden", className)}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity: spot.active ? 1 : 0,
          background: `radial-gradient(360px circle at ${spot.x}px ${spot.y}px, rgba(59,130,246,0.16), transparent 65%)`,
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

export function LandingPage() {
  const { user, switchDevRole } = useAuth();
  const navigate = useNavigate();
  const [activeDemoId, setActiveDemoId] = useState<string>("admin");
  const [autoCycle, setAutoCycle] = useState(true);
  const [launchingRole, setLaunchingRole] = useState<UserRole | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [showMobileDock, setShowMobileDock] = useState(false);

  const activeDemo = DEMO_SHOWCASES.find((d) => d.id === activeDemoId) ?? DEMO_SHOWCASES[0];

  // Smooth scroll progress & mobile sticky CTA trigger
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY;
        const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
        setScrollProgress(Math.min(Math.max(y / maxScroll, 0), 1));
        setShowMobileDock(y > 320);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Gentle auto-cycle across the 4 live cursor demos
  useEffect(() => {
    if (!autoCycle) return;
    const timer = window.setInterval(() => {
      setActiveDemoId((prev) => {
        const idx = DEMO_SHOWCASES.findIndex((d) => d.id === prev);
        return DEMO_SHOWCASES[(idx + 1) % DEMO_SHOWCASES.length].id;
      });
    }, 8500);
    return () => window.clearInterval(timer);
  }, [autoCycle]);

  const handleOpenRole = async (role: UserRole) => {
    if (IS_DEMO_SWITCH_ENABLED) {
      setLaunchingRole(role);
      try {
        await switchDevRole(role);
        navigate(ROUTE_BY_ROLE[role]);
      } finally {
        setLaunchingRole(null);
      }
      return;
    }
    navigate("/login");
  };

  return (
    <div className="min-h-[100dvh] bg-[#050507] text-zinc-100 selection:bg-blue-500/30">
      {/* Apple-Style Sticky Frosted Glass Sub-Nav + Scroll Progress Hairline */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#050507]/80 backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="absolute bottom-0 left-0 h-[2px] bg-gradient-to-r from-blue-500 via-indigo-400 to-emerald-400 transition-[width] duration-100"
          style={{ width: `${scrollProgress * 100}%` }}
        />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a href="#top" className="group flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm transition-transform duration-300 group-hover:scale-105">
              <GraduationCap className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <span className="text-sm font-semibold tracking-tight text-white">EduCore</span>
              <span className="ml-1.5 hidden text-[11px] font-medium text-zinc-400 sm:inline">
                by Kendra Labs
              </span>
            </div>
          </a>

          <nav className="hidden items-center gap-6 text-xs font-medium text-zinc-400 md:flex">
            <a href="#demos" className="transition-colors hover:text-white">
              Live Demos
            </a>
            <a href="#roles" className="transition-colors hover:text-white">
              4 Workspaces
            </a>
            <a href="#architecture" className="transition-colors hover:text-white">
              Architecture
            </a>
            <a href="#founders" className="transition-colors hover:text-white">
              Kendra Labs
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <button
                type="button"
                onClick={() => navigate(ROUTE_BY_ROLE[user.role])}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200 active:scale-95"
              >
                Open {user.role} App
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate("/login")}
                  className="hidden h-8 items-center rounded-full border border-white/15 px-3.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 sm:inline-flex"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenRole("administrator")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-blue-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-500 active:scale-95"
                >
                  {IS_DEMO_SWITCH_ENABLED ? "Try Live Demo" : "Launch Portal"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* HERO SECTION (Pure Monumental Apple Typography + Interactive Telemetry Dock) */}
      <section id="top" className="relative overflow-hidden px-4 pb-16 pt-16 sm:px-6 sm:pt-24 md:pb-24">
        {/* Subtle architectural dot matrix & breathing aurora spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:radial-gradient(ellipse_65%_55%_at_50%_30%,#000_60%,transparent_100%)]"
        />
        <div
          aria-hidden="true"
          className="animate-glow-breathe pointer-events-none absolute left-1/2 top-0 h-[560px] w-[960px] rounded-full bg-gradient-to-b from-blue-600/25 via-indigo-600/12 to-transparent blur-3xl"
        />

        <div className="relative mx-auto max-w-5xl text-center">
          <div
            style={{ animationDelay: "40ms" }}
            className="animate-apple-fade-up inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1 text-[11px] font-medium text-zinc-300 backdrop-blur-md"
          >
            <Sparkles className="h-3.5 w-3.5 text-blue-400" />
            Kendra Labs presents EduCore 2.0 • Built for Indian CBSE &amp; ICSE Schools
          </div>

          <h1
            style={{ animationDelay: "130ms" }}
            className="animate-apple-fade-up mx-auto mt-7 max-w-4xl text-4xl font-semibold tracking-tight text-white sm:text-6xl lg:text-[4.8rem] lg:leading-[1.03]"
          >
            School Intelligence.{" "}
            <span className="animate-gradient-text bg-gradient-to-r from-blue-400 via-indigo-300 to-emerald-300 bg-clip-text text-transparent">
              Reimagined.
            </span>
          </h1>

          <p
            style={{ animationDelay: "220ms" }}
            className="animate-apple-fade-up mx-auto mt-6 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-xl"
          >
            One multi-tenant ERP &amp; scoped AI-Native LMS unifying Administrators, School Admins, Teachers, and
            Students—with immutable ledgers, Google OR-Tools scheduling, and native iOS PWA speed.
          </p>

          <div
            style={{ animationDelay: "310ms" }}
            className="animate-apple-fade-up mt-9 flex flex-wrap items-center justify-center gap-3.5"
          >
            <button
              type="button"
              onClick={() => void handleOpenRole("administrator")}
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-white px-7 text-sm font-semibold text-zinc-950 shadow-[0_0_40px_rgba(255,255,255,0.2)] transition hover:bg-zinc-200 active:scale-95"
            >
              {IS_DEMO_SWITCH_ENABLED ? "Launch Interactive Demo" : "Sign In to Campus"}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <a
              href="#demos"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 bg-white/5 px-7 text-sm font-medium text-white backdrop-blur-md transition hover:border-white/35 hover:bg-white/10 active:scale-95"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Watch Cursor Demos
            </a>
          </div>

          {/* Interactive Apple-Grade Telemetry Bento Dock (replaces duplicate top GIF) */}
          <div
            style={{ animationDelay: "420ms" }}
            className="animate-apple-fade-up mx-auto mt-14 grid max-w-4xl grid-cols-2 gap-3 text-left sm:gap-4 lg:grid-cols-4"
          >
            {[
              {
                label: "OR-Tools Solver",
                value: <CountUp to={0} />,
                suffix: " Conflicts",
                detail: "Conflict-free weekly scheduling",
                accent: "text-emerald-400",
                href: "#architecture",
              },
              {
                label: "Scoped pgvector",
                value: <CountUp to={768} suffix="-dim" />,
                suffix: "",
                detail: "Class & subject isolated AI",
                accent: "text-blue-400",
                href: "#demos",
              },
              {
                label: "Role Workspaces",
                value: <CountUp to={4} />,
                suffix: " Portals",
                detail: "Administrator, School Admin, Teacher, Student",
                accent: "text-indigo-300",
                href: "#roles",
              },
              {
                label: "Mobile Native",
                value: "iOS",
                suffix: " PWA",
                detail: "Safari safe-area & Light/Dark UI",
                accent: "text-zinc-100",
                href: "#demos",
              },
            ].map((stat) => (
              <a key={stat.label} href={stat.href} className="group block">
                <SpotlightCard className="h-full rounded-2xl border border-white/10 bg-zinc-950/85 p-4 backdrop-blur-md transition-all duration-300 group-hover:-translate-y-1 group-hover:border-white/25">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    {stat.label}
                  </p>
                  <p className={cn("mt-1.5 text-2xl font-semibold tracking-tight", stat.accent)}>
                    {stat.value}
                    <span className="text-sm font-medium text-zinc-300">{stat.suffix}</span>
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">{stat.detail}</p>
                </SpotlightCard>
              </a>
            ))}
          </div>

          <a
            href="#demos"
            aria-label="Scroll to interactive walkthroughs"
            className="animate-float-slow mt-12 inline-flex flex-col items-center gap-1 text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-300"
          >
            <span>Scroll to see live product demos</span>
            <ChevronDown className="h-4 w-4" />
          </a>
        </div>
      </section>

      {/* KINETIC CAPABILITY MARQUEE */}
      <div className="overflow-hidden border-y border-white/10 bg-zinc-950 py-3.5">
        <div className="animate-marquee items-center gap-8 text-xs font-medium tracking-wide text-zinc-400">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
            <span key={idx} className="inline-flex shrink-0 items-center gap-3">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
              <span>{item}</span>
            </span>
          ))}
        </div>
      </div>

      {/* INTERACTIVE DEMO GALLERY WITH CURSOR RECORDINGS (#demos) */}
      <section id="demos" className="bg-black px-4 py-20 sm:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <Reveal className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-400">
                Interactive Walkthroughs
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                See every feature in motion.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-zinc-400 sm:text-base">
                Real screen captures recorded directly from EduCore with live cursor interactions—no static mockups.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAutoCycle((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10"
            >
              {autoCycle ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {autoCycle ? "Auto-Cycle On" : "Auto-Cycle Paused"}
            </button>
          </Reveal>

          {/* Interactive Apple-style Chapter Selector Pills */}
          <div className="no-scrollbar touch-scroll mt-8 flex gap-2 overflow-x-auto pb-2">
            {DEMO_SHOWCASES.map((item) => {
              const selected = item.id === activeDemo.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveDemoId(item.id);
                    setAutoCycle(false);
                  }}
                  className={cn(
                    "shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition-all duration-300 active:scale-95",
                    selected
                      ? "border-white bg-white text-zinc-950 shadow-sm"
                      : "border-white/15 bg-zinc-900/80 text-zinc-300 hover:border-white/30 hover:text-white",
                  )}
                >
                  {item.tag}
                </button>
              );
            })}
          </div>

          {/* Active Demo Stage with keyed transition */}
          <div className="mt-8 grid items-center gap-8 rounded-[28px] border border-white/10 bg-zinc-950/90 p-5 sm:p-8 lg:grid-cols-12">
            <div key={`${activeDemo.id}-text`} className="animate-apple-fade-up space-y-5 lg:col-span-5">
              <span className="inline-block rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-[11px] font-semibold text-blue-300">
                {activeDemo.tag}
              </span>
              <h3 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {activeDemo.title}
              </h3>
              <p className="text-sm leading-relaxed text-zinc-400">{activeDemo.subtitle}</p>
              <ul className="space-y-2.5 text-xs text-zinc-300 sm:text-sm">
                {activeDemo.highlights.map((hl) => (
                  <li key={hl} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{hl}</span>
                  </li>
                ))}
              </ul>
              <div className="pt-2">
                <button
                  type="button"
                  disabled={launchingRole === activeDemo.role}
                  onClick={() => void handleOpenRole(activeDemo.role)}
                  className="group inline-flex h-10 items-center gap-2 rounded-full bg-blue-600 px-5 text-xs font-semibold text-white transition hover:bg-blue-500 active:scale-95"
                >
                  {launchingRole === activeDemo.role
                    ? "Launching..."
                    : `Open Live ${activeDemo.role.charAt(0).toUpperCase() + activeDemo.role.slice(1)} Workspace`}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>

            <div key={`${activeDemo.id}-media`} className="animate-apple-scale-in flex justify-center lg:col-span-7">
              {activeDemo.isMobile ? (
                <div className="w-[290px] rounded-[42px] border-[4px] border-zinc-700 bg-zinc-900 p-2.5 shadow-[0_24px_80px_rgba(59,130,246,0.22)]">
                  <div className="mx-auto mb-2 h-5 w-24 rounded-full bg-black" />
                  <div className="overflow-hidden rounded-[30px] border border-white/10 bg-black">
                    <img src={activeDemo.gif} alt={activeDemo.title} className="w-full object-cover" />
                  </div>
                </div>
              ) : (
                <div className="w-full overflow-hidden rounded-2xl border border-white/15 bg-zinc-900 shadow-2xl">
                  <img src={activeDemo.gif} alt={activeDemo.title} className="w-full object-cover" />
                </div>
              )}
            </div>
          </div>

          {/* Mini 3-up Preview Strip */}
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {DEMO_SHOWCASES.filter((d) => d.id !== activeDemo.id).map((item, idx) => (
              <Reveal key={item.id} delayMs={idx * 90}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveDemoId(item.id);
                    setAutoCycle(false);
                  }}
                  className="group w-full overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 p-4 text-left transition-all duration-300 hover:-translate-y-1 hover:border-white/25"
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold text-blue-400">
                    <span>{item.tag}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-sm font-semibold text-white">{item.title}</p>
                  <div className="mt-3 h-36 overflow-hidden rounded-xl border border-white/10 bg-zinc-900">
                    <img
                      src={item.gif}
                      alt={item.title}
                      className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </div>
                </button>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ALABASTER SECTION — 4 ROLE WORKSPACES (#roles) */}
      <section id="roles" className="bg-[#f5f5f7] px-4 py-20 text-zinc-950 sm:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <Reveal className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">
              Four Dedicated Workspaces
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-5xl">
              Tailored for every person on campus.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 sm:text-base">
              Enforced end-to-end by FastAPI RBAC and Supabase Row-Level Security so each persona sees only what
              belongs to them. Click any card to preview it live.
            </p>
          </Reveal>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ROLE_CARDS.map((card, idx) => {
              const Icon = card.icon;
              return (
                <Reveal key={card.role} delayMs={idx * 90}>
                  <div className="group flex h-full flex-col justify-between rounded-3xl border border-zinc-200/80 bg-white p-6 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:shadow-xl">
                    <div>
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 transition-transform duration-300 group-hover:scale-110">
                        <Icon className="h-5 w-5" />
                      </div>
                      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                        {card.title}
                      </p>
                      <h3 className="mt-1 text-lg font-semibold tracking-tight text-zinc-950">
                        {card.headline}
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-zinc-600">{card.desc}</p>
                      <ul className="mt-4 space-y-1.5 border-t border-zinc-100 pt-3 text-xs text-zinc-700">
                        {card.perks.map((p) => (
                          <li key={p} className="flex items-center gap-2">
                            <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                            {p}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleOpenRole(card.role)}
                      className="mt-6 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-zinc-950 text-xs font-semibold text-white transition hover:bg-blue-600 active:scale-95"
                    >
                      {IS_DEMO_SWITCH_ENABLED ? `Preview ${card.role}` : "Sign In"}
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* APPLE BENTO ARCHITECTURE GRID WITH ANIMATED COUNTERS (#architecture) */}
      <section id="architecture" className="bg-white px-4 py-20 text-zinc-950 sm:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <Reveal className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">
              Engineering &amp; AI Core
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-5xl">
              Built like enterprise software. Feels like iOS.
            </h2>
          </Reveal>

          <div className="mt-12 grid gap-4 md:grid-cols-6">
            <Reveal delayMs={40} className="md:col-span-4">
              <div className="flex h-full flex-col justify-between rounded-3xl border border-zinc-200 bg-[#f5f5f7] p-7 transition-shadow duration-300 hover:shadow-lg">
                <div>
                  <Cpu className="h-7 w-7 text-blue-600" />
                  <h3 className="mt-4 text-2xl font-semibold tracking-tight">
                    Google OR-Tools CP-SAT Timetable Engine
                  </h3>
                  <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-600">
                    Constraint-programming optimization generates weekly class and teacher schedules with strictly zero
                    double-bookings—published instantaneously to teachers, students, and parents.
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap gap-2 text-xs font-semibold text-zinc-800">
                  <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">0 Teacher Clashes</span>
                  <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">0 Class Clashes</span>
                  <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">
                    <CountUp to={24} suffix="+" /> Auto-Solved Slots
                  </span>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={120} className="md:col-span-2">
              <SpotlightCard className="h-full rounded-3xl bg-zinc-950 p-7 text-white transition-transform duration-300 hover:-translate-y-0.5">
                <div className="flex h-full flex-col justify-between">
                  <div>
                    <Lock className="h-7 w-7 text-emerald-400" />
                    <h3 className="mt-4 text-xl font-semibold tracking-tight">100% Scoped pgvector RAG</h3>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                      Every embedded chunk carries <code className="text-zinc-200">school_id</code>,{" "}
                      <code className="text-zinc-200">class_id</code>, and{" "}
                      <code className="text-zinc-200">subject_id</code>—zero cross-grade leakage.
                    </p>
                  </div>
                  <p className="mt-6 text-3xl font-semibold text-emerald-400">
                    <CountUp to={768} suffix="-dim" />
                  </p>
                </div>
              </SpotlightCard>
            </Reveal>

            <Reveal delayMs={180} className="md:col-span-2">
              <div className="flex h-full flex-col justify-between rounded-3xl border border-zinc-200 bg-zinc-50 p-7 transition-shadow duration-300 hover:shadow-lg">
                <div>
                  <CreditCard className="h-7 w-7 text-blue-600" />
                  <h3 className="mt-4 text-xl font-semibold tracking-tight">Immutable Ledgers</h3>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                    Append-only <code className="font-mono">fee_transactions</code>,{" "}
                    <code className="font-mono">payroll_records</code>, and{" "}
                    <code className="font-mono">audit_logs</code>—plus ReportLab PDF receipts &amp; payslips.
                  </p>
                </div>
                <p className="mt-6 text-sm font-semibold text-zinc-900">
                  <CountUp to={7} /> RLS SQL Migrations
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={240} className="md:col-span-4">
              <SpotlightCard className="h-full rounded-3xl bg-gradient-to-br from-blue-600 to-indigo-700 p-7 text-white transition-transform duration-300 hover:-translate-y-0.5">
                <div className="flex h-full flex-col justify-between">
                  <div>
                    <Camera className="h-7 w-7 text-blue-100" />
                    <h3 className="mt-4 text-2xl font-semibold tracking-tight">
                      Gemini 2.5 Flash Multimodal Suite
                    </h3>
                    <p className="mt-2 max-w-xl text-sm leading-relaxed text-blue-100">
                      Board-photo OCR for teachers, CBSE blueprint question papers with marking schemes, 5-question
                      practice quizzes, AI assignment grading suggestions, and a floating Personal RAG Copilot.
                    </p>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-2 text-xs font-medium">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">
                      <Bot className="h-3.5 w-3.5" /> Role Copilot
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">
                      <BarChart3 className="h-3.5 w-3.5" /> Live Recharts
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">
                      <Smartphone className="h-3.5 w-3.5" /> iOS Installable PWA
                    </span>
                  </div>
                </div>
              </SpotlightCard>
            </Reveal>
          </div>
        </div>
      </section>

      {/* WHY SCHOOLS SWITCH TO EDUCORE (COMPARISON SECTION) */}
      <section className="border-t border-zinc-200 bg-[#f5f5f7] px-4 py-20 text-zinc-950 sm:px-6 md:py-24">
        <div className="mx-auto max-w-5xl">
          <Reveal className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">
              Why Schools Switch
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl">
              Built to replace fragmented campus tools.
            </h2>
          </Reveal>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <Reveal delayMs={60}>
              <div className="h-full rounded-3xl border border-zinc-200 bg-white p-7">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Legacy Spreadsheets &amp; Generic ERPs
                </p>
                <ul className="mt-5 space-y-3.5 text-sm text-zinc-600">
                  {[
                    "Manual timetable scheduling taking days with teacher overlaps",
                    "Mutable Excel fee sheets prone to silent overwrites",
                    "Generic chatbots giving off-syllabus answers to students",
                    "Desktop-only portals unusable on parents' phones",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>

            <Reveal delayMs={140}>
              <div className="h-full rounded-3xl border border-blue-600/20 bg-zinc-950 p-7 text-white shadow-xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                  EduCore by Kendra Labs
                </p>
                <ul className="mt-5 space-y-3.5 text-sm text-zinc-200">
                  {[
                    "Google OR-Tools generates zero-conflict schedules in seconds",
                    "Append-only fee, payroll & audit ledgers with official PDFs",
                    "pgvector AI Tutor & Quizzes locked to each class and subject",
                    "iOS Safari PWA with Light/Dark mode & instant parent alerts",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* FOUNDERS & COMPANY SECTION (#founders) */}
      <section id="founders" className="border-t border-white/10 bg-[#050507] px-4 py-20 text-white sm:px-6 md:py-28">
        <div className="mx-auto max-w-5xl">
          <Reveal className="text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1 text-[11px] font-medium text-zinc-300">
              <Building2 className="h-3.5 w-3.5 text-blue-400" />
              Kendra Labs
            </div>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-5xl">
              Crafted by two builders obsessed with Indian schools.
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
              We founded <strong className="text-white">Kendra Labs</strong> to unify school finance, academics,
              timetable optimization, and scoped AI tutoring into a single fast product schools love using on any
              device.
            </p>
          </Reveal>

          <div className="mt-12 grid gap-5 sm:grid-cols-2">
            <Reveal delayMs={80}>
              <SpotlightCard className="h-full rounded-3xl border border-white/10 bg-zinc-950 p-7 transition-transform duration-300 hover:-translate-y-1">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-lg font-bold text-white shadow-md">
                    MR
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-white">Manish Ramlani</h3>
                    <p className="text-xs font-medium text-blue-400">Co-Founder • Kendra Labs</p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-zinc-400">
                  Architecting EduCore&apos;s multi-tenant backend, immutable financial ledgers, PostgreSQL Row-Level
                  Security, OR-Tools scheduling engine, and scoped Gemini RAG pipelines.
                </p>
              </SpotlightCard>
            </Reveal>

            <Reveal delayMs={180}>
              <SpotlightCard className="h-full rounded-3xl border border-white/10 bg-zinc-950 p-7 transition-transform duration-300 hover:-translate-y-1">
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-lg font-bold text-white shadow-md">
                    DT
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold text-white">Dev Tekwani</h3>
                    <p className="text-xs font-medium text-emerald-400">Co-Founder • Kendra Labs</p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-zinc-400">
                  Driving product experience, iOS-first PWA design, interactive school workflows, campus trust
                  telemetry, and real-world adoption across Indian CBSE &amp; ICSE institutions.
                </p>
              </SpotlightCard>
            </Reveal>
          </div>

          {/* Final Apple-Style CTA Banner */}
          <Reveal delayMs={120}>
            <SpotlightCard className="mt-14 rounded-[28px] border border-white/15 bg-gradient-to-b from-zinc-900 to-zinc-950 p-8 text-center sm:p-12">
              <Layers className="mx-auto h-8 w-8 text-blue-400" />
              <h3 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-4xl">
                Experience EduCore live right now.
              </h3>
              <p className="mx-auto mt-3 max-w-xl text-sm text-zinc-400">
                Jump directly into the Administrator, School Admin, Teacher, or Student workspace—no setup required.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                {(
                  [
                    { role: "administrator" as UserRole, label: "Administrator" },
                    { role: "school_admin" as UserRole, label: "School Admin" },
                    { role: "teacher" as UserRole, label: "Teacher" },
                    { role: "student" as UserRole, label: "Student" },
                  ]
                ).map((item) => (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => void handleOpenRole(item.role)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-5 text-xs font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:border-white hover:bg-white hover:text-zinc-950 active:scale-95"
                  >
                    <Award className="h-3.5 w-3.5" />
                    Enter as {item.label}
                  </button>
                ))}
              </div>
            </SpotlightCard>
          </Reveal>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-black px-4 py-8 pb-24 text-xs text-zinc-500 sm:px-6 md:pb-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <p>
            © {new Date().getFullYear()} <strong className="text-zinc-300">Kendra Labs</strong> — Founded by Manish
            Ramlani &amp; Dev Tekwani.
          </p>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => navigate("/login")} className="hover:text-zinc-300">
              Campus Sign In
            </button>
            <a href="#demos" className="hover:text-zinc-300">
              Live GIFs
            </a>
            <a href="#architecture" className="hover:text-zinc-300">
              Security &amp; RLS
            </a>
          </div>
        </div>
      </footer>

      {/* Mobile Sticky Bottom CTA Dock (appears on scroll on mobile) */}
      <div
        className={cn(
          "fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-50 flex items-center justify-between gap-3 rounded-2xl border border-white/15 bg-zinc-900/90 px-4 py-2.5 shadow-2xl backdrop-blur-xl transition-all duration-300 md:hidden",
          showMobileDock ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0",
        )}
      >
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white">EduCore by Kendra Labs</p>
          <p className="truncate text-[10px] text-zinc-400">4 Roles • AI LMS • ERP</p>
        </div>
        <button
          type="button"
          onClick={() => void handleOpenRole("administrator")}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-zinc-950 active:scale-95"
        >
          {IS_DEMO_SWITCH_ENABLED ? "Try Live" : "Sign In"}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
