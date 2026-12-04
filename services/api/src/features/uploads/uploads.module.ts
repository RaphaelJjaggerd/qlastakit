import { Module } from "@nestjs/common";
import { UploadsController } from "./uploads.controller";
import { uploadsProvider } from "./uploads.providers";

@Module({ controllers: [UploadsController], providers: [uploadsProvider] })
export class UploadsModule {}
