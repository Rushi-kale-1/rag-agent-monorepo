"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import DataTable from "@/components/DataTable";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertCircle, ArrowUpRight, Bot, Database, FileText, Layers, RefreshCw, Server,
} from "lucide-react";

const number = new Intl.NumberFormat();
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

function UsageTooltip({ active, payload }) {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div className="rounded-lg border border-[#D8D5CC] bg-white px-3 py-2 text-xs shadow-sm">
      <p className="font-semibold">{item.period} UTC</p>
      <p className="mt-1 text-[#716584]">Input: {item.inputTokens === null ? "Unavailable" : number.format(item.inputTokens)}</p>
      <p className="text-[#A56D26]">Output: {item.outputTokens === null ? "Unavailable" : number.format(item.outputTokens)}</p>
      <p className="mt-1 text-[#6B6A64]">{item.reported} of {item.requests} requests reported</p>
    </div>
  );
}

function UsageChart({ data, interval }) {
  const formatTick = (value) => interval === "hour" ? value.slice(5) : interval === "day" ? value.slice(5) : value;
  return (
    <div className="mt-4 h-72 w-full" role="img" aria-label="Line chart of recorded input and output tokens over time in UTC. Missing usage is shown as a gap.">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 20, bottom: 10, left: 5 }}>
          <CartesianGrid vertical={false} stroke="#E8E5DE" strokeDasharray="3 3" />
          <XAxis dataKey="period" tickFormatter={formatTick} tick={{ fontSize: 10, fill: "#6B6A64" }} minTickGap={30} tickLine={false} axisLine={{ stroke: "#D8D5CC" }} />
          <YAxis allowDecimals={false} tickFormatter={(value) => Intl.NumberFormat(undefined, { notation: "compact" }).format(value)} tick={{ fontSize: 10, fill: "#6B6A64" }} tickLine={false} axisLine={false} width={52} />
          <Tooltip content={<UsageTooltip />} filterNull={false} />
          <Line type="linear" dataKey="inputTokens" name="Input" stroke="#716584" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
          <Line type="linear" dataKey="outputTokens" name="Output" stroke="#C68D45" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function TokenUsage({ usage, page, onPageChange, interval, onIntervalChange, loading }) {
  const models = usage?.models || [];
  const recent = usage?.recent || [];
  const totals = models.reduce((sum, item) => ({
    input: sum.input + item.inputTokens,
    output: sum.output + item.outputTokens,
    total: sum.total + item.totalTokens,
    requests: sum.requests + item.requests,
    reported: sum.reported + item.reported,
  }), { input: 0, output: 0, total: 0, requests: 0, reported: 0 });
  const stamp = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  const chart = usage?.chart || [];
  const columns = [
    { key: "time", label: "Time", render: (item) => <span className="whitespace-nowrap text-xs">{item.timestamp ? stamp.format(new Date(item.timestamp)) : "—"}</span> },
    { key: "model", label: "Model", render: (item) => <span className="text-xs">{item.provider} · {item.model}</span> },
    { key: "step", label: "Step", render: (item) => <span className="text-xs">{item.stage === "decision" ? "Decision" : item.stage === "title" ? "Title" : "Answer"}{!item.completed && " · interrupted"}</span> },
    ...[["inputTokens", "Input"], ["outputTokens", "Output"], ["totalTokens", "Total"]].map(([key, label]) => ({ key, label, render: (item) => <span className="text-xs tabular-nums">{item.usageAvailable ? number.format(item[key]) : "—"}</span> })),
  ];
  return (
    <section className={panel}>
      <PanelHeader title="Token usage" description="Provider-reported chat model usage, recorded per request" />
      {!totals.requests ? (
        <EmptyState icon={Layers}>Usage appears here after a new chat model request.</EmptyState>
      ) : (
        <div className="space-y-5 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[["Input tokens", totals.input], ["Output tokens", totals.output], ["Total tokens", totals.total]].map(([label, value]) => (
              <div key={label} className="rounded-md bg-[#F3F0E8] p-4">
                <p className="text-xs text-[#6B6A64]">{label}</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">{totals.reported ? number.format(value) : "—"}</p>
              </div>
            ))}
          </div>
          <p className="text-xs leading-5 text-[#6B6A64]">
            {number.format(totals.reported)} of {number.format(totals.requests)} requests reported usage. Totals exclude unavailable usage and may be incomplete. Historical chats and embedding usage are not included.
          </p>
          <div className="space-y-2">
            <p className="text-xs font-semibold">Usage by model</p>
            {models.map((item) => (
              <div key={`${item.provider}:${item.model}`} className="flex flex-wrap justify-between gap-2 text-xs text-[#6B6A64]">
                <span>{item.provider} · {item.model}</span>
                <span className="tabular-nums">{item.reported ? number.format(item.totalTokens) : "—"} total tokens · {number.format(item.reported)}/{number.format(item.requests)} reported</span>
              </div>
            ))}
          </div>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs font-semibold">Token usage over time</p><p className="mt-1 text-xs text-[#6B6A64]">UTC · {interval === "hour" ? "last 48 hours" : interval === "day" ? "last 30 days" : interval === "week" ? "last 12 weeks" : "last 12 months"} · gaps indicate unreported usage</p></div>
              <label className="flex items-center gap-2 text-xs text-[#6B6A64]">Group by
                <select aria-label="Token usage time grouping" value={interval} onChange={(event) => onIntervalChange(event.target.value)} disabled={loading} className="rounded border border-[#D8D5CC] bg-[#FAF9F5] px-2 py-2 text-xs text-[#171717]">
                  <option value="hour">Hour</option><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
                </select>
              </label>
            </div>
            <p className="mt-3 text-xs text-[#6B6A64]"><span className="mr-1 inline-block h-2 w-2 bg-[#716584]" /> Input <span className="ml-3 mr-1 inline-block h-2 w-2 bg-[#C68D45]" /> Output</p>
            {chart.length ? <UsageChart data={chart} interval={interval} /> : <p className="mt-3 text-xs text-[#6B6A64]">No requests in this period.</p>}
            <p className="mt-2 text-xs text-[#6B6A64]">Empty periods show zero recorded requests. Partial reports may undercount usage; hover for details.</p>
          </div>
          <div><p className="text-xs font-semibold">Model requests</p><DataTable columns={columns} data={recent} getRowId={(item) => item.id} page={page} onPageChange={onPageChange} serverPagination totalRecords={usage.totalRequests} pageSize={10} isLoading={loading} recordLabel="requests" emptyState={<div className="p-5 text-xs text-[#6B6A64]">No requests on this page.</div>} /></div>
        </div>
      )}
    </section>
  );
}

export default function DashboardOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [usagePage, setUsagePage] = useState(0);
  const [interval, setInterval] = useState("day");

  useEffect(() => {
    const controller = new AbortController();

    async function loadDashboard() {
      try {
        const response = await fetch(`/api/protected/dashboard?usagePage=${usagePage}&interval=${interval}`, {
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
  }, [refresh, usagePage, interval]);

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
          </div>
          <TokenUsage usage={data.tokenUsage} page={usagePage} onPageChange={(page) => { setLoading(true); setUsagePage(page); }} interval={interval} onIntervalChange={(value) => { setLoading(true); setInterval(value); }} loading={loading} />
        </div>
      )}
    </div>
  );
}
