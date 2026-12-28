import type { ObjectResponseDto } from "@calamo/shared";

export function isScaffoldName(
  actionName: string,
  objects: ObjectResponseDto[],
): boolean {
  for (const obj of objects) {
    if (
      actionName === `list_${obj.pluralName}` ||
      actionName === `get_${obj.name}_by_id` ||
      actionName === `create_${obj.name}` ||
      actionName === `update_${obj.name}_by_id` ||
      actionName === `delete_${obj.name}_by_id`
    ) {
      return true;
    }
  }
  return false;
}
