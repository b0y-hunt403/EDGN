import { Module } from "@nestjs/common";
import { LegalModule } from "../legal/legal.module";
import { CashMarginController } from "./cash-margin.controller";
import { CashMarginService } from "./cash-margin.service";

@Module({
  imports: [LegalModule],
  controllers: [CashMarginController],
  providers: [CashMarginService],
  exports: [CashMarginService],
})
export class BanksModule {}
