"use client";

import * as React from "react";
import { FileText, ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export interface UploadedFileItem {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
}

interface FileUploaderProps {
  value: UploadedFileItem[];
  onChange: (files: UploadedFileItem[]) => void;
  visibility?: "PRIVATE" | "PUBLIC";
  imagesOnly?: boolean;
  multiple?: boolean;
  maxFiles?: number;
  captureEnvironment?: boolean;
  label?: string;
}

export function FileUploader({
  value,
  onChange,
  visibility = "PRIVATE",
  imagesOnly = false,
  multiple = true,
  maxFiles = 6,
  captureEnvironment = false,
  label = "Upload file",
}: FileUploaderProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const remaining = maxFiles - value.length;
    if (remaining <= 0) {
      toast.error(`Maximum of ${maxFiles} files allowed`);
      return;
    }

    const toUpload = Array.from(fileList).slice(0, remaining);
    setUploading(true);
    const newlyUploaded: UploadedFileItem[] = [];

    try {
      for (const file of toUpload) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("visibility", visibility);
        formData.append("imagesOnly", String(imagesOnly));

        const res = await fetch("/api/uploads", {
          method: "POST",
          body: formData,
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Upload failed");
        }
        newlyUploaded.push(json as UploadedFileItem);
      }

      onChange(multiple ? [...value, ...newlyUploaded] : newlyUploaded.slice(-1));
      toast.success(
        newlyUploaded.length === 1
          ? "File uploaded"
          : `${newlyUploaded.length} files uploaded`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removeFile = (id: string) => {
    onChange(value.filter((f) => f.id !== id));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          multiple={multiple}
          accept={
            imagesOnly
              ? "image/jpeg,image/png,image/webp"
              : "image/jpeg,image/png,image/webp,application/pdf"
          }
          capture={captureEnvironment ? "environment" : undefined}
          onChange={(e) => handleFiles(e.target.files)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading || (!multiple && value.length >= 1) || value.length >= maxFiles}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="mr-1.5 size-4 animate-spin" />
          ) : (
            <Upload className="mr-1.5 size-4" />
          )}
          {uploading ? "Uploading..." : label}
        </Button>
        <span className="text-[12px] text-muted-foreground">
          {imagesOnly ? "JPG, PNG, WEBP up to 10 MB" : "JPG, PNG, WEBP, PDF up to 10 MB"}
        </span>
      </div>

      {value.length > 0 ? (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {value.map((f) => (
            <li
              key={f.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]"
            >
              <div className="flex min-w-0 items-center gap-2">
                {f.mimeType.startsWith("image/") ? (
                  <ImageIcon className="size-4 shrink-0 text-muted-foreground" />
                ) : (
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                )}
                <a
                  href={`/api/files/${f.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate font-medium text-foreground hover:underline"
                >
                  {f.originalName}
                </a>
                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                  {(f.size / 1024).toFixed(0)} KB
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground hover:text-destructive"
                onClick={() => removeFile(f.id)}
              >
                <Trash2 className="size-3.5" />
                <span className="sr-only">Remove {f.originalName}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
