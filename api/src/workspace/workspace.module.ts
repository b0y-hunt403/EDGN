import { Module } from "@nestjs/common";
import { IssuanceRegistryService } from "./issuance-registry.service";
import { WorkflowService } from "./workflow.service";
import {
  PublicVerificationController,
  WorkspaceController,
} from "./workspace.controller";
import { WorkspaceService } from "./workspace.service";

@Module({
  controllers: [WorkspaceController, PublicVerificationController],
  providers: [WorkspaceService, WorkflowService, IssuanceRegistryService],
  exports: [WorkspaceService, WorkflowService, IssuanceRegistryService],
})
export class WorkspaceModule {}
