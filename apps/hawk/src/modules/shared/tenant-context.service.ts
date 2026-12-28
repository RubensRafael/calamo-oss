import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface TenantContext {
  schemaName: string;
  projectId: string;
  teamId: string;
}

@Injectable()
export class TenantContextService {
  private readonly als = new AsyncLocalStorage<TenantContext>();

  run<T>(context: TenantContext, fn: () => T): T {
    return this.als.run(context, fn);
  }

  get(): TenantContext | undefined {
    return this.als.getStore();
  }

  require(): TenantContext {
    const ctx = this.get();
    if (!ctx) {
      throw new Error('Tenant context not available');
    }
    return ctx;
  }
}
