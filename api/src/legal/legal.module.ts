import { Module } from "@nestjs/common";
import { DocumentsModule } from "../documents/documents.module";
import { EvidenceController } from "./evidence.controller";
import { EvidenceService } from "./evidence.service";
import {
  CourtDirectoryController,
  JudicialCaseController,
} from "./judicial-case.controller";
import { JudicialCaseService } from "./judicial-case.service";
import { LegalHoldController } from "./legal-hold.controller";
import { LegalHoldService } from "./legal-hold.service";

@Module({
  imports: [DocumentsModule],
  controllers: [
    LegalHoldController,
    EvidenceController,
    JudicialCaseController,
    CourtDirectoryController,
  ],
  providers: [LegalHoldService, EvidenceService, JudicialCaseService],
  exports: [LegalHoldService, EvidenceService, JudicialCaseService],
})
export class LegalModule {}
