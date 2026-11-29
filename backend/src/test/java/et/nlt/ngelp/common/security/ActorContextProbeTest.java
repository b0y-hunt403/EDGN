package et.nlt.ngelp.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.security.core.context.SecurityContextHolder;

import et.nlt.ngelp.testsupport.ActorContextRunner;

/** Verifies that the test actor context is visible to the production authorization path. */
class ActorContextProbeTest {

    @Test
    void actorIsVisibleInsideTheAction() {
        AuthenticatedActor actor = new AuthenticatedActor("probe-" + UUID.randomUUID(), "probe@test", UUID.randomUUID(),
                java.util.Set.of("APPLICANT"), java.util.Set.of("application:create"), "ngelp-web", "t");

        String subject = ActorContextRunner.asActor(actor, () -> ActorResolver.current().subject());
        assertThat(subject).isEqualTo(actor.subject());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test
    void permissionsSurviveTheTokenRoundTrip() {
        AuthenticatedActor actor = new AuthenticatedActor("probe-" + UUID.randomUUID(), null, UUID.randomUUID(),
                java.util.Set.of("ISSUER_APPROVER"), java.util.Set.of("guarantee:issue", "approval:decide"),
                "ngelp-web", "t");
        AuthenticatedActor resolved = ActorContextRunner.asActor(actor, ActorResolver::current);
        assertThat(resolved.permissions()).contains("guarantee:issue", "approval:decide");
        assertThat(resolved.roles()).contains("ISSUER_APPROVER");
        assertThat(resolved.institutionId()).isEqualTo(actor.institutionId());
        assertThat(resolved.hasPermission("guarantee:read")).isFalse();
    }
}