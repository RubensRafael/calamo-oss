"use client";

import { useEffect, useState } from "react";
import { Palette } from "lucide-react";
import { toast } from "sonner";
import { useProject } from "@/contexts/ProjectContext";
import { useQuery } from "@/hooks/use-query";
import { useMutation } from "@/hooks/use-mutation";
import {
  getAuthConfig,
  upsertAuthConfig,
} from "@/data/services/project-auth-config.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { TextH1, TextMuted } from "@/components/ui/typography";

export default function AuthPageSettingsPage() {
  const { currentProject } = useProject();

  if (!currentProject) {
    return <TextMuted>Select a project first.</TextMuted>;
  }

  return <AuthPageSettingsContent projectId={currentProject.id} />;
}

function AuthPageSettingsContent({ projectId }: { projectId: string }) {
  const { data, isLoading } = useQuery(
    () => getAuthConfig(projectId),
    [projectId],
  );

  const [logoUrl, setLogoUrl] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#05df72");
  const [instructionText, setInstructionText] = useState("");

  useEffect(() => {
    if (data?.data) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLogoUrl(data.data.logoUrl ?? "");
      setPrimaryColor(data.data.primaryColor ?? "#05df72");
      setInstructionText(data.data.instructionText ?? "");
    }
  }, [data]);

  const { mutate: save, isLoading: isSaving } = useMutation(async () => {
    const res = await upsertAuthConfig(projectId, {
      logoUrl: logoUrl.trim() || null,
      primaryColor: primaryColor.trim() || null,
      instructionText: instructionText.trim() || null,
    });
    if (res.errors) {
      toast.error("Failed to save");
      return;
    }
    toast.success("Auth page settings saved");
  });

  if (isLoading) return <Spinner />;

  return (
    <div className="mx-auto max-w-lg space-y-8">
      <div>
        <TextH1>MCP Auth Page</TextH1>
        <TextMuted className="mt-1">
          When a user connects to your project&apos;s MCP server via OAuth, they
          land on an authorization page where they paste their access token.
          Customize its branding — logo, primary color, and the instructions
          that tell users where to find their token — so it matches your
          product.
        </TextMuted>
      </div>

      <div className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="logoUrl">Logo URL</Label>
          <Input
            id="logoUrl"
            placeholder="https://example.com/logo.png"
            value={logoUrl}
            onChange={(e) => setLogoUrl(e.target.value)}
          />
          <p className="text-muted-foreground text-xs">
            Must be an https:// link to a .jpg, .png, .svg, .webp, or .ico file.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="primaryColor">Primary color</Label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              id="primaryColorPicker"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded border bg-transparent p-0.5"
            />
            <Input
              id="primaryColor"
              placeholder="#05df72"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              className="font-mono"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="instructionText">Instructions</Label>
          <Textarea
            id="instructionText"
            placeholder="Tell your users where to find their access token…"
            value={instructionText}
            onChange={(e) => setInstructionText(e.target.value)}
            rows={3}
          />
          <p className="text-muted-foreground text-xs">
            Shown in the collapsible &quot;Where do I find this?&quot; section.
            Max 500 characters.
          </p>
        </div>
      </div>

      <Button onClick={() => void save()} disabled={isSaving}>
        {isSaving ? (
          <Spinner className="mr-2 h-4 w-4" />
        ) : (
          <Palette className="mr-2 h-4 w-4" />
        )}
        Save changes
      </Button>
    </div>
  );
}
