/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState } from "react";

export const useMutation = <T extends (...args: any[]) => Promise<any>>(
  callback: T
) => {
  const [isLoading, setIsLoading] = useState(false);
  const mutate = async (
    ...args: Parameters<T>
  ): Promise<Awaited<ReturnType<T>>> => {
    setIsLoading(true);
    try {
      const result = await callback(...args);
      return result;
    } finally {
      setIsLoading(false);
    }
  };
  return { mutate, isLoading };
};
