import { Injectable } from '@nestjs/common';
import { createApiClient } from '@neondatabase/api-client';
import { appEnv } from 'src/config/env';

@Injectable()
export class NeonService {
  private readonly client = createApiClient({ apiKey: appEnv.NEON_API_KEY });

  async createDatabase(
    projectSlug: string,
  ): Promise<{ databaseId: string; connectionUrl: string }> {
    const { data } = await this.client.createProject({
      project: { name: projectSlug, org_id: appEnv.NEON_ORG_ID },
    });

    const details = data.connection_uris[0];
    const { connection_uri, connection_parameters } = details;

    // Replace the direct endpoint host with the pooler host so each acquire/release
    // cycle uses PgBouncer instead of a raw TCP connection.
    const poolerUrl = connection_uri.replace(
      connection_parameters.host,
      connection_parameters.pooler_host,
    );

    return {
      databaseId: data.project.id,
      connectionUrl: poolerUrl,
    };
  }

  async deleteDatabase(neonDatabaseId: string): Promise<void> {
    await this.client.deleteProject(neonDatabaseId);
  }
}
