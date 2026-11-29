package et.nlt.ngelp.testsupport;

import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;

import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import et.nlt.ngelp.common.security.AuthenticatedActor;

/**
 * Runs a block of code as a specific authenticated actor using a Keycloak-shaped JWT, so that the
 * production authorization path (validated token claims -> {@link AuthenticatedActor}) is exercised
 * in tests rather than a test-only shortcut.
 */
public final class ActorContextRunner {

    private ActorContextRunner() {
    }

    public static <T> T asActor(AuthenticatedActor actor, Supplier<T> action) {
        var previous = SecurityContextHolder.getContext().getAuthentication();
        try {
            SecurityContextHolder.getContext()
                    .setAuthentication(TestTokens.user(actor.subject(), actor.institutionId(),
                            List.copyOf(actor.roles()), List.copyOf(actor.permissions())).build());
            return action.get();
        } finally {
            restore(previous);
        }
    }

    public static void asActor(AuthenticatedActor actor, Runnable action) {
        asActor(actor, () -> {
            action.run();
            return null;
        });
    }

    public static void asPlainOperator(Supplier<AuthenticatedActor> actorSupplier, Runnable action) {
        var previous = SecurityContextHolder.getContext().getAuthentication();
        try {
            SecurityContextHolder.getContext().setAuthentication(
                    TestTokens.authentication("operator-" + UUID.randomUUID().toString().substring(0, 8), null,
                            List.of(AuthenticatedActor.Roles.PLATFORM_OPERATOR),
                            NgelpTestFixtures.PLATFORM_OPERATOR_PERMISSIONS));
            action.run();
        } finally {
            restore(previous);
        }
    }

    private static void restore(org.springframework.security.core.Authentication previous) {
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(previous);
        SecurityContextHolder.setContext(context);
    }

    /** Builds a JWT authentication directly, for controller-level MockMvc tests. */
    public static JwtAuthenticationToken tokenFor(AuthenticatedActor actor) {
        return TestTokens.user(actor.subject(), actor.institutionId(), List.copyOf(actor.roles()),
                List.copyOf(actor.permissions())).build();
    }
}