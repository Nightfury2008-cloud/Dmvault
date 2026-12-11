import {
  Upload,
  MousePointerClick,
  ShieldCheck,
  Eye,
  Share2,
  Filter,
  ScanSearch,
  Lock,
  FlaskConical,
  Brain,
  type LucideIcon,
} from 'lucide-react';

type Step = {
  icon: LucideIcon;
  title: string;
  text: string;
};

type Capability = {
  icon: LucideIcon;
  title: string;
  text: string;
};

const workflow: Step[] = [
  {
    icon: Upload,
    title: 'Import',
    text: 'Bring Instagram exports or screenshots into DMVault.',
  },
  {
    icon: MousePointerClick,
    title: 'Select',
    text: 'Pick individual messages, ranges, or date windows.',
  },
  {
    icon: ShieldCheck,
    title: 'Protect',
    text: 'Hide identities, redact sensitive text, and control attachments.',
  },
  {
    icon: Eye,
    title: 'Preview',
    text: 'Review exactly what the recipient will see.',
  },
  {
    icon: Share2,
    title: 'Share',
    text: 'Publish a secure, read-only share with expiry and revocation.',
  },
];

const capabilities: Capability[] = [
  {
    icon: Filter,
    title: 'Selective disclosure',
    text: 'Choose precisely which parts of a conversation are shared.',
  },
  {
    icon: ScanSearch,
    title: 'Context Integrity Engine',
    text: 'Warnings for abrupt selections, timestamp gaps, duplicates, and missing replies.',
  },
  {
    icon: ShieldCheck,
    title: 'Redaction & identity hiding',
    text: 'Sensitive information detection (best-effort) plus manual redaction and name hiding.',
  },
  {
    icon: Lock,
    title: 'Sentinel Security Centre',
    text: 'Security status, Security Passports, and snapshot integrity for every share.',
  },
  {
    icon: FlaskConical,
    title: 'Security Lab',
    text: 'Automated tests against synthetic data.',
  },
  {
    icon: Brain,
    title: 'Local Privacy Mode',
    text: 'Process files locally wherever practical.',
  },
];

export default function HomePage() {
  return (
    <>
      <section className="mx-auto max-w-6xl px-6 pb-24 pt-24 text-center">
        <p className="mb-6 inline-block rounded-full border border-card-border bg-card px-4 py-1 text-sm text-accent">
          Privacy-first selective conversation sharing
        </p>
        <h1 className="animate-fade-up text-5xl font-bold tracking-tight sm:text-6xl">
          Your conversations. Your control. Your privacy.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          DMVault is a privacy-first platform for selectively sharing digital conversations. Import
          your own exports, choose exactly what to disclose, and publish a controlled, read-only
          share.
        </p>
        <div className="mt-10 flex justify-center gap-4">
          <a
            href="#workflow"
            className="rounded-full bg-accent px-6 py-3 text-sm font-medium text-white"
          >
            Explore the workflow
          </a>
          <a
            href="#capabilities"
            className="rounded-full border border-card-border px-6 py-3 text-sm font-medium text-foreground"
          >
            Planned capabilities
          </a>
        </div>
      </section>
      <section id="workflow" className="mx-auto max-w-6xl px-6 pb-24">
        <h2 className="text-center text-3xl font-semibold tracking-tight">The workflow</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-muted-foreground">
          Import, select, protect, preview, and share.
        </p>
        <ol className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
          {workflow.map((step, index) => (
            <li
              key={step.title}
              className="animate-fade-up rounded-2xl border border-card-border bg-card p-6"
              style={{ animationDelay: `${index * 100}ms` }}
            >
              <step.icon className="h-6 w-6 text-accent" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>
      <section id="capabilities" className="mx-auto max-w-6xl px-6 pb-24">
        <h2 className="text-center text-3xl font-semibold tracking-tight">Planned capabilities</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-muted-foreground">
          DMVault is designed to include the capabilities below. Availability is milestone-based.
        </p>
        <ul className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {capabilities.map((capability, index) => (
            <li
              key={capability.title}
              className="animate-fade-up rounded-2xl border border-card-border bg-card p-6"
              style={{ animationDelay: `${index * 100}ms` }}
            >
              <capability.icon className="h-6 w-6 text-accent" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold">{capability.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{capability.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
