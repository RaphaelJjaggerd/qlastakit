// Binds the database into core's notes functions. This file is the only place in the
// notes feature that touches the db; the controller sees the result through NOTES.
import { createNote, listNotes, type Note, type OrgContext } from "@qlastakit/core";
import { getDb } from "../../db";

export const NOTES = Symbol("NOTES");

export interface Notes {
  list(ctx: OrgContext): Promise<Note[]>;
  create(ctx: OrgContext, input: unknown): Promise<Note>;
}

export const notesProvider = {
  provide: NOTES,
  // getDb() runs per call, so building the app (and the spec export) needs no database.
  useFactory: (): Notes => ({
    list: (ctx) => listNotes(getDb(), ctx),
    create: (ctx, input) => createNote(getDb(), ctx, input),
  }),
};
