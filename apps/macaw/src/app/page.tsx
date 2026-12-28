"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/contexts/UserContext";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CalamoLogo } from "@/components/CalamoLogo";
import { AuthModal } from "@/components/modals/AuthModal";
import { TestDeploymentNotice } from "@/components/billing/TestDeploymentNotice";
import {
  PLAN_DEFINITIONS,
  PLAN_DEFINITION_MAP,
  type PlanDefinition,
} from "@/components/plan/plan-definitions";
import { SUPPORT_EMAIL } from "@calamo/shared";
import {
  ArrowRight,
  Bot,
  Check,
  Code2,
  Database,
  Eye,
  GitBranch,
  Globe,
  Layers,
  Server,
  Table,
  Zap,
} from "lucide-react";

export default function Root() {
  const { user, isLoading } = useUser();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && user) {
      router.replace("/home");
    }
  }, [user, isLoading, router]);

  if (isLoading || user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <NavBar />
      <Hero />
      <HowItWorks />
      <Features />
      <Pricing />
      <Footer />
    </div>
  );
}

function NavBar() {
  return (
    <header className="flex h-14 items-center border-b border-border px-6 lg:px-10">
      <CalamoLogo />
      <div className="flex-1" />
      <div className="flex items-center gap-3">
        <AuthModal
          initialMode="login"
          trigger={
            <Button variant="ghost" size="sm" className="text-[13px]">
              Log in
            </Button>
          }
        />
        <AuthModal
          initialMode="signup"
          trigger={
            <Button size="sm" className="text-[13px]">
              Start free
            </Button>
          }
        />
      </div>
    </header>
  );
}

const HERO_TEXT = "Calamo";
const animationConfig = {
  fadeInMs: 1100,
  letterStartMs: 1250,
  letterStaggerMs: 150,
  penSlideMs: 950,
  floatStartMs: 2200,
} as const;

function HeroAnimation() {
  const circle1Ref = useRef<HTMLDivElement>(null);

  return (
    <div
      className="relative flex items-center justify-center overflow-hidden mb-10"
      style={{
        width: "100%",
        maxWidth: 480,
        height: 220,
        borderRadius: "1rem",
        background: "var(--background)",
        border: "none",
        outline: "none",
        boxShadow: "none",
      }}
    >
      <div
        ref={circle1Ref}
        onAnimationEnd={() => {
          if (circle1Ref.current) circle1Ref.current.style.display = "none";
        }}
        style={{
          position: "absolute",
          width: 600,
          height: 600,
          top: "50%",
          left: "50%",
          marginTop: -300,
          marginLeft: -300,
          borderRadius: "50%",
          background: "var(--hero-contrast)",
          animation: "circleExpand 1.0s ease-in-out forwards",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 600,
          height: 600,
          top: "50%",
          left: "50%",
          marginTop: -300,
          marginLeft: -300,
          borderRadius: "50%",
          background: "var(--hero-bg-reveal)",
          zIndex: 1,
          animation: "circleExpand 0.85s ease-in-out 0.55s both",
        }}
      />
      <div className="relative z-10 flex items-center gap-2">
        <div
          className="flex items-baseline font-semibold tracking-tight text-foreground"
          style={{ fontSize: "2.75rem" }}
        >
          {HERO_TEXT.split("").map((letter, index) => (
            <span
              key={index}
              className="inline-block"
              style={{
                animation: `letterReveal 0.05s ease-out both`,
                animationDelay: `${animationConfig.letterStartMs + index * animationConfig.letterStaggerMs}ms`,
              }}
            >
              {letter}
            </span>
          ))}
        </div>
        {/* outer div: fade-in + slide right; inner img: float loop only */}
        <div
          style={{
            animation: `heroFadeIn 0.5s ease-out ${animationConfig.fadeInMs}ms both, penSlide ${animationConfig.penSlideMs}ms ease-out ${animationConfig.letterStartMs}ms both`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/calamo-icon.png"
            alt="Calamo"
            className="h-10 w-auto"
            style={{
              animation: `heroFloat 3s ease-in-out ${animationConfig.floatStartMs}ms infinite`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

function Hero() {
  const scrollToHowItWorks = () => {
    document
      .getElementById("how-it-works")
      ?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <section className="flex flex-col items-center px-6 pb-16 pt-16 text-center lg:px-10 lg:pt-24">
      <HeroAnimation />
      <h1 className="max-w-2xl text-4xl font-semibold tracking-tight lg:text-5xl">
        Build APIs That Take Flight
      </h1>
      <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
        Define your data model, compose logic with commands, and expose it as
        REST routes or MCP tools — without writing boilerplate.
      </p>
      <div className="mt-8 flex items-center gap-3">
        <AuthModal
          initialMode="signup"
          trigger={
            <Button size="lg" className="text-[13px]">
              Start free — 7 days
              <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          }
        />
        <Button
          variant="outline"
          size="lg"
          className="text-[13px]"
          onClick={scrollToHowItWorks}
        >
          See how it works
        </Button>
      </div>
      <p className="mt-3 text-[12px] text-muted-foreground">
        {PLAN_DEFINITION_MAP.BASE.heroNote}
      </p>
      <div className="mt-14 grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3">
        <HeroCard
          icon={Table}
          title="Objects"
          description="Typed data models that auto-generate tables and CRUD scaffolding."
        />
        <HeroCard
          icon={Zap}
          title="Actions"
          description="Visual logic builder with branching, loops, and command chaining."
        />
        <HeroCard
          icon={Globe}
          title="Routes & MCP"
          description="Publish as REST endpoints or MCP tools for AI assistants."
        />
      </div>
    </section>
  );
}

function HeroCard({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <Card className="flex flex-col items-start gap-3 border-border/60 p-5 text-left shadow-none">
      <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary-soft text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <div className="text-[13px] font-semibold">{title}</div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
    </Card>
  );
}

const HOW_IT_WORKS_STEPS = [
  {
    number: 1,
    icon: Database,
    title: "Define your tables",
    description:
      "Create Objects with typed fields (text, number, UUID, enum…). Scaffold CRUD actions are generated automatically.",
    screenshot: "/how-it-works-1-objects.png",
    alt: "Objects page showing typed fields",
  },
  {
    number: 2,
    icon: GitBranch,
    title: "Compose your logic",
    description:
      "Chain commands in the visual Action Builder. Branch with if/else, wire outputs as inputs across steps.",
    screenshot: "/how-it-works-2-actions.png",
    alt: "Action Builder showing branching logic",
  },
  {
    number: 3,
    icon: Code2,
    title: "Ship as REST or MCP",
    description:
      "Publish your actions as REST endpoints or as MCP tools that AI assistants can call directly.",
    screenshot: "/how-it-works-3-routes.png",
    alt: "Actions list showing REST routes",
  },
];

function HowItWorks() {
  return (
    <section id="how-it-works" className="px-6 py-16 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <h2 className="text-center text-[20px] font-semibold tracking-tight">
          From schema to API in minutes
        </h2>
        <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-3">
          {HOW_IT_WORKS_STEPS.map((step) => (
            <StepCard key={step.number} {...step} />
          ))}
        </div>
      </div>
    </section>
  );
}

function StepCard({
  number,
  icon: Icon,
  title,
  description,
  screenshot,
  alt,
}: {
  number: number;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  screenshot: string;
  alt: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-muted text-[12px] font-semibold text-muted-foreground">
          {number}
        </span>
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary-soft text-primary">
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div>
        <div className="text-[14px] font-semibold">{title}</div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <div className="overflow-hidden rounded-lg border border-border/60 bg-muted/30">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={screenshot}
          alt={alt}
          className="h-auto w-full object-cover object-top"
        />
      </div>
    </div>
  );
}

const FEATURE_ITEMS = [
  {
    icon: Layers,
    title: "Schema-first",
    description:
      "One data model drives your tables, your API, and your types. No drift.",
  },
  {
    icon: Bot,
    title: "AI-ready out of the box",
    description:
      "Every published route is automatically exposed as an MCP tool. Connect any AI assistant with an API key.",
  },
  {
    icon: Server,
    title: "Two environments",
    description:
      "Staging resets every 7 days. Production is isolated. Test freely, ship confidently.",
  },
  {
    icon: Eye,
    title: "Data browser included",
    description:
      "Inspect, filter, and edit your records directly in the dashboard. No external DB client needed.",
  },
];

function Features() {
  return (
    <section className="px-6 py-16 lg:px-10">
      <div className="mx-auto max-w-5xl grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FEATURE_ITEMS.map((item) => (
          <Card
            key={item.title}
            className="flex flex-col gap-3 border-border/60 p-5 shadow-none"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary-soft text-primary">
              <item.icon className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[14px] font-semibold">{item.title}</div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                {item.description}
              </p>
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}

function Pricing() {
  return (
    <section className="px-6 py-16 lg:px-10">
      <div className="mx-auto max-w-4xl text-center">
        <h2 className="text-[20px] font-semibold tracking-tight">Pricing</h2>
        <p className="mt-2 text-[14px] text-muted-foreground">
          Start free, scale when you&apos;re ready.
        </p>
        <div className="mt-8 text-left">
          <TestDeploymentNotice />
        </div>
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          {PLAN_DEFINITIONS.map((plan) => (
            <PricingCard key={plan.plan} plan={plan} />
          ))}
        </div>
      </div>
    </section>
  );
}

function PricingCard({ plan }: { plan: PlanDefinition }) {
  const isPro = plan.plan === "PRO";
  const [price, period] = plan.price.split("/");

  return (
    <Card
      className={`flex flex-col p-6 text-left shadow-none ${
        isPro ? "border-primary/40 ring-1 ring-primary/20" : "border-border/60"
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-[13px] font-semibold uppercase tracking-wide">
          {plan.name}
        </span>
        {isPro && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
            Popular
          </span>
        )}
      </div>
      <div className="mt-4 flex items-baseline gap-0.5">
        <span className="text-3xl font-semibold tracking-tight">{price}</span>
        <span className="text-[13px] text-muted-foreground">/{period}</span>
      </div>
      <p className="mt-2 text-[12px] text-muted-foreground">{plan.blurb}</p>
      <ul className="mt-6 flex flex-col gap-2.5">
        {plan.features.map((feature) => (
          <li
            key={feature}
            className="flex items-start gap-2 text-[13px] text-muted-foreground"
          >
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      <div className="mt-8 flex-1" />
      <AuthModal
        initialMode="signup"
        trigger={
          <Button
            variant={isPro ? "default" : "outline"}
            className="w-full text-[13px]"
          >
            {isPro ? "Subscribe" : "Start free trial"}
          </Button>
        }
      />
    </Card>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border px-6 py-5 lg:px-10">
      <div className="mx-auto flex max-w-5xl items-center justify-between">
        <span className="text-[12px] text-muted-foreground">
          &copy; {new Date().getFullYear()} Calamo
        </span>
        <div className="flex items-center gap-4 text-[12px] text-muted-foreground">
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="transition-colors hover:text-foreground"
          >
            support@calamo.dev
          </a>
          <a href="/terms" className="transition-colors hover:text-foreground">
            Terms
          </a>
          <AuthModal
            initialMode="login"
            trigger={
              <span className="cursor-pointer transition-colors hover:text-foreground">
                Log in
              </span>
            }
          />
          <span className="text-muted-foreground/40">Docs</span>
        </div>
      </div>
    </footer>
  );
}
