"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  Download,
  FileText,
  Loader2,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";

import AlertDialog from "@/components/AlertDialog";
import DataTable from "@/components/DataTable";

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

export default function AgentDetailsModal({ agent, onClose, onAgentUpdated }) {
  const [instructions, setInstructions] = useState(agent.instructions || "");
  const [files, setFiles] = useState([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const [fileSearch, setFileSearch] = useState("");
  const [filePendingDeletion, setFilePendingDeletion] = useState(null);
  const [isDeletingFile, setIsDeletingFile] = useState(false);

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
    if (!files.some((file) => ["queued", "processing"].includes(file.ingestionStatus))) return;
    const timer = window.setInterval(() => void loadFiles(true), 3000);
    return () => window.clearInterval(timer);
  }, [files, loadFiles]);

  async function saveInstructions() {
    setIsSaving(true);
    setError("");

    try {
      const response = await fetch(`/api/protected/agents/${agent._id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions }),
      });
      const data = await readResponse(response);

      onAgentUpdated(data.agent);
      setInstructions(data.agent.instructions || "");
    } catch (saveError) {
      setError(saveError.message || "Unable to save instructions.");
    } finally {
      setIsSaving(false);
    }
  }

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
      setFiles((currentFiles) => currentFiles.filter((item) => item._id !== file._id));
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
      [file.originalFilename, file.uploadStatus, file.contentType]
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
      render: (file) => (
        <span className={`font-mono text-[9px] uppercase tracking-[0.1em] ${file.ingestionStatus === "failed" ? "text-red-700" : "text-[#477A5A]"}`}>
          {file.ingestionStatus === "completed" ? "Indexed" : file.ingestionStatus || file.uploadStatus}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (file) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => downloadFile(file)}
            disabled={file.uploadStatus === "uploading"}
            aria-label={`Download ${file.originalFilename}`}
            className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-transparent text-[#6B6A64] transition hover:border-[#D8D5CC] hover:bg-[#FAF9F5] hover:text-[#171717] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFilePendingDeletion(file)}
            aria-label={`Delete ${file.originalFilename}`}
            className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-transparent text-[#B84A45] transition hover:border-[#B84A45]/30 hover:bg-[#B84A45]/5"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#171717]/35 p-4 sm:p-8"
      onMouseDown={onClose}
      role="presentation"
    >
      <section
        className="flex h-[78vh] w-full max-w-[1120px] flex-col overflow-hidden border border-[#D8D5CC] bg-[#FAF9F5] shadow-[0_20px_60px_rgba(23,23,23,0.18)] lg:w-[70vw]"
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-details-title"
      >
        <header className="flex items-start justify-between border-b border-[#D8D5CC] px-5 py-5 sm:px-7">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <span className="h-px w-6 bg-[#E4572E]" />
              <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[#6B6A64]">
                Agent Registry / Configuration
              </span>
            </div>
            <h2 id="agent-details-title" className="text-[25px] font-bold tracking-[-0.035em]">
              {agent.name || "Unnamed Agent"}
            </h2>
            <p className="mt-2 text-[12px] text-[#6B6A64]">
              Review configuration, define operating instructions, and manage knowledge files.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-transparent text-[#6B6A64] transition hover:border-[#D8D5CC] hover:bg-[#F3F0E8] hover:text-[#171717]"
            aria-label="Close agent configuration"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-7">
          {error && (
            <div className="mb-6 flex items-start gap-2 border border-[#B84A45]/30 bg-[#B84A45]/5 px-3.5 py-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B84A45]" />
              <p className="text-[11px] leading-5 text-[#8F3936]">{error}</p>
            </div>
          )}

          <div className="grid border-y border-[#D8D5CC] sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Model", agent.model || "Not specified"],
              ["Status", agent.status || "Unknown"],
              ["Created", formatDate(agent.createdAt)],
              ["Description", agent.description || "No description provided"],
            ].map(([label, value]) => (
              <div key={label} className="border-b border-[#D8D5CC] px-4 py-4 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
                <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-[#6B6A64]">{label}</p>
                <p className="mt-2 truncate font-mono text-[10px] text-[#171717]">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-7 grid gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.85fr)]">
            <section>
              <div className="flex items-center justify-between">
                <label htmlFor="agent-instructions" className="font-mono text-[9px] font-medium uppercase tracking-[0.15em] text-[#6B6A64]">
                  Behaviour / Instructions
                </label>
                <span className="font-mono text-[9px] text-[#96938A]">{instructions.length} / 12000</span>
              </div>
              <textarea
                id="agent-instructions"
                value={instructions}
                onChange={(event) => setInstructions(event.target.value.slice(0, 12000))}
                rows={13}
                placeholder="Define how this agent should reason, respond, use retrieved knowledge, and handle uncertainty."
                className="mt-3 w-full resize-none rounded-[7px] border border-[#D8D5CC] bg-[#FAF9F5] px-3.5 py-3 text-[13px] leading-5 text-[#171717] outline-none transition placeholder:text-[#9A9890] hover:border-[#A9A69D] focus:border-[#E4572E] focus:ring-2 focus:ring-[#E4572E]/10"
              />
              <button
                type="button"
                onClick={saveInstructions}
                disabled={isSaving}
                className="mt-3 flex h-9 items-center gap-2 rounded-[6px] bg-[#171717] px-3.5 text-[11px] font-semibold text-[#FAF9F5] transition hover:bg-[#E4572E] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Save instructions
              </button>
            </section>

            <section>
              <p className="font-mono text-[9px] font-medium uppercase tracking-[0.15em] text-[#6B6A64]">Knowledge files</p>
              <label className="mt-3 flex min-h-36 cursor-pointer flex-col items-center justify-center border border-dashed border-[#A9A69D] bg-[#F3F0E8] px-5 text-center transition hover:border-[#E4572E] hover:bg-[#E4572E]/5">
                {isUploading ? <Loader2 className="h-5 w-5 animate-spin text-[#E4572E]" /> : <UploadCloud className="h-5 w-5 text-[#6B6A64]" />}
                <span className="mt-3 text-[12px] font-semibold text-[#171717]">
                  {isUploading ? "Uploading to secure storage…" : "Upload a knowledge file"}
                </span>
                <span className="mt-1 font-mono text-[8px] uppercase tracking-[0.12em] text-[#6B6A64]">PDF, DOCX, TXT, MD · max 100 MB</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={handleFileInput}
                  disabled={isUploading}
                  className="sr-only"
                />
              </label>

              <DataTable
                columns={fileColumns}
                data={filteredFiles}
                getRowId={(file) => file._id}
                gridClassName="lg:grid-cols-[minmax(0,1.5fr)_80px_90px_76px]"
                isLoading={isLoadingFiles}
                searchValue={fileSearch}
                onSearchChange={setFileSearch}
                searchPlaceholder="Search knowledge files..."
                emptyState={
                  <div className="px-5 py-10 text-center text-[11px] leading-5 text-[#6B6A64]">
                    {fileSearch ? "No matching knowledge files." : "No knowledge files have been uploaded for this agent."}
                  </div>
                }
                totalRecords={files.length}
                recordLabel="files"
                skeletonRows={2}
              />
            </section>
          </div>
        </div>
      </section>

      <AlertDialog
        isOpen={Boolean(filePendingDeletion)}
        title="Delete knowledge file?"
        description={
          filePendingDeletion
            ? `${filePendingDeletion.originalFilename} will be permanently removed`
            : ""
        }
        confirmLabel="Delete file"
        onCancel={() => setFilePendingDeletion(null)}
        onConfirm={() => deleteFile(filePendingDeletion)}
        isConfirming={isDeletingFile}
      />
    </div>
  );
}
