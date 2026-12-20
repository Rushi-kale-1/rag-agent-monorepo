"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bot,
  LayoutDashboard,
  Search,
  Settings,
  Check,
  Download,
  FileText,
  Loader2,
  Trash2,
  UploadCloud,
} from "lucide-react";

import AlertDialog from "@/components/AlertDialog";
import RagConfigFields from "@/components/agents/RagConfigFields";
import { CHUNKING_STRATEGIES, DEFAULT_RAG_CONFIG, validateRagConfig } from "@/lib/agents/ragConfig";
import DataTable from "@/components/DataTable";
import TableAction from "@/components/TableAction";

function formatDate(value) {
  return value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";
}

function formatFileSize(sizeBytes) {
  if (!sizeBytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const unitIndex = Math.min(
    Math.floor(Math.log(sizeBytes) / Math.log(1024)),
    units.length - 1
  );

  return `${(sizeBytes / 1024 ** unitIndex).toFixed(unitIndex ? 1 : 0)} ${units[unitIndex]}`;
}

async function readResponse(response) {
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Request failed.");
  }

  return data;
}

const SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "files", label: "Knowledge files", icon: FileText },
  { id: "model", label: "Model & instructions", icon: Settings },
  { id: "retrieval", label: "Retrieval settings", icon: Search },
];

function fileStatus(file) {
  return file.ingestionStatus === "completed" ? "Indexed" : file.ingestionStatus || file.uploadStatus || "Unknown";
}

export default function AgentWorkspace({ agent, onAgentUpdated }) {
  const [section, setSection] = useState("overview");
  const [modelConfigId, setModelConfigId] = useState(agent.modelConfigId || "");
  const [models, setModels] = useState([]);
  const [modelsError, setModelsError] = useState("");
  const [isLoadingModels, setIsLoadingModels] = useState(true);
  const [notice, setNotice] = useState("");
  const [instructions, setInstructions] = useState(agent.instructions || "");
  const [contextMessages, setContextMessages] = useState(agent.contextMessages ?? 40);
  const [ragConfig, setRagConfig] = useState({ ...DEFAULT_RAG_CONFIG, ...agent.ragConfig });
  const [isSavingRag, setIsSavingRag] = useState(false);
  const [ragSaveError, setRagSaveError] = useState("");
  const [lastRagAttempt, setLastRagAttempt] = useState("");
  const [files, setFiles] = useState([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const [fileSearch, setFileSearch] = useState("");
  const [filePendingDeletion, setFilePendingDeletion] = useState(null);
  const [isDeletingFile, setIsDeletingFile] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadModels() {
      try {
        const response = await fetch("/api/protected/models", { cache: "no-store", signal: controller.signal });
        const data = await readResponse(response);
        setModels(data.models || []);
      } catch (error) {
        if (!controller.signal.aborted) setModelsError(error.message || "Unable to load models.");
      } finally {
        if (!controller.signal.aborted) setIsLoadingModels(false);
      }
    }
    void loadModels();
    return () => controller.abort();
  }, []);

  function openSection(id) {
    setSection(id);
    setNotice("");
    setError("");
  }

  const loadFiles = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingFiles(true);

    try {
      const response = await fetch(`/api/protected/agents/${agent._id}/files`, {
        credentials: "include",
        cache: "no-store",
      });
      const data = await readResponse(response);
      setFiles(data.files || []);
    } catch (loadError) {
      setError(loadError.message || "Unable to load agent files.");
    } finally {
      setIsLoadingFiles(false);
    }
  }, [agent._id]);

  useEffect(() => {
    const loadTimer = window.setTimeout(() => {
      void loadFiles();
    }, 0);

    return () => window.clearTimeout(loadTimer);
  }, [loadFiles]);

  useEffect(() => {
    if (!files.some((file) => ["queued", "processing", "deleting"].includes(file.ingestionStatus))) return;
    const timer = window.setInterval(() => void loadFiles(true), 3000);
    return () => window.clearInterval(timer);
  }, [files, loadFiles]);

  async function saveInstructions() {
    setIsSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/protected/agents/${agent._id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions, contextMessages, ...(modelConfigId && modelConfigId !== agent.modelConfigId && { modelConfigId }) }),
      });
      const data = await readResponse(response);

      onAgentUpdated(data.agent);
      setInstructions(data.agent.instructions || "");
      setContextMessages(data.agent.contextMessages ?? 40);
      setModelConfigId(data.agent.modelConfigId || "");
      setNotice("Agent settings saved.");
    } catch (saveError) {
      setError(saveError.message || "Unable to save agent settings.");
    } finally {
      setIsSaving(false);
    }
  }

  const saveRagConfig = useCallback(async () => {
    const validation = validateRagConfig(ragConfig);
    if (validation) { setRagSaveError(validation); return; }
    setLastRagAttempt(JSON.stringify(ragConfig));
    setIsSavingRag(true);
    setRagSaveError("");
    try {
      const response = await fetch(`/api/protected/agents/${agent._id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ragConfig }),
      });
      const data = await readResponse(response);
      onAgentUpdated(data.agent);
      setRagConfig(data.agent.ragConfig);
      setRagSaveError("");
    } catch (saveError) {
      setRagSaveError(saveError.message || "Unable to save retrieval configuration.");
    } finally {
      setIsSavingRag(false);
    }
  }, [agent._id, onAgentUpdated, ragConfig]);

  const savedRag = { ...DEFAULT_RAG_CONFIG, ...agent.ragConfig };
  const ragKey = JSON.stringify(ragConfig);
  const ragDirty = ragKey !== JSON.stringify(savedRag);
  const ragValidationError = validateRagConfig(ragConfig);
  const ragStatusError = ragValidationError || (lastRagAttempt === ragKey ? ragSaveError : "");

  useEffect(() => {
    if (!ragDirty || ragValidationError || isSavingRag || isSaving || isUploading || lastRagAttempt === ragKey) return;
    const timer = window.setTimeout(() => void saveRagConfig(), 400);
    return () => window.clearTimeout(timer);
  }, [ragDirty, ragValidationError, isSavingRag, isSaving, isUploading, ragKey, saveRagConfig, lastRagAttempt]);

  async function uploadFile(file) {
    setIsUploading(true);
    setError("");

    try {
      const initiateResponse = await fetch(
        `/api/protected/agents/${agent._id}/files/initiate`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: file.name,
            contentType: file.type,
            sizeBytes: file.size,
          }),
        }
      );
      const { upload } = await readResponse(initiateResponse);

      await loadFiles(true);
      let parts = [];

      if (upload.type === "single") {
        const uploadResponse = await fetch(upload.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });

        if (!uploadResponse.ok) {
          throw new Error("File upload to IDrive E2 failed.");
        }
      } else {
        parts = await Promise.all(
          upload.parts.map(async ({ partNumber, url }) => {
            const start = (partNumber - 1) * upload.partSizeBytes;
            const uploadResponse = await fetch(url, {
              method: "PUT",
              body: file.slice(start, start + upload.partSizeBytes),
            });

            if (!uploadResponse.ok) {
              throw new Error(`Upload part ${partNumber} failed.`);
            }

            const etag = uploadResponse.headers.get("etag");

            if (!etag) {
              throw new Error("IDrive E2 did not return an ETag for an upload part.");
            }

            return { partNumber, etag };
          })
        );
      }

      const completeResponse = await fetch(
        `/api/protected/agents/${agent._id}/files/complete`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileId: upload.fileId, parts }),
        }
      );
      await readResponse(completeResponse);
      await loadFiles();
    } catch (uploadError) {
      await loadFiles(true);
      setError(uploadError.message || "Unable to upload file.");
    } finally {
      setIsUploading(false);
    }
  }

  function handleFileInput(event) {
    const [file] = event.target.files || [];

    if (file) uploadFile(file);
    event.target.value = "";
  }

  async function downloadFile(file) {
    setError("");

    try {
      const response = await fetch(
        `/api/protected/agents/${agent._id}/files/${file._id}/download`,
        { credentials: "include", cache: "no-store" }
      );
      const data = await readResponse(response);
      window.open(data.downloadUrl, "_blank", "noopener,noreferrer");
    } catch (downloadError) {
      setError(downloadError.message || "Unable to download file.");
    }
  }

  async function deleteFile(file) {
    setError("");
    setIsDeletingFile(true);

    try {
      const response = await fetch(
        `/api/protected/agents/${agent._id}/files/${file._id}`,
        { method: "DELETE", credentials: "include" }
      );
      await readResponse(response);
      setFiles((currentFiles) => currentFiles.map((item) => item._id === file._id ? { ...item, uploadStatus: "deleting", ingestionStatus: "deleting" } : item));
      await loadFiles(true);
      setFilePendingDeletion(null);
    } catch (deleteError) {
      setError(deleteError.message || "Unable to delete file.");
    } finally {
      setIsDeletingFile(false);
    }
  }

  const filteredFiles = useMemo(() => {
    const query = fileSearch.trim().toLowerCase();

    if (!query) return files;

    return files.filter((file) =>
      [file.originalFilename, fileStatus(file), file.contentType]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(query))
    );
  }, [fileSearch, files]);

  const fileColumns = [
    {
      key: "file",
      label: "File",
      render: (file) => (
        <div className="flex min-w-0 items-center gap-3">
          <FileText className="h-4 w-4 shrink-0 text-[#6B6A64]" />
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold text-[#171717]">{file.originalFilename}</p>
            <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.1em] text-[#6B6A64]">{file.contentType || "Unknown type"}</p>
          </div>
        </div>
      ),
    },
    {
      key: "size",
      label: "Size",
      render: (file) => <span className="font-mono text-[9px] text-[#6B6A64]">{formatFileSize(file.sizeBytes)}</span>,
    },
    {
      key: "status",
      label: "Status",
      render: (file) => {
        const status = fileStatus(file);
        const color = status === "Indexed" ? "bg-[#477A5A]/10 text-[#477A5A]" :
          status === "failed" ? "bg-[#B84A45]/10 text-[#B84A45]" : "bg-[#E9E3D5] text-[#745522]";
        return <span className={"inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs capitalize " + color}>
          {["queued", "processing", "uploading", "deleting"].includes(status) && <Loader2 className="h-3 w-3 animate-spin" />}
          {status === "failed" ? "Failed" : status}
        </span>;
      },
    },
    {
      key: "chunks",
      label: "Chunks",
      render: (file) => <span className="text-xs text-[#6B6A64]">{file.chunkCount ?? "—"}</span>,
    },
    {
      key: "actions",
      label: <span className="sr-only">Actions</span>,
      render: (file) => (
        <div className="flex items-center justify-end gap-2">
          <TableAction
            icon={Download}
            onClick={() => downloadFile(file)}
            disabled={!["uploaded", "chunking", "indexed"].includes(file.uploadStatus)}
            aria-label={`Download ${file.originalFilename}`}
          >
            Download
          </TableAction>
          <TableAction
            icon={Trash2}
            danger
            onClick={() => setFilePendingDeletion(file)}
            disabled={file.uploadStatus === "deleting" || (isUploading && file.uploadStatus === "uploading")}
            aria-label={`Delete ${file.originalFilename}`}
          >
            Delete
          </TableAction>
        </div>
      ),
    },
  ];

  const indexedCount = files.filter((file) => file.ingestionStatus === "completed").length;
  const pendingCount = files.filter((file) => ["queued", "processing", "uploading", "deleting"].includes(fileStatus(file))).length;
  const savedRagConfig = savedRag;
  const ragSaveStatus = (
    <div role="status" aria-live="polite" className="flex shrink-0 items-center gap-2 text-xs text-[#6B6A64]">
      {ragStatusError ? (
        <>
          <AlertCircle className="h-4 w-4 text-[#B84A45]" />
          <span className="text-[#B84A45]">{ragStatusError}</span>
          {!ragValidationError && <button type="button" onClick={saveRagConfig} disabled={isSavingRag || isSaving || isUploading} className="font-semibold text-[#B44929] underline">Retry</button>}
        </>
      ) : isSavingRag || ragDirty ? (
        <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
      ) : (
        <><Check className="h-4 w-4 text-[#477A5A]" /> Saved</>
      )}
    </div>
  );
  const sectionHeading = SECTIONS.find((item) => item.id === section).label;
  const saveClass = "mt-5 flex h-10 items-center gap-2 rounded-[6px] bg-[#171717] px-4 text-xs font-semibold text-[#FAF9F5] transition hover:bg-[#E4572E] disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-7 lg:px-10">
      <Link href="/agents" className="inline-flex items-center gap-2 text-xs font-medium text-[#6B6A64] hover:text-[#E4572E]">
        <ArrowLeft className="h-4 w-4" /> All agents
      </Link>
      <header className="mt-5 flex items-start gap-4 border-b border-[#D8D5CC] pb-6">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#D8D5CC] bg-[#FAF9F5]">
          <Bot className="h-6 w-6 text-[#E4572E]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="break-words text-[30px] font-bold leading-tight tracking-[-0.04em] sm:text-[38px]">{agent.name}</h1>
            <span className={"rounded-full px-2.5 py-1 text-xs capitalize " + (agent.status === "draft" ? "bg-[#E9E3D5] text-[#745522]" : "bg-[#477A5A]/10 text-[#477A5A]")}>{agent.status || "Unknown"}</span>
          </div>
          <p className="mt-2 max-w-[800px] whitespace-pre-wrap break-words text-sm leading-6 text-[#6B6A64]">{agent.description}</p>
        </div>
      </header>

      <div className="mt-6 flex flex-col gap-5 md:flex-row md:items-start">
        <aside className="w-full shrink-0 md:sticky md:top-20 md:w-[220px]">
          <nav aria-label="Agent settings" className="flex flex-wrap gap-1 md:flex-col">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-current={section === id ? "page" : undefined} onClick={() => openSection(id)}
                className={"flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium transition " + (section === id ? "bg-[#171717] text-[#FAF9F5]" : "text-[#6B6A64] hover:bg-[#FAF9F5] hover:text-[#171717]")}>
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </button>
            ))}
          </nav>
        </aside>

        <section aria-labelledby="section-title" className="min-w-0 flex-1 rounded-lg border border-[#D8D5CC] bg-[#FAF9F5] p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="section-title" className="text-2xl font-bold tracking-[-0.035em]">{sectionHeading}</h2>
            {section === "retrieval" && ragSaveStatus}
          </div>
          {error && <div role="alert" className="mt-4 flex items-start gap-2 border border-[#B84A45]/30 bg-[#B84A45]/5 p-3 text-xs text-[#8F3936]"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
          {notice && <p role="status" className="mt-4 flex items-center gap-2 text-xs text-[#477A5A]"><Check className="h-4 w-4" />{notice}</p>}

          {section === "overview" && (
            <div className="mt-5 space-y-6">
              {agent.status === "draft" && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-[#E4572E] bg-[#F3F0E8] p-4">
                  <div>
                    <p className="text-sm font-semibold">Finish setting up your agent</p>
                    <p className="mt-1 text-xs text-[#6B6A64]">Choose a model to activate this agent.</p>
                  </div>
                  <button type="button" onClick={() => openSection("model")} className="flex items-center gap-2 text-xs font-semibold text-[#B44929]">Configure model <ArrowRight className="h-4 w-4" /></button>
                </div>
              )}

              <dl className="grid gap-px overflow-hidden rounded-md border border-[#D8D5CC] bg-[#D8D5CC] sm:grid-cols-3">
                {[["Total files", files.length], ["Indexed", indexedCount], ["In progress", pendingCount]].map(([label, count]) => (
                  <div key={label} className="bg-[#FAF9F5] p-4">
                    <dt className="text-xs text-[#6B6A64]">{label}</dt>
                    <dd className="mt-2 text-3xl font-semibold">{isLoadingFiles ? "—" : count}</dd>
                  </div>
                ))}
              </dl>

              <div className="rounded-md border border-[#D8D5CC]">
                <div className="flex items-center justify-between border-b border-[#D8D5CC] px-4 py-3">
                  <h3 className="text-sm font-semibold">Configuration</h3>
                  <button type="button" onClick={() => openSection("retrieval")} className="text-xs font-medium text-[#B44929] hover:underline">Edit retrieval settings</button>
                </div>
                <dl className="divide-y divide-[#E8E5DE] px-4 text-sm">
                  {[
                    ["Model", agent.model || "Not configured"],
                    ["Chunking strategy", CHUNKING_STRATEGIES[savedRagConfig.chunkingStrategy] || savedRagConfig.chunkingStrategy],
                    ["Search mode", savedRagConfig.searchMode],
                    ["Top K chunks", savedRagConfig.topK],
                    ["Created", formatDate(agent.createdAt)],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-4 py-3">
                      <dt className="text-xs text-[#6B6A64]">{label}</dt>
                      <dd className="min-w-0 break-words text-right text-xs font-medium capitalize">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <button type="button" onClick={() => openSection("files")} className="flex items-center gap-2 text-sm font-semibold text-[#B44929]">Manage knowledge files <ArrowRight className="h-4 w-4" /></button>
            </div>
          )}

          {section === "files" && (
            <div className="mt-4">
              <p className="text-sm text-[#6B6A64]">Upload documents and track their indexing status.</p>
              <label className="mt-5 flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-[#A9A69D] bg-[#F3F0E8] px-5 text-center transition hover:border-[#E4572E] hover:bg-[#E4572E]/5">
                {isUploading ? <Loader2 className="h-5 w-5 animate-spin text-[#E4572E]" /> : <UploadCloud className="h-5 w-5 text-[#6B6A64]" />}
                <span className="mt-3 text-sm font-semibold">{isUploading ? "Uploading…" : "Upload a file"}</span>
                <span className="mt-2 text-xs text-[#6B6A64]">PDF, DOCX, TXT, MD · max 100 MB</span>
                <input type="file" accept=".pdf,.docx,.txt,.md" onChange={handleFileInput} disabled={isUploading || isSavingRag || ragDirty} className="sr-only" />
              </label>
              <div className="mt-6">
                <h3 className="text-sm font-semibold">Uploaded files</h3>
                <DataTable
                  columns={fileColumns}
                  data={filteredFiles}
                  getRowId={(file) => file._id}
                  isLoading={isLoadingFiles}
                  searchValue={fileSearch}
                  onSearchChange={setFileSearch}
                  searchPlaceholder="Search files..."
                  onRefresh={() => loadFiles()}
                  isRefreshing={isLoadingFiles}
                  toolbarAction={ragSaveStatus}
                  emptyState={<div className="px-5 py-10 text-center text-xs text-[#6B6A64]">{fileSearch ? "No matching files." : "No files yet. Upload your first document."}</div>}
                  totalRecords={files.length}
                  recordLabel="files"
                  skeletonRows={2}
                />
              </div>
            </div>
          )}

          {section === "model" && (
            <div className="mt-5 max-w-[650px]">
              <label htmlFor="agent-model" className="block text-sm font-medium">Model</label>
              <select id="agent-model" value={modelConfigId} onChange={(event) => setModelConfigId(event.target.value)} disabled={isLoadingModels || isSaving || Boolean(modelsError)}
                className="mt-2 h-11 w-full rounded-md border border-[#D8D5CC] bg-[#FAF9F5] px-3 text-sm outline-none focus:border-[#E4572E]">
                <option value="" disabled={Boolean(agent.modelConfigId)}>{isLoadingModels ? "Loading models…" : "Select a model configuration"}</option>
                {models.map((model) => <option key={model._id} value={model._id}>{model.name}</option>)}
              </select>
              {modelsError ? <p className="mt-2 text-xs text-[#B84A45]">{modelsError}</p> : !isLoadingModels && models.length === 0 && <p className="mt-2 text-xs text-[#6B6A64]">No models configured. <Link href="/settings" className="font-semibold text-[#B44929] underline">Add a model in Settings</Link>.</p>}
              <div className="mt-6 flex items-center justify-between">
                <label htmlFor="agent-instructions" className="text-sm font-medium">Instructions</label>
                <span className="text-xs text-[#96938A]">{instructions.length} / 12000</span>
              </div>
              <textarea id="agent-instructions" value={instructions} onChange={(event) => setInstructions(event.target.value.slice(0, 12000))} disabled={isSaving} rows={9}
                placeholder="Tell this agent how to respond." className="mt-2 w-full resize-y rounded-md border border-[#D8D5CC] bg-[#FAF9F5] px-3.5 py-3 text-sm leading-6 outline-none focus:border-[#E4572E]" />
              <label htmlFor="context-messages" className="mt-6 block text-sm font-medium">Previous messages for context</label>
              <p className="mt-1 text-xs leading-5 text-[#6B6A64]">Include 0–40 previous user and assistant messages from this chat. The current question is always included.</p>
              <input id="context-messages" type="number" min="0" max="40" step="1" value={contextMessages} onChange={(event) => setContextMessages(event.target.value === "" ? "" : Number(event.target.value))} disabled={isSaving} className="mt-2 h-11 w-28 rounded-md border border-[#D8D5CC] bg-[#FAF9F5] px-3 text-sm outline-none focus:border-[#E4572E]" />
              <button type="button" onClick={saveInstructions} disabled={isSaving || isSavingRag || !Number.isInteger(contextMessages) || contextMessages < 0 || contextMessages > 40 || (modelConfigId !== (agent.modelConfigId || "") && isLoadingModels)} className={saveClass}>
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save model settings
              </button>
            </div>
          )}

          {section === "retrieval" && (
            <div className="max-w-[650px]">
              <RagConfigFields value={ragConfig} onChange={setRagConfig} disabled={isSavingRag} />

            </div>
          )}
        </section>
      </div>

      <AlertDialog
        isOpen={Boolean(filePendingDeletion)}
        title="Delete this file?"
        description={filePendingDeletion ? filePendingDeletion.originalFilename + " will be permanently removed" : ""}
        confirmLabel="Delete file"
        onCancel={() => setFilePendingDeletion(null)}
        onConfirm={() => deleteFile(filePendingDeletion)}
        isConfirming={isDeletingFile}
      />
    </div>
  );
}
