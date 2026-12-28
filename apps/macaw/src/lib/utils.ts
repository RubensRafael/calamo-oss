import { clsx, type ClassValue } from "clsx";
import { toast } from "sonner";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function displayArrayToastErrors(errors: string[]) {
  errors.forEach((error) => {
    toast.error(error);
  });
}
