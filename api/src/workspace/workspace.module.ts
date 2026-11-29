import { Module } from "@nestjs/common";
import {
  PublicVerificationController,
  WorkspaceController,
} from "./workspace.controller";
import { WorkspaceService } from "./workspace.service";

@Module({
  controllers: [WorkspaceController, PublicVerificationController],
  providers: [WorkspaceService],
})
export class WorkspaceModule {}
