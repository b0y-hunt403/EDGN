import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { BranchesController, InstitutionsController } from "./institutions.controller";
import { InstitutionsService } from "./institutions.service";

@Module({
  imports: [AuthModule],
  controllers: [InstitutionsController, BranchesController],
  providers: [InstitutionsService],
})
export class InstitutionsModule {}
