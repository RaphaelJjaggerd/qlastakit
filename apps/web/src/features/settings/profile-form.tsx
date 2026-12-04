// Profile screen: the display name is editable, the email is shown read-only (PRD 2.3: no
// email change in v1). Errors are shown by Better Auth's code, never its text.
import { saveAvatarUpload, signAvatarUpload } from "@qlastakit/api-client";
import { Button, Input, Label } from "@qlastakit/ui";
import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { ImageUpload } from "@/features/uploads/image-upload";
import type { MessageKey } from "@/i18n";

export function ProfileForm({
  user,
}: {
  user: { name: string; email: string; image?: string | null };
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [error, setError] = useState<MessageKey | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = new FormData(e.currentTarget).get("name");
    const name = typeof raw === "string" ? raw.trim() : "";
    if (!name) return;
    setPending(true);
    setError(null);
    setSaved(false);
    const failure = await router.options.context.sessionSource.updateName(name);
    setPending(false);
    if (failure !== null) {
      setError("settings.error.generic");
      return;
    }
    // Reload the session so the shell shows the new name.
    await router.invalidate();
    setSaved(true);
  }

  return (
    <div className="max-w-md space-y-6">
      <ImageUpload
        label={t("settings.profile.avatar")}
        current={user.image}
        fallback={user.name.slice(0, 2).toUpperCase()}
        sign={async (input) => (await signAvatarUpload({ body: input })).data ?? null}
        save={async () => (await saveAvatarUpload()).data ?? null}
        onSaved={() => router.invalidate()}
      />
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="profile-name">{t("settings.profile.name")}</Label>
          <Input
            id="profile-name"
            name="name"
            defaultValue={user.name}
            autoComplete="name"
            maxLength={100}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="profile-email">{t("settings.profile.email")}</Label>
          <Input id="profile-email" value={user.email} readOnly disabled />
          <p className="text-sm text-muted-foreground">{t("settings.profile.emailHint")}</p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {t(error)}
          </p>
        )}
        {saved && (
          <p role="status" className="text-sm">
            {t("settings.profile.saved")}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {t("settings.profile.submit")}
        </Button>
      </form>
    </div>
  );
}
