package et.nlt.ngelp.modules.approvals;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import et.nlt.ngelp.common.error.ErrorCode;
import et.nlt.ngelp.common.error.NgelpException;
import et.nlt.ngelp.common.security.AuthenticatedActor;
import et.nlt.ngelp.modules.approvals.domain.ApprovalDecisionType;
import et.nlt.ngelp.modules.approvals.domain.ApprovalStage;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTask;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskStatus;
import et.nlt.ngelp.modules.approvals.domain.ApprovalTaskType;
import et.nlt.ngelp.modules.audit.AuditService;
import et.nlt.ngelp.modules.institutions.domain.Institution;
import et.nlt.ngelp.modules.institutions.domain.InstitutionType;
import et.nlt.ngelp.testsupport.ActorContextRunner;
import et.nlt.ngelp.testsupport.NgelpTestFixtures;
import et.nlt.ngelp.testsupport.PostgresIntegrationTest;

/**
 * Separation-of-duties and workflow-transition tests against a real PostgreSQL schema, including the
 * database-level trigger that rejects a preparer deciding their own task (AC04).
 */
@SpringBootTest
@ActiveProfiles("test")
class ApprovalServiceTest extends PostgresIntegrationTest {

    @Autowired
    private ApprovalService approvalService;
    @Autowired
    private NgelpTestFixtures.FixtureFactory fixtures;
    @Autowired
    private AuditService auditService;

    @Test
    @DisplayName("Maker may not check or approve their own action (AC04, SRS 3.7/10.9)")
    void selfApprovalIsDenied() {
        Institution issuer = fixtures.createActiveInstitution("T1", InstitutionType.ISSUER, "Test Bank");
        String makerSubject = "maker-" + UUID.randomUUID();
        AuthenticatedActor maker = fixtures.issuerActor(issuer, makerSubject);
        UUID objectId = UUID.randomUUID();

        ApprovalTask task = ActorContextRunner.asActor(maker,
                () -> approvalService.openTask(issuer.getId(), ApprovalTaskType.APPLICATION_REVIEW,
                        "GUARANTEE_APPLICATION", objectId, "NGE-APP-TEST", ApprovalStage.MAKER, "ISSUER_MAKER",
                        makerSubject, BigDecimal.valueOf(1000), "ETB", "v1", null));

        assertThatThrownBy(() -> ActorContextRunner.asActor(maker,
                () -> approvalService.decide(task.getId(), ApprovalDecisionType.APPROVE, "self approve")))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION);
    }

    @Test
    @DisplayName("A user who decided the maker stage may not decide the checker stage")
    void stageSeparationIsEnforced() {
        Institution issuer = fixtures.createActiveInstitution("T2", InstitutionType.ISSUER, "Test Bank Two");
        String makerSubject = "maker-" + UUID.randomUUID();
        String checkerSubject = "checker-" + UUID.randomUUID();
        UUID objectId = UUID.randomUUID();

        AuthenticatedActor maker = fixtures.issuerActor(issuer, makerSubject);
        ApprovalTask makerTask = ActorContextRunner.asActor(maker,
                () -> approvalService.openTask(issuer.getId(), ApprovalTaskType.APPLICATION_REVIEW,
                        "GUARANTEE_APPLICATION", objectId, "NGE-APP-TEST2", ApprovalStage.MAKER, "ISSUER_MAKER",
                        makerSubject, BigDecimal.valueOf(500), "ETB", "v1", null));

        // A lead user decides the maker stage, then the same lead tries to decide the checker stage.
        String leadSubject = "lead-" + UUID.randomUUID();
        ActorContextRunner.asActor(fixtures.issuerActor(issuer, leadSubject),
                () -> approvalService.decide(makerTask.getId(), ApprovalDecisionType.APPROVE, "maker stage done"));

        ApprovalTask checkerTask = ActorContextRunner.asActor(fixtures.issuerActor(issuer, checkerSubject),
                () -> approvalService.openTask(issuer.getId(), ApprovalTaskType.APPLICATION_REVIEW,
                        "GUARANTEE_APPLICATION", objectId, "NGE-APP-TEST2", ApprovalStage.CHECKER, "ISSUER_CHECKER",
                        checkerSubject, BigDecimal.valueOf(500), "ETB", "v1", null));

        assertThatThrownBy(() -> ActorContextRunner.asActor(fixtures.issuerActor(issuer, leadSubject),
                () -> approvalService.decide(checkerTask.getId(), ApprovalDecisionType.APPROVE, "reuse")))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.SEPARATION_OF_DUTIES_VIOLATION);
    }

    @Test
    @DisplayName("Only the institution exercising the authority may decide")
    void foreignInstitutionCannotDecide() {
        Institution issuer = fixtures.createActiveInstitution("T3", InstitutionType.ISSUER, "Issuer Bank");
        Institution other = fixtures.createActiveInstitution("T4", InstitutionType.ISSUER, "Other Bank");
        String makerSubject = "maker-" + UUID.randomUUID();

        ApprovalTask task = ActorContextRunner.asActor(fixtures.issuerActor(issuer, makerSubject),
                () -> approvalService.openTask(issuer.getId(), ApprovalTaskType.APPLICATION_REVIEW,
                        "GUARANTEE_APPLICATION", UUID.randomUUID(), "NGE-APP-X", ApprovalStage.MAKER, "ISSUER_MAKER",
                        makerSubject, BigDecimal.ONE, "ETB", "v1", null));

        assertThatThrownBy(() -> ActorContextRunner
                .asActor(fixtures.issuerActor(other, "other-" + UUID.randomUUID()),
                        () -> approvalService.decide(task.getId(), ApprovalDecisionType.APPROVE, "not my bank")))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.ISSUER_AUTHORITY_REQUIRED);
    }

    @Test
    @DisplayName("A decided task cannot be decided again; approval history is preserved")
    void decisionIsFinalAndPreserved() {
        Institution issuer = fixtures.createActiveInstitution("T5", InstitutionType.ISSUER, "Issuer Bank Five");
        String makerSubject = "maker-" + UUID.randomUUID();
        UUID objectId = UUID.randomUUID();

        ApprovalTask task = ActorContextRunner.asActor(fixtures.issuerActor(issuer, makerSubject),
                () -> approvalService.openTask(issuer.getId(), ApprovalTaskType.APPLICATION_REVIEW,
                        "GUARANTEE_APPLICATION", objectId, "NGE-APP-Y", ApprovalStage.MAKER, "ISSUER_MAKER",
                        makerSubject, BigDecimal.ONE, "ETB", "v1", null));

        ApprovalTask decided = ActorContextRunner.asActor(
                fixtures.issuerActor(issuer, "approver-" + UUID.randomUUID()),
                () -> approvalService.decide(task.getId(), ApprovalDecisionType.APPROVE, "looks good"));

        assertThat(decided.getStatus()).isEqualTo(ApprovalTaskStatus.APPROVED);
        assertThat(decided.getDecision()).isEqualTo(ApprovalDecisionType.APPROVE);
        assertThat(decided.getDecidedAt()).isNotNull();

        assertThatThrownBy(() -> ActorContextRunner.asActor(fixtures.issuerActor(issuer, "other-" + UUID.randomUUID()),
                () -> approvalService.decide(task.getId(), ApprovalDecisionType.REJECT, "changed my mind")))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.INVALID_STATE_TRANSITION);

        assertThat(approvalService.chain("GUARANTEE_APPLICATION", objectId)).hasSize(1);
    }

    @Test
    @DisplayName("A caller lacking approval:decide is denied before any state change")
    void missingPermissionIsDenied() {
        Institution issuer = fixtures.createActiveInstitution("T6", InstitutionType.ISSUER, "Issuer Bank Six");
        String makerSubject = "maker-" + UUID.randomUUID();

        ApprovalTask task = ActorContextRunner.asActor(fixtures.issuerActor(issuer, makerSubject),
                () -> approvalService.openTask(issuer.getId(), ApprovalTaskType.APPLICATION_REVIEW,
                        "GUARANTEE_APPLICATION", UUID.randomUUID(), "NGE-APP-Z", ApprovalStage.MAKER,
                        "ISSUER_MAKER", makerSubject, BigDecimal.ONE, "ETB", "v1", null));

        AuthenticatedActor readOnly = new AuthenticatedActor("reader-" + UUID.randomUUID(), null, issuer.getId(),
                java.util.Set.of(), java.util.Set.of("approval:read"), "ngelp-web", "t");
        assertThatThrownBy(() -> ActorContextRunner.asActor(readOnly,
                () -> approvalService.decide(task.getId(), ApprovalDecisionType.APPROVE, "nope")))
                .isInstanceOf(NgelpException.class)
                .extracting(e -> ((NgelpException) e).getErrorCode())
                .isEqualTo(ErrorCode.FORBIDDEN);
    }
}