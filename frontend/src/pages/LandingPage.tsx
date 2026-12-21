import { useState } from "react";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  Camera,
  CheckCircle2,
  Cpu,
  CreditCard,
  GraduationCap,
  Layers,
  Lock,
  Play,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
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
    tag: "01 • Administration & Trust",
    title: "Command every campus metric from one glass console.",
    subtitle:
      "Switch seamlessly between live fee collection charts, class strength, multi-campus trust comparisons, immutable audit logs, and Light/Dark mode.",
    gif: `${BASE}demos/admin-analytics.gif`,
    role: "admin",
    highlights: [
      "Interactive Fee Ledger & Section Strength graphs",
      "Append-only fee receipts, PF/TDS payroll & audit logs",
      "Multi-campus trust analytics & cutover readiness checks",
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
    id: "parent",
    tag: "03 • Parent Insights & AI Copilot",
    title: "Proactive parent clarity, plus a role-aware AI Copilot in every corner.",
    subtitle:
      "Parents review subject deltas, attendance distribution, and fee receipts—or ask the Personal RAG Copilot anything about their linked child.",
    gif: `${BASE}demos/parent-copilot.gif`,
    role: "parent",
    highlights: [
      "Gemini AI Trajectory Analyzer & home-study plans",
      "Real-time attendance, marks & fee due notifications",
      "Floating Personal RAG Copilot scoped to authorized records",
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
    role: "admin",
    title: "Principal & Admin",
    headline: "Zero-conflict operations & immutable finance.",
    desc: "Generate conflict-free weekly timetables with Google OR-Tools, process PF/TDS/LOP payroll, track fees, and audit every campus.",
    icon: ShieldCheck,
    perks: ["OR-Tools CP-SAT Solver", "Immutable Fee & Payroll Ledgers", "Multi-Campus Trust & Audit"],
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
    role: "parent",
    title: "Parents & Guardians",
    headline: "Every milestone, fee receipt, and insight live.",
    desc: "Monitor attendance alerts, download official PDF report cards & fee receipts, chat directly with teachers, and run AI trajectory plans.",
    icon: Users,
    perks: ["AI Performance Trajectory", "Official PDF Fee Receipts", "Direct Teacher Messaging"],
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

const ROUTE_BY_ROLE: Record<UserRole, string> = {
  admin: "/admin",
  teacher: "/teacher",
  parent: "/parent",
  student: "/student",
};

export function LandingPage() {
  const { user, switchDevRole } = useAuth();
  const navigate = useNavigate();
  const [activeDemoId, setActiveDemoId] = useState<string>("admin");
  const [launchingRole, setLaunchingRole] = useState<UserRole | null>(null);

  const activeDemo = DEMO_SHOWCASES.find((d) => d.id === activeDemoId) ?? DEMO_SHOWCASES[0];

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
      {/* Apple-Style Sticky Frosted Glass Sub-Nav */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#050507]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a href="#top" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm">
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
                  onClick={() => void handleOpenRole("admin")}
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

      {/* HERO SECTION (Apple iPhone Pro Obsidian Aesthetic) */}
      <section id="top" className="relative overflow-hidden px-4 pb-20 pt-14 sm:px-6 sm:pt-20 md:pb-28">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-gradient-to-b from-blue-600/20 via-indigo-600/10 to-transparent blur-3xl"
        />

        <div className="relative mx-auto max-w-5xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1 text-[11px] font-medium text-zinc-300 backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-blue-400" />
            Kendra Labs presents EduCore 2.0 • Built for Indian CBSE &amp; ICSE Schools
          </div>

          <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-semibold tracking-tight text-white sm:text-6xl lg:text-[4.5rem] lg:leading-[1.04]">
            School Intelligence.{" "}
            <span className="bg-gradient-to-r from-blue-400 via-indigo-300 to-emerald-300 bg-clip-text text-transparent">
              Reimagined.
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            One multi-tenant ERP &amp; scoped AI-Native LMS unifying Principals, Teachers, Parents, and Students—with
            immutable ledgers, Google OR-Tools scheduling, and native iOS PWA speed.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void handleOpenRole("admin")}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-zinc-950 shadow-lg transition hover:bg-zinc-200 active:scale-95"
            >
              {IS_DEMO_SWITCH_ENABLED ? "Launch Interactive Demo" : "Sign In to Campus"}
              <ArrowRight className="h-4 w-4" />
            </button>
            <a
              href="#demos"
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/5 px-6 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/10"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Watch Live Product GIFs
            </a>
          </div>

          {/* Hero Titanium Device Showcase */}
          <div className="mt-14">
            <div className="mx-auto max-w-5xl rounded-[24px] border border-white/15 bg-gradient-to-b from-zinc-800/80 to-zinc-950/90 p-2 shadow-[0_32px_100px_rgba(37,99,235,0.22)] sm:p-3">
              <div className="flex items-center justify-between rounded-t-2xl border-b border-white/10 bg-zinc-900/90 px-4 py-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-600" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-600" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-600" />
                </div>
                <span className="rounded-md bg-white/5 px-3 py-0.5 font-mono text-[11px] text-zinc-400">
                  educore.kendralabs.in — Live Interactive Capture
                </span>
                <span className="text-[11px] font-medium text-emerald-400">● Live</span>
              </div>
              <div className="overflow-hidden rounded-b-2xl bg-zinc-950">
                <img
                  src={`${BASE}demos/admin-analytics.gif`}
                  alt="EduCore live cursor walkthrough of admin charts, trust view, and dark mode"
                  className="w-full object-cover"
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-400">
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                Zero-Conflict OR-Tools Timetable
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                Scoped pgvector AI Tutor &amp; Quizzes
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                iOS Safari PWA + Light/Dark Mode
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE DEMO GALLERY WITH CURSOR RECORDINGS (#demos) */}
      <section id="demos" className="border-t border-white/10 bg-black px-4 py-20 sm:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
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

          {/* Interactive Apple-style Chapter Selector Pills */}
          <div className="no-scrollbar touch-scroll mt-8 flex gap-2 overflow-x-auto pb-2">
            {DEMO_SHOWCASES.map((item) => {
              const selected = item.id === activeDemo.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveDemoId(item.id)}
                  className={cn(
                    "shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition-all active:scale-95",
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

          {/* Active Demo Stage */}
          <div className="mt-8 grid items-center gap-8 rounded-[28px] border border-white/10 bg-zinc-950/90 p-5 sm:p-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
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
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-blue-600 px-5 text-xs font-semibold text-white transition hover:bg-blue-500 active:scale-95"
                >
                  {launchingRole === activeDemo.role
                    ? "Launching..."
                    : `Open Live ${activeDemo.role.charAt(0).toUpperCase() + activeDemo.role.slice(1)} Workspace`}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex justify-center lg:col-span-7">
              {activeDemo.isMobile ? (
                /* Realistic iPhone Titanium Frame */
                <div className="w-[290px] rounded-[42px] border-[4px] border-zinc-700 bg-zinc-900 p-2.5 shadow-[0_24px_80px_rgba(59,130,246,0.22)]">
                  <div className="mx-auto mb-2 h-5 w-24 rounded-full bg-black" />
                  <div className="overflow-hidden rounded-[30px] border border-white/10 bg-black">
                    <img
                      src={activeDemo.gif}
                      alt={activeDemo.title}
                      className="w-full object-cover"
                    />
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
            {DEMO_SHOWCASES.filter((d) => d.id !== activeDemo.id).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveDemoId(item.id)}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 p-4 text-left transition hover:border-white/25"
              >
                <div className="flex items-center justify-between text-[11px] font-semibold text-blue-400">
                  <span>{item.tag}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
                <p className="mt-1.5 line-clamp-1 text-sm font-semibold text-white">{item.title}</p>
                <div className="mt-3 h-36 overflow-hidden rounded-xl border border-white/10 bg-zinc-900">
                  <img src={item.gif} alt={item.title} className="h-full w-full object-cover object-top" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ALABASTER SECTION — 4 ROLE WORKSPACES (#roles) */}
      <section id="roles" className="bg-[#f5f5f7] px-4 py-20 text-zinc-950 sm:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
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
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.role}
                  className="flex flex-col justify-between rounded-3xl border border-zinc-200/80 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600">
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
                    className="mt-6 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-zinc-950 text-xs font-semibold text-white transition hover:bg-zinc-800 active:scale-95"
                  >
                    {IS_DEMO_SWITCH_ENABLED ? `Preview ${card.role}` : "Sign In"}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* APPLE BENTO ARCHITECTURE GRID (#architecture) */}
      <section id="architecture" className="bg-white px-4 py-20 text-zinc-950 sm:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">
              Engineering &amp; AI Core
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-5xl">
              Built like enterprise software. Feels like iOS.
            </h2>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-6">
            <div className="flex flex-col justify-between rounded-3xl border border-zinc-200 bg-[#f5f5f7] p-7 md:col-span-4">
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
                <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">Sub-second Solve</span>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-3xl bg-zinc-950 p-7 text-white md:col-span-2">
              <div>
                <Lock className="h-7 w-7 text-emerald-400" />
                <h3 className="mt-4 text-xl font-semibold tracking-tight">100% Scoped pgvector RAG</h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  Every embedded chunk carries <code className="text-zinc-200">school_id</code>,{" "}
                  <code className="text-zinc-200">class_id</code>, and{" "}
                  <code className="text-zinc-200">subject_id</code>—zero cross-grade or cross-tenant leakage.
                </p>
              </div>
              <p className="mt-6 text-3xl font-semibold text-emerald-400">768-dim</p>
            </div>

            <div className="flex flex-col justify-between rounded-3xl border border-zinc-200 bg-zinc-50 p-7 md:col-span-2">
              <div>
                <CreditCard className="h-7 w-7 text-blue-600" />
                <h3 className="mt-4 text-xl font-semibold tracking-tight">Immutable Ledgers</h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                  Append-only <code className="font-mono">fee_transactions</code>,{" "}
                  <code className="font-mono">payroll_records</code>, and{" "}
                  <code className="font-mono">audit_logs</code>—plus ReportLab PDF receipts &amp; payslips.
                </p>
              </div>
              <p className="mt-6 text-xs font-semibold text-zinc-900">PF • TDS • LOP Compliant</p>
            </div>

            <div className="flex flex-col justify-between rounded-3xl bg-gradient-to-br from-blue-600 to-indigo-700 p-7 text-white md:col-span-4">
              <div>
                <Camera className="h-7 w-7 text-blue-100" />
                <h3 className="mt-4 text-2xl font-semibold tracking-tight">
                  Gemini 2.5 Flash Multimodal Suite
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-blue-100">
                  Board-photo OCR for teachers, CBSE blueprint question papers with marking schemes, 5-question practice
                  quizzes, AI assignment grading suggestions, and a floating Personal RAG Copilot.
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
          </div>
        </div>
      </section>

      {/* FOUNDERS & COMPANY SECTION (#founders) */}
      <section id="founders" className="border-t border-white/10 bg-[#050507] px-4 py-20 text-white sm:px-6 md:py-28">
        <div className="mx-auto max-w-5xl">
          <div className="text-center">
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
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2">
            <div className="rounded-3xl border border-white/10 bg-zinc-950 p-7">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-lg font-bold text-white">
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
            </div>

            <div className="rounded-3xl border border-white/10 bg-zinc-950 p-7">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-lg font-bold text-white">
                  DT
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-white">Dev Tekwani</h3>
                  <p className="text-xs font-medium text-emerald-400">Co-Founder • Kendra Labs</p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-zinc-400">
                Driving product experience, iOS-first PWA design, interactive school workflows, campus trust telemetry,
                and real-world adoption across Indian CBSE &amp; ICSE institutions.
              </p>
            </div>
          </div>

          {/* Final Apple-Style CTA Banner */}
          <div className="mt-14 rounded-[28px] border border-white/15 bg-gradient-to-b from-zinc-900 to-zinc-950 p-8 text-center sm:p-12">
            <Layers className="mx-auto h-8 w-8 text-blue-400" />
            <h3 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-4xl">
              Experience EduCore live right now.
            </h3>
            <p className="mx-auto mt-3 max-w-xl text-sm text-zinc-400">
              Jump directly into the Admin, Teacher, Parent, or Student workspace—no setup required.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              {(["admin", "teacher", "parent", "student"] as UserRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => void handleOpenRole(role)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-5 text-xs font-semibold capitalize text-white transition hover:border-white hover:bg-white hover:text-zinc-950 active:scale-95"
                >
                  <Award className="h-3.5 w-3.5" />
                  Enter as {role}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-black px-4 py-8 text-xs text-zinc-500 sm:px-6">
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
    </div>
  );
}
