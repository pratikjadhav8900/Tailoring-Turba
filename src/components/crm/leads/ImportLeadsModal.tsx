"use client";

import React, { useState, useRef } from "react";
import { X, Upload, FileText, CheckCircle2, AlertTriangle } from "lucide-react";
import toast from "react-hot-toast";
import { LEAD_SOURCE_LABELS } from "@/types/crm";
import type { CrmEmployee } from "@/types/crm";
import { parseCsvWithHeaders } from "@/lib/crm/csv";
import {
  autoMapCsvHeaders,
  cleanImportCell,
  IMPORT_FIELD_OPTIONS,
  type CrmImportField,
} from "@/lib/crm/lead-import";

interface ImportLeadsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
  salesReps: CrmEmployee[];
}

export const ImportLeadsModal: React.FC<ImportLeadsModalProps> = ({
  isOpen,
  onClose,
  onImported,
  salesReps,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [csvText, setCsvText] = useState("");
  const [csvColumns, setCsvColumns] = useState<{ key: string; label: string; sample: string }[]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<string, CrmImportField>>({});
  const [rowCount, setRowCount] = useState(0);
  const [defaultSource, setDefaultSource] = useState("OLD_CUSTOMER_DATA");
  const [assignedToId, setAssignedToId] = useState("");
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ created: number; skipped: number; totalRows: number; errors: string[] } | null>(null);

  if (!isOpen) return null;

  const handleFile = (file: File) => {
    setFileName(file.name);
    setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      setCsvText(text);
      const parsed = parseCsvWithHeaders(text);
      const sampleRows = parsed.rows.slice(0, 15);
      const cols = parsed.rawHeaders
        .map((raw) => ({ key: raw.toLowerCase(), label: raw }))
        .filter((c) => Boolean(c.key))
        .map((c) => ({
          ...c,
          sample: sampleRows.map((r) => cleanImportCell(r[c.key])).find(Boolean) || "",
        }));
      setCsvColumns(cols);
      setColumnMapping(autoMapCsvHeaders(parsed.headers, sampleRows));
      setRowCount(parsed.rows.length);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!csvText) {
      toast.error("Choose a CSV file first");
      return;
    }
    setImporting(true);
    try {
      const res = await fetch("/api/crm/leads/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csv: csvText,
          defaultSource,
          defaultAssignedToId: assignedToId || undefined,
          columnMapping,
        }),
      });
      const rawText = await res.text();
      let data: any = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }
      if (!res.ok) throw new Error(data?.error || `Import failed (HTTP ${res.status})`);
      if (!data) throw new Error("Empty response from server");
      setResult(data);
      toast.success(`Imported ${data.created} of ${data.totalRows} rows`);
      onImported();
    } catch (err: any) {
      toast.error(err.message || "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const handleClose = () => {
    setFileName("");
    setCsvText("");
    setCsvColumns([]);
    setColumnMapping({});
    setRowCount(0);
    setResult(null);
    onClose();
  };

  const hasIdentifierMapping = Object.values(columnMapping).some(
    (f) => f === "name" || f === "companyName" || f === "phone"
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-xs" onClick={handleClose} />
      <div className="relative z-10 w-full max-w-xl bg-white rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEEF2] sticky top-0 bg-white z-10">
          <h2 className="text-base font-bold text-[#111827]">Import Leads (CSV)</h2>
          <button onClick={handleClose} className="text-[#9CA3AF] hover:text-[#111827]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#6B7280] leading-relaxed">
            Upload any CSV lead sheet—columns are auto-detected and you can adjust the mapping below before importing.
          </p>

          <input ref={fileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full border-2 border-dashed border-[#E5E8ED] hover:border-[#294238] rounded-xl p-5 flex flex-col items-center gap-1.5 text-[#6B7280] hover:text-[#294238] transition-colors"
          >
            {fileName ? <FileText className="w-6 h-6" /> : <Upload className="w-6 h-6" />}
            <span className="text-sm font-semibold">{fileName || "Click to choose a CSV file"}</span>
            {rowCount > 0 && (
              <span className="text-xs text-[#768579]">{rowCount.toLocaleString()} rows detected</span>
            )}
          </button>

          {csvColumns.length > 0 && (
            <div className="rounded-xl border border-[#ECEEF2] overflow-hidden">
              <div className="px-3.5 py-2 bg-[#FAF9F5] border-b border-[#ECEEF2] flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-[#4A4A45]">
                  Column Mapping
                </span>
                {!hasIdentifierMapping && (
                  <span className="text-xs font-semibold text-[#DC2626]">
                    Map at least Name, Company, or Phone
                  </span>
                )}
              </div>
              <div className="divide-y divide-[#F3F4F6] max-h-56 overflow-y-auto">
                {csvColumns.map((col) => (
                  <div key={col.key} className="grid grid-cols-12 items-center gap-2 px-3.5 py-2 text-sm">
                    <div className="col-span-4 font-semibold text-[#171916] truncate" title={col.label}>
                      {col.label}
                    </div>
                    <div className="col-span-4 text-xs text-[#768579] truncate" title={col.sample || "Empty"}>
                      {col.sample || <span className="italic">empty</span>}
                    </div>
                    <div className="col-span-4">
                      <select
                        value={columnMapping[col.key] || "skip"}
                        onChange={(e) =>
                          setColumnMapping((m) => ({
                            ...m,
                            [col.key]: e.target.value as CrmImportField,
                          }))
                        }
                        className="w-full bg-white border border-[#D1D5DB] rounded-lg px-2 py-1 text-xs font-medium text-[#171916] focus:border-[#294238] outline-none"
                      >
                        {IMPORT_FIELD_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-[#374151] mb-1.5">Default Source</label>
              <select
                className="w-full bg-white border border-[#D1D5DB] rounded-lg px-3 py-2 text-base text-[#111827] focus:border-[#294238] focus:ring-2 focus:ring-[#294238]/20 outline-none"
                value={defaultSource}
                onChange={(e) => setDefaultSource(e.target.value)}
              >
                {Object.entries(LEAD_SOURCE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#374151] mb-1.5">Assign To</label>
              <select
                className="w-full bg-white border border-[#D1D5DB] rounded-lg px-3 py-2 text-base text-[#111827] focus:border-[#294238] focus:ring-2 focus:ring-[#294238]/20 outline-none"
                value={assignedToId}
                onChange={(e) => setAssignedToId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {salesReps.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {result && (
            <div className="rounded-xl border border-[#ECEEF2] p-3 text-sm space-y-1.5">
              <div className="flex items-center gap-1.5 text-[#059669] font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {result.created} leads imported
              </div>
              {result.skipped > 0 && (
                <div className="flex items-center gap-1.5 text-[#D97706] font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {result.skipped} rows skipped
                </div>
              )}
              {result.errors.length > 0 && (
                <div className="text-[#9CA3AF] max-h-24 overflow-y-auto">
                  {result.errors.map((e, i) => (
                    <div key={i}>{e}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={handleClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-[#4B5563] hover:bg-[#F4F6F9] transition-colors">
              Close
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={importing || !csvText || !hasIdentifierMapping}
              className="px-5 py-2 rounded-lg bg-[#294238] hover:bg-[#1F332B] text-white text-sm font-semibold shadow-xs transition-all disabled:opacity-50"
            >
              {importing ? "Importing..." : "Import Leads"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
