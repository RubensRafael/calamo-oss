"use client";

import { useUser } from "@/contexts/UserContext";
import { displayArrayToastErrors } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { User as UserIcon, Mail } from "lucide-react";
import { useForm } from "react-hook-form";
import { updateMe } from "@/data/services/users.api";
import { toast } from "sonner";

type FormValues = {
  firstName: string;
  lastName: string;
  email: string;
};

export function ProfileForm() {
  const { user, setUser } = useUser();

  const { register, handleSubmit } = useForm<FormValues>({
    defaultValues: {
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
      email: user?.email ?? "",
    },
  });

  const onSubmit = async (data: FormValues) => {
    const result = await updateMe(data);

    if (result.errors) {
      displayArrayToastErrors(result.errors);
      return;
    }
    setUser(data);
    toast.success("Profile updated successfully");
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-2 gap-4">
      <div>
        <div className="text-sm text-muted-foreground mb-1">First name</div>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <UserIcon />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput {...register("firstName")} required />
        </InputGroup>
      </div>

      <div>
        <div className="text-sm text-muted-foreground mb-1">Last name</div>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <UserIcon />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput {...register("lastName")} required />
        </InputGroup>
      </div>

      <div className="col-span-2">
        <div className="text-sm text-muted-foreground mb-1">Email</div>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>
              <Mail />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput {...register("email")} type="email" required />
        </InputGroup>
      </div>

      <div className="flex w-full gap-2 pt-2 col-span-2">
        <Button className="w-full" type="submit">
          Save
        </Button>
      </div>
    </form>
  );
}
