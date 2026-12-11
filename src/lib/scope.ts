/**
 * Who is acting, and in which workspace. Every data function takes one and
 * only ever reads or changes records in that workspace.
 */
export type Scope = { userId: string; workspaceId: string };
