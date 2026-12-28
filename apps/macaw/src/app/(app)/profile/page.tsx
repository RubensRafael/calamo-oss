import type { Metadata } from "next";
import { TextH3 } from "@/components/ui/typography";

export const metadata: Metadata = { title: "Profile" };
import { ProfileForm } from "./ProfileForm";
import { ProfileTeamList } from "./ProfileTeamList";
import { Separator } from "@/components/ui/separator";

export default function ProfilePage() {
  return (
    <div className="max-w-xl space-y-8">
      <div className="space-y-3">
        <TextH3>Profile</TextH3>
        <ProfileForm />
      </div>
      <Separator />
      <div className="space-y-3">
        <TextH3>Teams</TextH3>
        <ProfileTeamList />
      </div>
    </div>
  );
}
