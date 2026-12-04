// One image control for the avatar and the org logo (PRD 2.4): checks the type and size in the
// browser for a quick message (the API checks again), asks the API to sign, PUTs the file to the
// signed URL, then asks the API to save. The caller passes the two API calls, from the
// generated client; each resolves to null when the API refused.
import { Avatar, AvatarFallback, AvatarImage, Button, Label } from "@qlastakit/ui";
import { type ChangeEvent, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MessageKey } from "@/i18n";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;

export interface ImageUploadProps {
  label: string;
  /** The saved image URL, if any. */
  current: string | null | undefined;
  /** What the placeholder shows when there is no image (initials). */
  fallback: string;
  sign: (input: { contentType: string; size: number }) => Promise<{ uploadUrl: string } | null>;
  save: () => Promise<{ url: string } | null>;
  /** Called with the new URL once saved. */
  onSaved: (url: string) => void | Promise<void>;
}

export function ImageUpload({ label, current, fallback, sign, save, onSaved }: ImageUploadProps) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [shown, setShown] = useState<string | null>(null);

  async function onChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setSaved(false);
    if (!TYPES.includes(file.type)) return setError("upload.error.type");
    if (file.size > MAX_BYTES) return setError("upload.error.size");
    setError(null);
    setPending(true);
    try {
      const signed = await sign({ contentType: file.type, size: file.size });
      if (!signed) return setError("upload.error.generic");
      const put = await fetch(signed.uploadUrl, {
        method: "PUT",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!put.ok) return setError("upload.error.generic");
      const result = await save();
      if (!result) return setError("upload.error.generic");
      setShown(result.url);
      await onSaved(result.url);
      setSaved(true);
    } catch {
      setError("upload.error.generic");
    } finally {
      setPending(false);
    }
  }

  const src = shown ?? current ?? undefined;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-4">
        <Avatar size="lg" className="size-16">
          {src && <AvatarImage src={src} alt="" />}
          <AvatarFallback>{fallback}</AvatarFallback>
        </Avatar>
        <input
          ref={input}
          id={id}
          type="file"
          accept={TYPES.join(",")}
          onChange={onChange}
          className="sr-only"
        />
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          {t("upload.choose")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("upload.hint")}</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm">
          {t("upload.saved")}
        </p>
      )}
    </div>
  );
}
