export const EMULATOR_PROPS: Record<string, string>;
export function createGasContext(
  props?: Record<string, string>,
  onFetch?: (url: string) => void,
): { ctx: any; post: (rpc: Record<string, unknown> | string) => any };
