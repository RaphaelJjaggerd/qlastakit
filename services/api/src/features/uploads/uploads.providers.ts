// Binds the database and the storage adapter into core's upload functions.
import {
  type OrgContext,
  type SaveUploadResult,
  saveAvatar,
  saveOrgLogo,
  type SignUploadResult,
  signAvatar,
  signOrgLogo,
  type StorageAdapter,
} from "@qlastakit/core";
import { STORAGE_ADAPTER } from "../../adapters/storage/storage.module";
import { getDb } from "../../db";

export const UPLOADS = Symbol("UPLOADS");

export interface UploadsService {
  signAvatar(ctx: OrgContext, input: unknown): Promise<SignUploadResult>;
  saveAvatar(ctx: OrgContext): Promise<SaveUploadResult>;
  signOrgLogo(ctx: OrgContext, input: unknown): Promise<SignUploadResult>;
  saveOrgLogo(ctx: OrgContext): Promise<SaveUploadResult>;
}

export const uploadsProvider = {
  provide: UPLOADS,
  inject: [STORAGE_ADAPTER],
  // getDb() runs per call, so building the app (and the spec export) needs no database.
  useFactory: (adapter: StorageAdapter): UploadsService => ({
    signAvatar: async (ctx, input) => signAvatar(adapter, ctx, input),
    saveAvatar: (ctx) => saveAvatar(getDb(), adapter, ctx),
    signOrgLogo: (ctx, input) => signOrgLogo(getDb(), adapter, ctx, input),
    saveOrgLogo: (ctx) => saveOrgLogo(getDb(), adapter, ctx),
  }),
};
