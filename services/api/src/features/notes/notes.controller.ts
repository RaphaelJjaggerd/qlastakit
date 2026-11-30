// HTTP layer only: parse the request, call one core function, map the result.
import { Body, Controller, Get, Inject, Post, UseGuards } from "@nestjs/common";
import { ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CreateNote, Note, type OrgContext } from "@qlastakit/core";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";
import { Org, SessionGuard } from "../../auth/session.guard";
import { NOTES, type Notes } from "./notes.providers";

class NoteDto extends createZodDto(Note) {}
class NoteListDto extends createZodDto(z.array(Note)) {}
class CreateNoteDto extends createZodDto(CreateNote) {}

@ApiTags("notes")
@Controller("notes")
@UseGuards(SessionGuard)
export class NotesController {
  constructor(@Inject(NOTES) private readonly notes: Notes) {}

  @Get()
  @ApiOperation({ operationId: "listNotes" })
  @ZodResponse({ status: 200, description: "Latest notes", type: NoteListDto })
  list(@Org() ctx: OrgContext) {
    return this.notes.list(ctx);
  }

  @Post()
  @ApiOperation({ operationId: "createNote" })
  @ApiBody({ type: CreateNoteDto })
  @ZodResponse({ status: 201, description: "Created note", type: NoteDto })
  create(@Org() ctx: OrgContext, @Body() body: unknown) {
    // Core validates the input and throws the coded validation_error itself.
    return this.notes.create(ctx, body);
  }
}
