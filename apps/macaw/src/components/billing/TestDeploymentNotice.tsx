import { FlaskConical } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function TestDeploymentNotice() {
  return (
    <Alert>
      <FlaskConical />
      <AlertTitle className="line-clamp-none">
        This is a personal project, for testing only
      </AlertTitle>
      <AlertDescription>
        <p>
          Payments are in test mode, so you won&apos;t be charged. To try a paid
          plan, use card 4242 4242 4242 4242 with any future date and any CVC.
        </p>
        <p>
          Don&apos;t store important data here. It may be deleted at any time.
        </p>
      </AlertDescription>
    </Alert>
  );
}
