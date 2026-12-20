"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle, ArrowUpRight, Bot, Database, FileText, Layers, RefreshCw, Server,
} from "lucide-react";

const number = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const panel = "rounded-lg border border-[#D8D5CC] bg-[#FAF9F5]";
const documentStatuses = [
  { key: "indexed", label: "Indexed", color: "#477A5A" },
  { key: "processing", label: "Processing", color: "#C68D45" },
  { key: "queued", label: "Queued", color: "#7793A6" },
  { key: "failed", label: "Failed", color: "#B84A45" },
  { key: "pending", label: "Awaiting indexing", color: "#B4AFA3" },
];

function percent(part, total) {
  return total ? Math.round(part / total * 100) : 0;
}

function SectionLink({ href, children }) {
  return (
    <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#6B6A64] transition hover:text-[#B44929]">
      {children}<ArrowUpRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function PanelHeader({ title, description, children }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#E8E5DE] px-5 py-4">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-xs leading-5 text-[#6B6A64]">{description}</p>
      </div>
      {children}
    </div>
  );
}

function Metric({ icon: Icon, label, value, detail, href }) {
  return (
    <Link href={href} className={`${panel} group flex min-h-36 flex-col p-5 transition hover:border-[#E4572E]/60 focus-visible:outline-2 focus-visible:outline-[#E4572E]`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-xs font-medium text-[#6B6A64]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F3F0E8] text-[#B44929]">
            <Icon className="h-4 w-4" strokeWidth={1.7} />
          </span>
          {label}
        </div>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#8F8C83] transition group-hover:text-[#E4572E]" />
      </div>
      <p className="mt-4 text-[36px] font-semibold leading-none tracking-[-0.055em] tabular-nums">{number.format(value)}</p>
      <p className="mt-2 text-xs leading-5 text-[#6B6A64]">{detail}</p>
    </Link>
  );
}

function EmptyState({ icon: Icon, children }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 px-5 py-8 text-center text-xs leading-5 text-[#6B6A64]">
      <span className="flex h-9 w-9 items-center justify-center rounded-md border border-[#D8D5CC] bg-[#F3F0E8]">
        <Icon className="h-4 w-4" strokeWidth={1.7} />
      </span>
      {children}
    </div>
  );
}

function DocumentReadiness({ documents }) {
  const readiness = percent(documents.indexed, documents.uploaded);

  return (
    <section className={panel}>
      <PanelHeader title="Document readiness" description="Processing status of your uploaded files">
        <SectionLink href="/agents">Manage files</SectionLink>
      </PanelHeader>
      <div className="px-5 py-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[36px] font-semibold leading-none tracking-[-0.05em] tabular-nums">{readiness}%</p>
            <p className="mt-2 text-xs text-[#6B6A64]">Ready for retrieval</p>
          </div>
          <p className="text-right text-xs leading-5 text-[#6B6A64]">
            <span className="font-semibold text-[#171717]">{number.format(documents.indexed)}</span> / {number.format(documents.uploaded)} files indexed
          </p>
        </div>
        <div className="mt-5 flex h-3 w-full gap-px overflow-hidden rounded-sm bg-[#E8E5DE]" aria-hidden="true">
          {documentStatuses.filter(({ key }) => documents[key] > 0).map(({ key, color, label }) => (
            <div key={key} title={`${label}: ${documents[key]}`} style={{ flexGrow: documents[key], backgroundColor: color }} />
          ))}
        </div>
        <div className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {documentStatuses.map(({ key, label, color }) => (
            <div key={key} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 text-[#6B6A64]">
                <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: color }} />
                {label}
              </span>
              <span className="font-semibold tabular-nums">{number.format(documents[key])}</span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex items-center justify-between border-t border-[#E8E5DE] pt-4 text-xs">
          <span className="flex items-center gap-2 text-[#6B6A64]"><Layers className="h-3.5 w-3.5" /> Indexed text chunks</span>
          <span className="font-semibold tabular-nums">{number.format(documents.chunks)}</span>
        </div>
      </div>
    </section>
  );
}

function AgentCoverage({ agents, agentCount }) {
  return (
    <section className={panel}>
      <PanelHeader title="Agent knowledge coverage" description={agentCount > agents.length ? "Top 5 agents by uploaded documents" : "Indexed documents by agent"}>
        <SectionLink href="/agents">View agents</SectionLink>
      </PanelHeader>
      {agents.length === 0 ? (
        <EmptyState icon={Bot}>Create an agent and upload documents to see its knowledge coverage.</EmptyState>
      ) : (
        <div className="divide-y divide-[#E8E5DE] px-5">
          {agents.map((agent) => (
            <div key={agent.id} className="py-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <p className="min-w-0 truncate font-semibold">{agent.name || "Unnamed agent"}</p>
                <p className="shrink-0 tabular-nums text-[#6B6A64]">{number.format(agent.indexed)} / {number.format(agent.uploaded)} indexed</p>
              </div>
              <div
                className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#E8E5DE]"
                role="meter"
                aria-label={`${agent.name || "Unnamed agent"} document readiness`}
                aria-valuenow={percent(agent.indexed, agent.uploaded)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="h-full rounded-full bg-[#477A5A]" style={{ width: `${percent(agent.indexed, agent.uploaded)}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function RecentDocuments({ documents }) {
  return (
    <section className={panel}>
      <PanelHeader title="Recent documents" description="Latest updates to your uploaded files">
        <SectionLink href="/agents">View agents</SectionLink>
      </PanelHeader>
      {documents.length === 0 ? (
        <EmptyState icon={FileText}>Your uploaded documents will appear here.</EmptyState>
      ) : (
        <ul className="divide-y divide-[#E8E5DE] px-5">
          {documents.map((document) => {
            const key = document.status === "completed" ? "indexed" : document.status;
            const status = documentStatuses.find((item) => item.key === key) || documentStatuses[4];
            return (
              <li key={document.id} className="flex items-center justify-between gap-3 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F3F0E8] text-[#8F8C83]">
                    <FileText className="h-4 w-4" strokeWidth={1.7} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold" title={document.name}>{document.name}</p>
                    <p className="mt-1 truncate text-[11px] text-[#6B6A64]">{document.agentName}{document.updatedAt && ` · ${date.format(new Date(document.updatedAt))}`}</p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-[#6B6A64]">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: status.color }} />{status.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ModelAllocation({ models }) {
  return (
    <section className={panel}>
      <PanelHeader title="Model allocation" description="Configured models and the agents assigned to them">
        <SectionLink href="/settings">Models</SectionLink>
      </PanelHeader>
      {models.length === 0 ? (
        <EmptyState icon={Server}>Add a model in Settings to assign it to your agents.</EmptyState>
      ) : (
        <ul className="divide-y divide-[#E8E5DE] px-5">
          {models.map((model) => (
            <li key={model.id} className="flex items-center justify-between gap-3 py-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F3F0E8] text-[#8F8C83]">
                  <Server className="h-4 w-4" strokeWidth={1.7} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold" title={model.name}>{model.name}</p>
                  <p className="mt-1 truncate text-[11px] text-[#6B6A64]" title={model.model}>{model.provider} · {model.model}</p>
                </div>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-[#6B6A64]">{number.format(model.agentCount)} {model.agentCount === 1 ? "agent" : "agents"}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function DashboardOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      try {
        const response = await fetch("/api/protected/dashboard", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Unable to load the dashboard.");
        if (!controller.signal.aborted) setData(result);
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message || "Unable to load the dashboard.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadDashboard();
    return () => controller.abort();
  }, [refresh]);

  function refreshDashboard() {
    setError("");
    setLoading(true);
    setRefresh((value) => value + 1);
  }

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-7 lg:px-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D8D5CC] pb-6">
        <div>
          <h1 className="text-[38px] font-bold leading-none tracking-[-0.045em] sm:text-[46px]">Dashboard</h1>
          <p className="mt-3 text-sm leading-6 text-[#6B6A64]">An overview of your agents, knowledge base, and model configurations.</p>
        </div>
        <button type="button" onClick={refreshDashboard} disabled={loading} className="flex h-10 items-center justify-center gap-2 rounded-md border border-[#D8D5CC] bg-[#FAF9F5] px-4 text-xs font-semibold transition hover:border-[#A9A69D] disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </header>

      {error && (
        <div role="alert" className="mt-5 flex items-center gap-3 rounded-md border border-[#B84A45]/30 bg-[#B84A45]/5 px-4 py-3 text-sm text-[#8F3936]">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}{data && " Showing the last loaded data."}
        </div>
      )}

      {loading && !data && (
        <div role="status" aria-label="Loading dashboard" className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className={`${panel} min-h-36 p-5 motion-safe:animate-pulse`} aria-hidden="true">
              <div className="h-6 w-2/3 rounded bg-[#E8E5DE]" />
              <div className="mt-5 h-8 w-1/3 rounded bg-[#E8E5DE]" />
            </div>
          ))}
        </div>
      )}

      {data && (
        <div className="content-fade-in mt-5 space-y-5" aria-busy={loading}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric icon={Bot} label="Agents configured" value={data.agentCount} detail={`${number.format(data.agentsWithIndexedDocuments)} with indexed documents`} href="/agents" />
            <Metric icon={FileText} label="Documents uploaded" value={data.documents.uploaded} detail={`${number.format(data.documents.processing + data.documents.queued + data.documents.pending)} awaiting or processing`} href="/agents" />
            <Metric icon={Database} label="Documents indexed" value={data.documents.indexed} detail={`${number.format(data.documents.chunks)} searchable chunks`} href="/agents" />
            <Metric icon={Server} label="Models configured" value={data.models.length} detail={`${number.format(data.models.filter((model) => model.agentCount > 0).length)} assigned to agents`} href="/settings" />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <DocumentReadiness documents={data.documents} />
            <AgentCoverage agents={data.agentCoverage} agentCount={data.agentCount} />
            <RecentDocuments documents={data.recentDocuments} />
            <ModelAllocation models={data.models} />
          </div>
        </div>
      )}
    </div>
  );
}
