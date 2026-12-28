import { Controller, Get } from '@nestjs/common';
import { CommandCatalogItemDto } from '@calamo/shared';
import { coreCommands } from './commands';

@Controller('commands')
export class CommandsController {
  // GET /commands — lists the command catalog for the UI step editor.
  // Authenticated but not resource-scoped: commands are globally available
  // to every project in the install.
  @Get()
  list(): CommandCatalogItemDto[] {
    return Object.values(coreCommands).map(
      (handler) =>
        new CommandCatalogItemDto({
          name: handler.name,
          description: handler.catalog.description,
          args: handler.catalog.args,
          returns: handler.catalog.returns,
          options: handler.catalog.options,
        }),
    );
  }
}
