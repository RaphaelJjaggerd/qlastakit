import { Module } from "@nestjs/common";
import { BillingController } from "./billing.controller";
import { billingProvider } from "./billing.providers";

@Module({ controllers: [BillingController], providers: [billingProvider] })
export class BillingModule {}
